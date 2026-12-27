import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, generateKeyPairSync, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { decryptCharacter, handleCharacterFile } from '../workers/topwar-data/character-files.js';
import worker from '../workers/topwar-data/worker.js';

globalThis.crypto ||= webcrypto;
let ring, env;
const origin = 'https://topwar.sysout.co.kr', gameOrigin = 'https://h5.topwargame.com';
const sample = {schemaVersion: 'test', ok: true, account: {nickname: '샘플 😀', server: 1}, heroes: {items: []}, inventory: {items: [{name: '100 다이아', count: 3}]}, diagnostics: {secret: 'must not leave the server'}};
before(() => {
    const pair = generateKeyPairSync('rsa', {modulusLength: 3072});
    const publicDer = pair.publicKey.export({type: 'spki', format: 'der'});
    const entry = {kid: createHash('sha256').update(publicDer).digest('hex').slice(0, 24), spki: publicDer.toString('base64'), pkcs8: pair.privateKey.export({type: 'pkcs8', format: 'der'}).toString('base64')};
    ring = {active: entry.kid, keys: [entry]}; env = {CHARACTER_FILE_KEYS: JSON.stringify(ring), ALLOWED_ORIGINS: origin};
});

async function seal(data = sample, useActual = false) {
    // Fixture implements the documented wire format; optional real collector proves cross-repository interoperability.
    if (useActual) {
        const root = process.env.TOPWAR_INVESTIGATOR_ROOT;
        const parts = [], window = {crypto: webcrypto};
        const context = vm.createContext({window, TextEncoder, Uint8Array, DataView, btoa, atob, Blob, URL, AbortSignal, setTimeout,
            fetch: async () => Response.json({kid: ring.active, spki: ring.keys[0].spki})});
        vm.runInContext(await readFile(root + '/information/result-export.js', 'utf8'), context);
        vm.runInContext(await readFile(root + '/information/character-file.js', 'utf8'), context);
        await window.TOPWAR_CHARACTER_FILE.save(data, {picker: async () => ({createWritable: async () => ({write: async bytes => parts.push(Buffer.from(bytes)), close: async () => {}})})});
        return Buffer.concat(parts);
    }
    const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
    const pub = await crypto.subtle.importKey('spki', Buffer.from(ring.keys[0].spki, 'base64'), {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['wrapKey']);
    const wrapped = Buffer.from(await crypto.subtle.wrapKey('raw', key, pub, 'RSA-OAEP'));
    const prefix = crypto.getRandomValues(new Uint8Array(8));
    const header = Buffer.from(JSON.stringify({v: 1, kid: ring.active, alg: 'RSA-OAEP-256', enc: 'A256GCM', wrappedKey: wrapped.toString('base64'), nonce: Buffer.from(prefix).toString('base64')}));
    const u32 = n => {const b = Buffer.alloc(4); b.writeUInt32BE(n); return b;};
    const parts = [Buffer.from('TWCHAR1\n'), u32(header.length), header], plain = Buffer.from(JSON.stringify(data));
    let sequence = 0;
    for (let at = 0; ; at += 16000) {
        const final = at >= plain.length, index = u32(sequence++), flag = Buffer.from([final ? 1 : 0]);
        const encrypted = Buffer.from(await crypto.subtle.encrypt({name: 'AES-GCM', iv: Buffer.concat([prefix, index]), additionalData: Buffer.concat([header, index, flag])}, key, final ? Buffer.alloc(0) : plain.subarray(at, at + 16000)));
        parts.push(u32(encrypted.length), flag, encrypted);
        if (final) return Buffer.concat(parts);
    }
}
const stream = bytes => new Blob([bytes]).stream();
const request = (path, options = {}, bindings = env) => handleCharacterFile(new Request('https://api.progamer.info/character-files/' + path, {...options, headers: {Origin: origin, ...options.headers}}), bindings);

test('complete encrypted file round trips and raw records do not leave the Worker', async () => {
    const bytes = await seal();
    assert.ok(!bytes.includes(Buffer.from('샘플')));
    assert.deepEqual(await decryptCharacter(stream(bytes), ring), sample);
    const response = await request('view', {method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: bytes});
    const result = await response.json();
    assert.equal(response.status, 200); assert.equal(result.view.diamonds, 300);
    assert.equal(result.view.account.nickname, '샘플 😀');
    assert.ok(!JSON.stringify(result).includes('must not leave'));
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
test('tampering, truncation, extra bytes, plaintext JSON and unknown keys are rejected', async () => {
    const bytes = await seal({...sample, payload: '😀한글'.repeat(12000)});
    const changed = Buffer.from(bytes); changed[changed.length - 25] ^= 1;
    const h = 12 + bytes.readUInt32BE(8), firstEnd = h + 5 + bytes.readUInt32BE(h);
    for (const bad of [changed, bytes.subarray(0, bytes.length - 1), bytes.subarray(0, firstEnd), Buffer.concat([bytes, Buffer.from([0])]), Buffer.from(JSON.stringify(sample))]) await assert.rejects(decryptCharacter(stream(bad), ring));
    await assert.rejects(decryptCharacter(stream(bytes), {keys: []}), /UNKNOWN_CHARACTER_KEY/);
    assert.deepEqual(await decryptCharacter(stream(bytes), {active: 'rotated', keys: ring.keys}), {...sample, payload: '😀한글'.repeat(12000)});
});
test('public key is visible to game but upload is limited to site origins; secrets are never returned', async () => {
    const pub = await request('public-key', {headers: {Origin: gameOrigin}}), body = await pub.json();
    assert.equal(pub.status, 200); assert.ok(body.spki); assert.ok(!JSON.stringify(body).includes('pkcs8'));
    for (const badOrigin of ['', 'null', 'https://evil.example', gameOrigin]) assert.equal((await request('view', {method: 'POST', headers: {Origin: badOrigin}})).status, 403);
    assert.equal((await request('view', {method: 'GET'})).status, 405);
    assert.equal((await request('view', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})).status, 415);
    assert.equal((await request('view', {method: 'OPTIONS', headers: {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type'}})).status, 204);
    assert.equal((await request('public-key', {}, {})).status, 503);
    assert.equal((await request('public-key', {}, {ALLOWED_ORIGINS: origin})).status, 503);
    const response = await worker.fetch(new Request('https://api.progamer.info/character-files/public-key', {headers: {Origin: gameOrigin}}), env, {});
    assert.equal(response.status, 200); // Existing data API is not asked for GITHUB_TOKEN on this route.
});
test('IP upload rate limit and declared file size reject requests before decryption', async () => {
    const response = await request('view', {method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: 'x'}, {...env, CHARACTER_RATE_LIMITER: {limit: async () => ({success: false})}});
    assert.equal(response.status, 429);
    assert.equal((await request('view', {method: 'POST', headers: {'Content-Type': 'application/octet-stream', 'Content-Length': String(100 * 1024 * 1024)}, body: 'x'})).status, 413);
});
test('real investigator saver interoperates with server on a large Unicode result', {skip: !process.env.TOPWAR_INVESTIGATOR_ROOT}, async () => {
    const original = {...sample, payload: '😀한글\n"'.repeat(50000)};
    const encrypted = await seal(original, true);
    assert.deepEqual(await decryptCharacter(stream(encrypted), ring), original);
});

test('sharing stores only validated ciphertext and revocation requires the owner token', async () => {
    const records = new Map();
    const bindings = {...env, CHARACTER_RATE_LIMITER:{limit:async () => ({success:true})}, TWCHAR_SHARES:{
        put:async (id, value, options) => records.set(id,{value,...options}),
        getWithMetadata:async id => records.get(id) || {},
        delete:async id => records.delete(id)
    }};
    const post = (path, body, from=origin) => request(path, {method:'POST', body, headers:{Origin:from, 'Content-Type':'application/octet-stream','Content-Length':String(body.byteLength ?? body.length)}}, bindings);
    const bytes = await seal();
    assert.equal((await post('share', 'plaintext')).status, 400);
    assert.equal(records.size, 0);
    const response = await post('share', bytes, gameOrigin);
    assert.equal(response.status, 201);
    const {id, revoke} = await response.json();
    assert.deepEqual(Buffer.from(records.get(id).value), bytes);
    assert.equal(records.get(id).expirationTtl, 86400);
    assert.equal((await post('shared', id, gameOrigin)).status, 403);
    const opened = await (await post('shared', id)).json();
    assert.equal(opened.ok, true);
    assert.ok(!JSON.stringify(opened).includes(revoke));
    assert.equal((await post('revoke', id+':bad')).status, 403);
    records.get(id).metadata.expires = 1;
    assert.equal((await post('shared', id)).status, 404);
    records.get(id).metadata.expires = Date.now()+5000;
    assert.equal((await post('revoke', id+':'+revoke)).status, 200);
    assert.equal((await post('shared', id)).status, 404);
});
