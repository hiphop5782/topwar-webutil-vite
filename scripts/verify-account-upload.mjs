import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer';

// Runs the real pages against an in-memory Firebase; the live project is never contacted.
// The fake applies the access rules in docs/account-upload.md. Pass a collector JSON to test with real data.
const fakeAuth = `
const listeners = new Set(); let user = JSON.parse(localStorage.getItem('fake-user') || 'null');
const emit = next => { user = next; localStorage.setItem('fake-user', JSON.stringify(next)); listeners.forEach(f => f(user)); };
export class GoogleAuthProvider {}
export const getAuth = () => ({});
export const onAuthStateChanged = (_, f) => { listeners.add(f); queueMicrotask(() => f(user)); return () => listeners.delete(f); };
export const signInWithPopup = async () => emit({ uid: window.nextUid });
export const signOut = async () => emit(null);`;
const fakeStore = `
const read = () => JSON.parse(localStorage.getItem('fake-store') || '{}');
const admin = () => (JSON.parse(localStorage.getItem('fake-user') || 'null') || {}).uid === 'admin-uid';
const deny = () => { throw Object.assign(new Error('denied'), { code: 'permission-denied' }); };
const time = value => value && { ...value, ...(value.createdAt ? { createdAt: { toDate: () => new Date(value.createdAt) } } : {}) };
export const getFirestore = () => ({ app: {} });
export const collection = (_, name) => ({ path: name });
let seq = 0;
export const doc = (first, ...parts) => { const p = parts.length ? parts.join('/') : first.path + '/' + ('listing' + ++seq).padEnd(20, 'x'); return { path: p, id: p.split('/').pop() }; };
export const serverTimestamp = () => Date.now() + ++seq;
export const orderBy = () => ({}); export const query = source => source; export const where = () => ({});
export const getDoc = async ref => { if (ref.path.startsWith('admins/')) return { exists: () => ref.path === 'admins/admin-uid' }; const value = read()[ref.path]; return { exists: () => Boolean(value), data: () => time(value) }; };
export const getDocs = async source => { if (!admin()) deny(); return { docs: Object.entries(read()).filter(([key]) => key.split('/').length === 2 && key.startsWith(source.path + '/')).map(([key, value]) => ({ id: key.split('/')[1], data: () => time(value) })) }; };
export const writeBatch = () => { const work = []; return { set: (ref, value, options) => work.push(store => { store[ref.path] = options?.merge ? { ...store[ref.path], ...value } : value; }), delete: ref => work.push(store => { delete store[ref.path]; }), commit: async () => { if (!admin()) deny(); const store = read(); work.forEach(run => run(store)); localStorage.setItem('fake-store', JSON.stringify(store)); } }; };
export const setDoc = deny, updateDoc = deny, deleteDoc = deny, runTransaction = deny, onSnapshot = () => () => {}, deleteField = () => null, increment = n => n, arrayUnion = () => null, arrayRemove = () => null, limit = () => ({}), addDoc = deny;`;
const fakes = { 'firebase/app': 'export const initializeApp = () => ({});', 'firebase/auth': fakeAuth, 'firebase/firestore': fakeStore };

const sample = { schemaVersion: 'test', collectedAt: '2026-12-08T00:00:00Z', account: { nickname: 'SecretName', uid: '998877665544', server: 3123, level: 150, vip: 12, power: 123456789 }, inventory: { items: [], tabs: [] }, diagnostics: { profileHeaderLabels: [{ path: 'a/alianNode/value', text: 'SecretGuild' }, { path: 'a/desnode/day', text: '12-31-birthday' }] }, heroes: { items: [], listItems: [{ heroIdCandidate: 240, name: '시노페' }] }, troopSpecs: { items: [{ ok: true, number: 1, armyType: 201, armyName: '해군', params: { heroList: [240], formationV2: 1001, armyListNew: [{ pos: 1, armyId: 903103, armyNum: 24 }] }, report: { marchId: '4964000000000000001', mailId: '4964000000000000002', actualPower: 39703694, primaryTroops: 213, reinforcementTroops: 20, stats: [{ name: '해군 공격력 증가', value: '4058.2%' }] } }, { ok: false, number: 3, params: {} }], skipped: [{ number: 2, reasons: ['UNITS_NOT_FULL'] }] }, beasts: { inventory: { count: 2, items: [{ id: '4070000000000000001', name: '별빛 사슴', quality: 5, star: 5, level: 100, potential: 15000, options: [{ kind: 'main', name: '출정 최대치', unit: 'number', value: 3, displayValue: '+3' }], placements: [{ fieldId: 1, slotId: 1 }] }, { id: '4070000000000000002', name: '형광 사슴', quality: 3, star: 1 }] }, fields: [{ id: 1, unlockStatus: 'OPEN', levelTotal: 3, slots: [{ id: 1, level: 3, activationStatus: 'ACTIVE', beast: { id: '4070000000000000001', name: '별빛 사슴', quality: 5, star: 5 } }] }, { id: 4, unlockStatus: 'LOCKED' }] } };
const file = process.argv[2] || path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'account-upload-')), 'sample.json');
if (!process.argv[2]) await fs.writeFile(file, JSON.stringify(sample));
const raw = JSON.parse(await fs.readFile(file, 'utf8'));

const server = await createServer({
    cacheDir: 'node_modules/.vite-account-upload-test', server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error',
    plugins: [{ name: 'fake-firebase', enforce: 'pre', resolveId: id => fakes[id] ? '\0fake:' + id : undefined, load: id => id.startsWith('\0fake:') ? fakes[id.slice(6)] : undefined }],
});
let browser;
try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await puppeteer.launch({ headless: true });
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.setRequestInterception(true);
    page.on('request', request => /^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(request.url()) ? request.continue() : request.abort());
    await page.setViewport({ width: 390, height: 844 });
    const text = () => page.$eval('body', body => body.innerText);
    const waitText = value => page.waitForFunction(expected => document.body.innerText.includes(expected), { timeout: 60000 }, value);
    const click = label => page.evaluate(name => { const target = [...document.querySelectorAll('main button')].find(item => item.textContent === name); if (!target) throw new Error('no button ' + name); target.click(); }, label);
    const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('fake-store') || '{}'));

    await page.goto(origin + '/ko/account/upload', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitText('구글로 로그인');
    assert.equal(await page.$('#listing-file'), null, 'Signed-out visitors must not see the form');
    await page.evaluate(() => { window.nextUid = 'stranger-uid'; });
    await click('구글로 로그인');
    await waitText('관리자로 등록되어 있지 않습니다');
    assert.match(await text(), /stranger-uid/);
    assert.equal(await page.$('#listing-file'), null, 'Non-admins must not see the form');
    await click('로그아웃');
    await waitText('구글로 로그인');
    await page.evaluate(() => { window.nextUid = 'admin-uid'; });
    await click('구글로 로그인');
    await waitText('새 계정');

    await (await page.$('#listing-file')).uploadFile(file);
    await waitText('Lv.');
    await page.type('#listing-title', '테스트 계정');
    await page.type('#listing-description', '연락처 줄1\n줄2 <b>태그</b>');
    await click('업로드');
    await waitText('업로드했습니다.');
    let saved = await store();
    const id = Object.keys(saved)[0].split('/')[1];
    assert.equal(Object.keys(saved).length, 2);
    const dump = JSON.stringify(saved), report = JSON.parse(saved[`accountListings/${id}/data/report`].json);
    const guild = raw.diagnostics?.profileHeaderLabels?.find(label => label.path?.endsWith('alianNode/value'))?.text;
    const birthday = raw.diagnostics?.profileHeaderLabels?.find(label => label.path?.endsWith('desnode/day'))?.text;
    for (const [name, secret] of Object.entries({ uid: raw.account.uid, nickname: raw.account.nickname, guild, birthday, power: raw.account.power })) if (secret) assert.ok(!dump.includes(String(secret)), `${name} must not be stored`);
    assert.deepEqual(Object.keys(report.account).sort(), ['level', 'likes', 'nickname', 'power', 'season', 'serverLabel', 'unitPower', 'vip']);
    const marches = (raw.troopSpecs?.items || []).filter(item => item.ok && item.report?.actualPower);
    assert.deepEqual(report.troops?.marches.map(item => item.number) || [], marches.map(item => item.number).sort((a, b) => a - b));
    for (const { report: { marchId, mailId, actualPower } } of marches) for (const secret of [marchId, mailId, actualPower]) if (secret) assert.ok(!dump.includes(String(secret)), 'Battle report identifiers must not be stored');
    assert.equal(report.beasts?.fields.length ?? 0, raw.beasts?.fields?.length ?? 0);
    for (const { id } of raw.beasts?.inventory?.items || []) assert.ok(!dump.includes(String(id)), 'Beast identifiers must not be stored');
    assert.ok(['', '*****'].includes(report.account.nickname), 'The whole nickname must be masked');
    assert.match(report.account.serverLabel, /^S\dX*$/);
    console.log(`Stored report: ${(saved[`accountListings/${id}/data/report`].json.length / 1024).toFixed(0)} KB`);

    const viewer = await browser.createBrowserContext().then(context => context.newPage());
    await viewer.setRequestInterception(true);
    viewer.on('request', request => /^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(request.url()) ? request.continue() : request.abort());
    viewer.on('pageerror', error => errors.push(error.message));
    await viewer.setViewport({ width: 390, height: 844 });
    await viewer.evaluateOnNewDocument(value => { if (!localStorage.getItem('fake-store')) localStorage.setItem('fake-store', value); }, JSON.stringify(saved));
    await viewer.goto(`${origin}/ko/account/viewer/?id=${id}`, { waitUntil: 'domcontentloaded' });
    await viewer.waitForSelector('.ar-listing', { timeout: 60000 });
    const shared = await viewer.$eval('.ar-app', element => element.innerText);
    assert.match(shared, /테스트 계정/); assert.match(shared, /판매중/); assert.match(shared, /줄1\n줄2 <b>태그<\/b>/);
    assert.ok(shared.includes(report.account.serverLabel));
    assert.ok(!shared.includes('다른 파일 열기'));
    for (const button of await viewer.$$('.ar-screen-nav button')) { await button.evaluate(element => element.click()); await viewer.waitForFunction(() => document.querySelector('.ar-body')?.children.length > 0); }
    assert.ok((await viewer.$eval('.ar-text textarea', element => element.value)).includes(report.account.serverLabel));
    assert.equal(await viewer.evaluate(() => localStorage.getItem('account-report:v1')), null, 'Shared reports must not replace the saved local report');
    if (process.env.SCREENSHOT_DIR) { await viewer.evaluate(() => document.querySelector('.ar-screen-nav button').click()); await viewer.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'shared.png') }); await page.setViewport({ width: 1000, height: 900 }); await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, 'admin.png') }); }

    await click('수정');
    await waitText('계정 수정');
    await page.select('#listing-status', 'sold');
    await click('수정 저장');
    await waitText('수정했습니다.');
    const edited = await store();
    assert.equal(edited[`accountListings/${id}`].status, 'sold');
    assert.ok(edited[`accountListings/${id}`].createdAt);
    assert.equal(edited[`accountListings/${id}/data/report`].json, saved[`accountListings/${id}/data/report`].json, 'Editing details must keep the report');
    await click('삭제');
    await waitText('삭제했습니다.');
    assert.deepEqual(await store(), {});
    for (const missing of [id, 'bad/id']) {
        await page.goto(`${origin}/ko/account/viewer/?id=${encodeURIComponent(missing)}`, { waitUntil: 'domcontentloaded' });
        await waitText('없는 링크이거나 삭제된 계정입니다.');
    }
    await page.goto(origin + '/ko/account/viewer', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.ar-uploader', { timeout: 60000 });
    assert.deepEqual(errors, []);
    console.log('Account upload checks passed: admin gate, private fields removed, shared link, edit, delete, missing link, local viewer.');
} finally {
    await browser?.close(); await server.close();
}
