import { generateKeyPairSync, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.resolve(root, '.secrets/character-file-keys.json');
await mkdir(path.dirname(target), {recursive: true, mode: 0o700});
let ring;
try {ring = JSON.parse(await readFile(target, 'utf8'));} catch (e) {if (e.code !== 'ENOENT') throw e;}
if (!ring || process.argv.includes('--rotate')) {
    if (ring && (!Array.isArray(ring.keys) || !ring.keys.some(k => k.kid === ring.active))) throw Error('Existing keyring is invalid; refusing to replace it.');
    const pair = generateKeyPairSync('rsa', {modulusLength: 3072});
    const spki = pair.publicKey.export({type: 'spki', format: 'der'});
    const kid = createHash('sha256').update(spki).digest('hex').slice(0, 24);
    if (ring) await copyFile(target, target + '.backup-' + Date.now());
    ring = {active: kid, keys: [...(ring?.keys || []), {kid, spki: spki.toString('base64'), pkcs8: pair.privateKey.export({type: 'pkcs8', format: 'der'}).toString('base64')}]};
    await writeFile(target, JSON.stringify(ring), {mode: 0o600, flag: process.argv.includes('--rotate') ? 'w' : 'wx'});
}
console.log(`Character file keyring ready (${ring.keys.length} key(s)). Private contents were not printed. Back up .secrets/character-file-keys.json securely; do not commit it.`);
