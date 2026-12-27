import { characterView } from './character-view.js';

const MAX_FILE = 24 * 1024 * 1024, MAX_PLAIN = 16 * 1024 * 1024;
const MAGIC = new TextEncoder().encode('TWCHAR1\n');
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const concat = (...parts) => {const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) {out.set(p, at); at += p.length;} return out;};
const number = value => {const out = new Uint8Array(4); new DataView(out.buffer).setUint32(0, value); return out;};
const bad = () => new Error('INVALID_CHARACTER_FILE');

export function keyring(env) {
    const ring = JSON.parse(env.CHARACTER_FILE_KEYS || '{}');
    if (!Array.isArray(ring.keys) || !ring.keys.length || !ring.keys.some(k => k.kid === ring.active)) throw Error('CHARACTER_KEYS_NOT_CONFIGURED');
    return ring;
}

// Reads bounded frames rather than buffering the entire encrypted upload as a second copy.
export async function decryptCharacter(stream, ring) {
    if (!stream) throw bad();
    const reader = stream.getReader(); let buffer = new Uint8Array(), offset = 0, received = 0;
    async function read(size) {
        while (buffer.length - offset < size) {
            const {value, done} = await reader.read();
            if (done) throw bad();
            received += value.length;
            if (received > MAX_FILE) throw bad();
            buffer = concat(buffer.subarray(offset), value); offset = 0;
        }
        const out = buffer.slice(offset, offset + size); offset += size; return out;
    }
    try {
        const magic = await read(MAGIC.length);
        if (!magic.every((v, i) => v === MAGIC[i])) throw bad();
        const headerSize = new DataView((await read(4)).buffer).getUint32(0);
        if (headerSize < 100 || headerSize > 4096) throw bad();
        const headerBytes = await read(headerSize), header = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(headerBytes));
        if (header.v !== 1 || header.alg !== 'RSA-OAEP-256' || header.enc !== 'A256GCM' || !/^[a-f0-9]{24}$/.test(header.kid || '')) throw bad();
        const selected = ring.keys.find(k => k.kid === header.kid);
        if (!selected) throw Error('UNKNOWN_CHARACTER_KEY');
        if (typeof header.wrappedKey !== 'string' || header.wrappedKey.length > 1024 || typeof header.nonce !== 'string' || header.nonce.length > 24) throw bad();
        const prefix = decode(header.nonce);
        if (prefix.length !== 8) throw bad();
        const privateKey = await crypto.subtle.importKey('pkcs8', decode(selected.pkcs8), {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['unwrapKey']);
        const key = await crypto.subtle.unwrapKey('raw', decode(header.wrappedKey), privateKey, {name: 'RSA-OAEP'}, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
        const decoder = new TextDecoder('utf-8', {fatal: true}), text = []; let plainBytes = 0;
        for (let sequence = 0; ; sequence++) {
            if (sequence >= 2048) throw bad();
            const length = new DataView((await read(4)).buffer).getUint32(0), flag = await read(1);
            if (length < 16 || length > 65552 || flag[0] > 1 || (flag[0] === 1 && length !== 16)) throw bad();
            const encrypted = await read(length), index = number(sequence);
            const plain = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: concat(prefix, index), additionalData: concat(headerBytes, index, flag), tagLength: 128}, key, encrypted));
            plainBytes += plain.length;
            if (plainBytes > MAX_PLAIN) throw bad();
            text.push(decoder.decode(plain, {stream: true}));
            if (flag[0] === 1) {
                if (buffer.length !== offset || !(await reader.read()).done) throw bad();
                text.push(decoder.decode());
                const data = JSON.parse(text.join(''));
                if (!data || Array.isArray(data) || typeof data !== 'object' || typeof data.schemaVersion !== 'string' || !data.account || !data.heroes || !data.inventory) throw bad();
                return data;
            }
        }
    } finally {await reader.cancel().catch(() => {}); reader.releaseLock();}
}

async function originalFile(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    const siteOrigins = new Set(String(env.ALLOWED_ORIGINS || 'https://topwar.sysout.co.kr,https://www.progamer.info').split(',').map(s => s.trim()));
    const publicRequest = url.pathname === '/character-files/public-key';
    const gameOrigin = /^https:\/\/([a-z0-9-]+\.)*(topwargame\.com|topwarapp\.com)$/.test(origin || '');
    const allowed = siteOrigins.has(origin) || (publicRequest && gameOrigin);
    function respond(body, status = 200) {
        return new Response(body == null ? null : JSON.stringify(body), {status, headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff', ...(allowed ? {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': publicRequest ? 'GET, OPTIONS' : 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600'} : {})}});
    }
    if (!allowed) return respond({error: 'FORBIDDEN'}, 403);
    if (request.method === 'OPTIONS') {
        const method = request.headers.get('Access-Control-Request-Method');
        const headers = (request.headers.get('Access-Control-Request-Headers') || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
        if (method !== (publicRequest ? 'GET' : 'POST') || headers.some(h => h !== 'content-type')) return respond({error: 'FORBIDDEN'}, 403);
        return respond(null, 204);
    }
    if (request.method !== (publicRequest ? 'GET' : 'POST')) return respond({error: 'METHOD_NOT_ALLOWED'}, 405);
    if (!publicRequest && url.pathname !== '/character-files/view') return respond({error: 'NOT_FOUND'}, 404);
    let ring;
    try {ring = keyring(env);} catch {return respond({error: 'CHARACTER_KEYS_NOT_CONFIGURED'}, 503);}
    if (publicRequest) {
        const active = ring.keys.find(k => k.kid === ring.active);
        return respond({kid: active.kid, spki: active.spki, format: 'TWCHAR1'});
    }
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/octet-stream') return respond({error: 'INVALID_FILE_TYPE'}, 415);
    const size = Number(request.headers.get('Content-Length'));
    if (size > MAX_FILE) return respond({error: 'FILE_TOO_LARGE'}, 413);
    if (env.CHARACTER_RATE_LIMITER) {
        const {success} = await env.CHARACTER_RATE_LIMITER.limit({key: request.headers.get('CF-Connecting-IP') || 'unknown'});
        if (!success) return respond({error: 'RATE_LIMITED'}, 429);
    }
    try {return respond({ok: true, view: characterView(await decryptCharacter(request.body, ring))});}
    catch (e) {return respond({error: e.message === 'UNKNOWN_CHARACTER_KEY' ? e.message : 'INVALID_CHARACTER_FILE'}, 400);}
}

export async function handleCharacterFile(request, env) {
    const url = new URL(request.url), action = url.pathname.slice('/character-files/'.length);
    if (!['share', 'shared', 'revoke'].includes(action)) return originalFile(request, env);
    const origin = request.headers.get('Origin') || '', site = 'https://topwar.sysout.co.kr';
    const allowed = [site, 'https://www.progamer.info', 'https://sysout.co.kr', 'https://www.sysout.co.kr'].includes(origin) || (action !== 'shared' && /^https:\/\/([a-z0-9-]+\.)*(topwargame\.com|topwarapp\.com)$/.test(origin));
    const headers = new Headers({'Cache-Control':'no-store', 'Vary':'Origin', 'Content-Type':'application/json', 'X-Content-Type-Options':'nosniff'});
    if (allowed) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Content-Type');
    }
    const reply = (body, status=200) => new Response(body ? JSON.stringify(body) : null, {status, headers});
    if (!allowed) return reply({error:'FORBIDDEN'},403);
    if (request.method === 'OPTIONS') return reply(null,204);
    if (request.method !== 'POST') return reply({error:'METHOD'},405);
    const size = Number(request.headers.get('Content-Length'));
    if (!size || size > (action === 'share' ? 25165824 : 256)) return reply({error:'SIZE'},413);
    const kv = env.TWCHAR_SHARES;
    try {
        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        if (!(await env.CHARACTER_RATE_LIMITER.limit({key:action+'-'+ip})).success) return reply({error:'LIMIT'},429);
        const view = body => originalFile(new Request(url.origin+'/character-files/view', {method:'POST',headers:{Origin:site,'Content-Type':'application/octet-stream','CF-Connecting-IP':ip},body}),env);
        if (action === 'share') {
            if (request.headers.get('Content-Type') !== 'application/octet-stream') return reply({error:'TYPE'},415);
            const bytes = await request.arrayBuffer(), checked = await view(bytes);
            if (!checked.ok) return reply({error:'INVALID'},checked.status);
            const id = crypto.randomUUID(), revoke = crypto.randomUUID(), expires = Date.now()+86400000;
            await kv.put(id, bytes, {expirationTtl:86400,metadata:{expires,revoke}});
            return reply({id,revoke,expires},201);
        }
        const [id, secret] = (await request.text()).split(':');
        if (!/^[0-9a-f-]{36}$/.test(id)) return reply({error:'MISSING'},404);
        const item = await kv.getWithMetadata(id,'arrayBuffer');
        if (!item.value || !item.metadata || item.metadata.expires <= Date.now()) return reply({error:'MISSING'},404);
        if (action === 'revoke') {
            if (!secret || secret !== item.metadata.revoke) return reply({error:'FORBIDDEN'},403);
            await kv.delete(id);
            return reply({ok:true});
        }
        const result = await view(item.value);
        return new Response(result.body,{status:result.status,headers});
    } catch {return reply({error:'UNAVAILABLE'},503);}
}
