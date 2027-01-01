import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { transform } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as safety from '../src/components/screen/vote/voteSafety.js';
import { normalizeNicknameForSearch } from '../src/utils/normalizeNicknameForSearch.js';
import * as history from '../src/components/screen/vote/voteHistory.js';
import * as guildScope from '../src/components/screen/vote/voteGuildScope.js';
import * as votePassword from '../src/components/screen/vote/votePassword.js';

const require = createRequire(import.meta.url);
async function loadWithMocks(path, mocks) {
    const source = await readFile(new URL(path, import.meta.url), 'utf8');
    const { code } = await transform(source, { loader: 'jsx', format: 'cjs', jsx: 'automatic' });
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), module, module.exports);
    return module.exports;
}

const user = { nickname: 'tester', cp: 10 };
const choice = { no: 1, content: 'Attend', players: [], currentCount: 0, limit: false };
const poll = () => ({ title: 'Poll', choices: [structuredClone(choice)] });
for (const saved of [null, [], 1, 'bad', {}, { nickname: {}, cp: {}, allianceTag: {} }]) {
    const safe = safety.normalizeVoteUser(saved);
    assert.equal(typeof safe.nickname, 'string');
    assert.equal(typeof safe.allianceTag, 'string');
    assert.equal(safe.cp, '');
}
assert.equal(safety.normalizeVoteUser({ ...user, cp: Infinity }).cp, '');
assert.equal(safety.normalizeVoteUser(user).cp, 10);
for (const expiry of [{ toDate: () => new Date('2030-01-01') }, new Date('2030-01-01'), '2030-01-01']) {
    assert.equal(safety.voteExpiry(expiry).getUTCFullYear(), 2030);
}
for (const expiry of [{}, 'bad', false, new Date(NaN)]) assert.throws(() => safety.voteExpiry(expiry));
assert.equal(safety.voteExpiry(null), null);
for (const data of [{}, { choices: {} }, { choices: [null] }, { choices: [choice, choice] }]) {
    assert.throws(() => safety.normalizeVoteDisplay(data));
}
const raw = poll();
raw.choices[0].players = { one: null, two: { ...user, allianceTag: {} } };
const display = safety.normalizeVoteDisplay(raw);
assert.equal(display.choices[0].players.length, 1);
assert.equal(display.choices[0].players[0].allianceTag, '');
assert.equal(raw.choices[0].players.one, null, 'Display normalization must not mutate database data');

let data, writes, docError, transactionError, snapshotError, unsubscribeCalled;
let voteExists = true, sets = [];
let scopeRoster = null;
const firestore = {
    deleteField: () => 'DELETE_FIELD',
    doc: (...parts) => { if (docError) throw docError; return { roster: parts.includes('snapshots') }; },
    getDoc: async () => ({ exists: () => voteExists, data: () => data }),
    onSnapshot: (ref, next, error) => {
        if (snapshotError) error(snapshotError);
        else next({ exists: () => true, data: () => data });
        return () => { unsubscribeCalled = true; };
    },
    runTransaction: async (db, callback) => {
        if (transactionError) throw transactionError;
        return await callback({ get: async ref => ({ exists: () => voteExists, data: () => ref.roster ? {players:scopeRoster} : data }), update: (ref, update) => writes.push(update), set: (ref, value) => sets.push(value) });
    },
};
const { useFirebase } = await loadWithMocks('../src/hooks/useFirebase.js', {
    react: { useCallback: callback => callback }, '../db/firebase': { db: {} }, 'firebase/firestore': firestore,
    '@src/utils/normalizeNicknameForSearch': { normalizeNicknameForSearch },
    '@src/components/screen/vote/voteSafety': safety,
    '@src/components/screen/vote/voteHistory': history,
    '@src/components/screen/vote/voteGuildScope': guildScope,
    '@src/components/screen/vote/votePassword': votePassword,
    '@src/services/voteArchiveRepository': { loadArchivedVote: async () => { throw new Error('not configured'); } },
});
const api = useFirebase();
const originalError = console.error;
const errors = [];
console.error = (...args) => errors.push(args);
try {
    const reset = () => { data = poll(); writes = []; docError = transactionError = snapshotError = null; };
    reset(); data.password = 'secret'; data.choices[0].players = [user]; data.choices[0].currentCount = 1;
    await api.updateVoteChoiceColor('id', 'secret', 1, '#123abc');
    assert.deepEqual(writes[0].choices[0], { ...data.choices[0], color: '#123abc' });
    for (const setup of [() => { data.password = 'other'; }, () => { data.status = 'archiving'; }, () => { data.status = 'archived'; }, () => { data.choices = []; }]) {
        reset(); data.password = 'secret'; setup();
        await assert.rejects(() => api.updateVoteChoiceColor('id', 'secret', 1, '#123abc'));
        assert.equal(writes.length, 0);
    }
    reset(); data.password = 'secret';
    await assert.rejects(() => api.updateVoteChoiceColor('id', 'secret', 1, 'red'));
    assert.equal(writes.length, 0);
    reset();
    assert.equal(await api.castVote('id', 1, user), true);
    assert.equal(writes[0].choices[0].players[0].nickname, user.nickname);
    assert.equal(writes[0].choices[0].currentCount, 1);
    for (const setup of [
        () => { docError = new Error('invalid document path'); },
        () => { transactionError = new Error('offline'); },
        () => { data.choices = []; },
        () => { data.expiresAt = {}; },
        () => { data.choices[0].no = 2; },
        () => { data.choices[0].players = [null]; },
        () => { data.choices[0].currentCount = 'bad'; },
        () => { data.closed = true; },
        () => { data.status = 'archiving'; },
        () => { data.status = 'archived'; },
        () => { data.schemaVersion = 2; },
        () => { data.expiresAt = new Date(0); },
        () => { data.choices[0].limit = true; data.choices[0].count = 0; },
    ]) {
        reset(); setup(); let reported;
        assert.equal(await api.castVote('id', 1, user, error => { reported = error; }), false);
        assert.ok(reported); assert.equal(writes.length, 0);
    }
    reset();
    data.choices = [{ ...choice, players: { first: user }, currentCount: 1 }, { ...choice, no: 2 }];
    assert.equal(await api.castVote('id', 2, user), true, 'Legacy player maps support vote changes');
    assert.equal(writes[0].choices[0].currentCount, 0);
    assert.equal(writes[0].choices[1].currentCount, 1);
    reset(); data.choices[0].players = [user]; data.choices[0].currentCount = 1;
    let duplicate;
    assert.equal(await api.castVote('id', 1, user, error => { duplicate = error; }), false);
    assert.equal(duplicate, '이미 해당 항목에 투표하셨습니다.');
    assert.equal(writes.length, 0);
    for (const type of ['document', 'snapshot', 'callback']) {
        reset(); let reported;
        if (type === 'document') docError = new Error('path');
        if (type === 'snapshot') snapshotError = new Error('permission-denied');
        api.getVote('id', () => { if (type === 'callback') throw new Error('bad snapshot'); }, error => { reported = error; });
        assert.ok(reported, `${type} errors must reach the screen`);
    }
    reset(); api.getVote('id', () => {})(); assert.equal(unsubscribeCalled, true);
    reset(); data.schemaVersion = 2;
    data.choices = [{ ...choice, players: [{ uid: '123', nickname: 'old name', cp: 10 }], currentCount: 1 }, { ...choice, no: 2 }];
    assert.equal(await api.castVote('id', 2, { uid: '123', nickname: 'new name', cp: 20 }), true);
    assert.equal(writes[0].choices[0].players.length, 0);
    assert.equal(writes[0].choices[1].players[0].uid, '123');
    reset(); data.schemaVersion = 2;
    data.choices[0].players = [{ uid: '111', nickname: 'same name', cp: 1 }]; data.choices[0].currentCount = 1;
    assert.equal(await api.castVote('id', 1, { uid: '222', nickname: 'same name', cp: 2 }), true);
    assert.equal(writes[0].choices[0].players.length, 2, 'Different UIDs are never merged by nickname');
    const originalAlert = globalThis.alert;
    globalThis.alert = () => {};
    try {
        reset(); data.serverId = '3223'; data.password = 'secret';
        assert.equal(await api.endVote('id', 'wrong'), false); assert.equal(writes.length, 0);
        assert.equal(await api.closeVoteManually('id', 'secret'), true); assert.equal(writes.at(-1).status, 'paused');
        assert.equal(await api.endVote('id', 'secret'), true); assert.equal(writes.at(-1).status, 'archiving');
        assert.ok(writes.at(-1).endedAt instanceof Date);
        for (const status of ['archiving', 'archived']) {
            reset(); data.status = status;
            assert.equal(await api.openVoteManually('id', ''), false);
            assert.equal(await api.closeVoteManually('id', ''), false);
            assert.equal(await api.endVote('id', ''), false);
            assert.equal(await api.deletePlayerFromVote('id', 1, 'tester', '', '123'), false);
            assert.equal(writes.length, 0);
        }
    } finally { globalThis.alert = originalAlert; }
    reset(); voteExists = false; sets = [];
    const creating = { ...poll(), uuid: 'NEWCODE1', rosterSource: 'snapshot', roster: [{ uid: '123', nickname: 'member', power: 1000000 }] };
    assert.equal(await api.saveVote(creating), true);
    assert.equal(sets.length, 2, 'Vote and snapshot must be written in the same transaction');
    assert.equal(sets[0].schemaVersion, 2); assert.equal(sets[0].roster, undefined);
    assert.equal(sets[1].players[0].uid, '123');
    assert.equal(sets[0].password, undefined, 'A vote without password stays public');
    assert.equal(sets[0].passwordHash, undefined);
    sets = [];
    assert.equal(await api.saveVote({ ...creating, password: 'secret' }), true);
    assert.equal(sets[0].password, undefined, 'Plaintext passwords are never stored');
    assert.match(sets[0].passwordHash, /^[0-9a-f]{64}$/); assert.match(sets[0].passwordSalt, /^[0-9a-f]{32}$/);
    assert.doesNotMatch(JSON.stringify(sets), /secret/);
    const hashed = { ...poll(), serverId: '3223', passwordHash: sets[0].passwordHash, passwordSalt: sets[0].passwordSalt, passwordIterations: sets[0].passwordIterations };
    const alertBefore = globalThis.alert; globalThis.alert = () => {}; voteExists = true;
    try {
        reset(); data = structuredClone(hashed);
        assert.equal(await api.closeVoteManually('id', 'wrong'), false); assert.equal(writes.length, 0);
        assert.equal(await api.closeVoteManually('id', ''), false, 'Empty input never opens a protected vote');
        assert.equal(await api.closeVoteManually('id', 'secret'), true); assert.equal(writes.at(-1).status, 'paused');
        assert.equal(writes.at(-1).passwordHash, undefined, 'Hashed votes are not rewritten');
        reset(); data = { ...poll(), serverId: '3223', password: 'legacy' };
        assert.equal(await api.closeVoteManually('id', 'legacy'), true);
        assert.equal(writes.at(-1).password, 'DELETE_FIELD', 'Legacy plaintext is removed on first admin use');
        assert.ok(await votePassword.checkVotePassword(writes.at(-1), 'legacy'));
        reset(); data = structuredClone(hashed);
        data.choices[0].players = [{ uid: '1', nickname: 'one' }]; data.choices[0].currentCount = 1;
        assert.equal(await api.deletePlayerFromVote('id', 1, 'one', 'wrong', '1'), false); assert.equal(writes.length, 0);
        assert.equal(await api.deletePlayerFromVote('id', 1, 'one', 'secret', '1'), true); assert.equal(writes.at(-1).choices[0].players.length, 0);
        reset(); data = structuredClone(hashed); let managed;
        api.getVoteManager('id', 'wrong', value => { managed = value; }); await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(managed?.error, 'FORBIDDEN');
        api.getVoteManager('id', 'secret', value => { managed = value; }); await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(managed?.passwordHash, hashed.passwordHash);
    } finally { globalThis.alert = alertBefore; }
    assert.ok(await votePassword.checkVotePassword({}, ''), 'No password means public management');
    assert.equal(await votePassword.checkVotePassword({ password: 'a' }, 'b'), false);
    voteExists = true; sets = [];
    await assert.rejects(api.saveVote(creating), /DUPLICATE/); assert.equal(sets.length, 0);
    voteExists = false;
    await assert.rejects(api.saveVote({ ...creating, roster: [{ nickname: 'missing UID' }] }), /UID_REQUIRED/);
    assert.equal(sets.length, 0); voteExists = true;
    reset(); data = { ...poll(), password:'secret', serverId:'3223', targetScope:'server', rosterSource:'snapshot' };
    scopeRoster = [{uid:'1',allianceId:'10'}, {uid:'2',allianceId:'20'}];
    data.choices[0].players = [{uid:'1',nickname:'one'}, {uid:'2',nickname:'two'}, {uid:'999',nickname:'manual'}];
    data.choices[0].currentCount = 3;
    const preview = await api.getGuildChangePreview('id','secret');
    assert.equal(writes.length,0);
    const request = {serverId:'3223',allianceId:'10',revision:preview.revision};
    await assert.rejects(api.restrictVoteToGuild('id','wrong',request));
    await assert.rejects(api.restrictVoteToGuild('id','secret',{...request,serverId:'3224'}));
    await assert.rejects(api.restrictVoteToGuild('id','secret',{...request,allianceId:'99'}));
    data.choices[0].players.push({uid:'777',nickname:'concurrent'});
    await assert.rejects(api.restrictVoteToGuild('id','secret',request), /미리보기/);
    assert.equal(writes.length,0);
    data.choices[0].players.pop();
    assert.equal(await api.restrictVoteToGuild('id','secret',request),true);
    assert.equal(writes.length,2);
    assert.equal(writes[0].targetScope,'alliance'); assert.equal(writes[0].choices[0].currentCount,1);
    assert.equal(writes[0].serverId,undefined,'Server must not be rewritten');
    assert.deepEqual(writes[1],{players:[{uid:'1',allianceId:'10'}]});
} finally { console.error = originalError; }

// The boundary reads its text from i18next, so load the Korean common strings it uses.
const i18n = require('i18next');
await i18n.init({ lng: 'ko', resources: { ko: { common: JSON.parse(await readFile(new URL('../src/locales/ko/common.json', import.meta.url), 'utf8')) } } });
const { default: Boundary } = await loadWithMocks('../src/components/error/ScreenErrorBoundary.jsx', {});
const boundary = new Boundary({ children: React.createElement('p', null, 'normal') });
assert.match(renderToStaticMarkup(boundary.render()), /normal/);
boundary.state = Boundary.getDerivedStateFromError(new Error('render failed'));
const fallback = renderToStaticMarkup(boundary.render());
assert.match(fallback, /role="alert"/);
assert.match(fallback, /새로고침/);
assert.match(fallback, /참여자 목록/);
console.log('Vote safety checks passed: malformed data, expiry, transaction failures, duplicate/change votes, read errors, recovery screen.');
