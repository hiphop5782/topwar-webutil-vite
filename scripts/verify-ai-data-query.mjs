import assert from 'node:assert/strict';
import { buildComparisonEntities, compareServerPopulation, guildComparisonId } from '../src/utils/compareData.js';
import { executeDataQuery, querySnapshot, resolveQueryDates, summarizeServerHistory, validateDataQuery } from '../src/ai/dataQuery.js';
import { parseChatResponse } from '../src/ai/chatClient.js';

const player = (uid, nickname, server, power, allianceId, allianceTag) => ({ uid, nickname, server, power, allianceId, allianceTag, allianceName: allianceTag, observedAt: '2026-11-27T00:00:00Z' });
const a = player('1', 'Alpha', 3223, 100, '10', 'AAA');
const document = { sourceUpdatedAt: '2026-11-27T00:00:00Z', players: [a, a, player('2', 'Beta', 3223, null, '10', 'AAA'), player('3', 'Alpha', 3224, 300, '20', 'BBB'), player('4', 'Delta', 3224, 500, '21', 'AAA')] };
const target = (server = 0, name = '', uid = '') => ({ server, name, uid });
const plan = (kind, targets) => ({ kind, targets, startDate: '', endDate: '' });
const servers = plan('server_compare', [target(3223), target(3224)]);
const serverResult = querySnapshot(document, servers);
// Server comparisons use the page's default Top50 scope: Top50 players, total, average, median, max.
assert.deepEqual(serverResult.columns.slice(2), ['Top50 인원', '전투력 합계', '평균 전투력', '중앙값 전투력', '최대 전투력']);
assert.deepEqual(serverResult.rows[0], ['s3223', 3223, '1', '100', '100', '100', '100']);
assert.deepEqual(serverResult.rows[1], ['s3224', 3224, '2', '800', '400', '400', '500']);
assert.match(serverResult.text, /판정 보류: 전투력 수집 인원이 50명보다/);
// With 50+ players on both sides the chat names the same leader and numbers as the comparison page.
const big = { sourceUpdatedAt: '2026-11-27T00:00:00Z', players: [3223, 3224].flatMap((server, side) => Array.from({ length: 60 }, (_, index) => player(`${server}-${index}`, `P${server}-${index}`, server, (index + 1) * (side ? 2 : 1), '', ''))) };
const bigResult = querySnapshot(big, servers);
assert.match(bigResult.text, /Top50 기준 전투력 합계는 s3224 우세/);
const pageEntity = compareServerPopulation(big, 3224, '50');
assert.deepEqual(bigResult.rows[1].slice(2), ['knownPower', 'totalPower', 'averagePower', 'medianPower', 'maxPower'].map(key => Number(pageEntity.metrics[key]).toLocaleString('ko-KR', { maximumFractionDigits: 0 })));
// Records older than 30 days are excluded from group totals and reported.
const withOld = { ...document, players: [...document.players, { ...player('9', 'Old', 3223, 9000, '10', 'AAA'), observedAt: '2025-01-01T00:00:00Z' }, { ...player('8', 'Gone', 3225, 1, '', ''), observedAt: '2025-01-01T00:00:00Z' }] };
const freshResult = querySnapshot(withOld, servers);
assert.deepEqual(freshResult.rows[0], ['s3223', 3223, '1', '100', '100', '100', '100']);
assert(freshResult.notes.some(note => /s3223 1명/.test(note)));
assert.match(querySnapshot(withOld, plan('server_summary', [target(3225)])).text, /오래된 기록만/);
assert(querySnapshot(withOld, plan('player_summary', [target(0, '', '9')])).notes.some(note => /오래된 조사 기록/.test(note)));
const guildResult = querySnapshot(document, plan('guild_compare', [target(3223, 'AAA'), target(3224, 'BBB')]));
assert.match(guildResult.text, /^전투력 합계는 \[BBB\] BBB 우세/);
assert.equal(guildResult.context.targets[1].uid, '20');
// The chat's comparison link must open the same guild entities on the comparison page.
const guildLink = (await executeDataQuery(plan('guild_compare', [target(3223, 'AAA'), target(3224, 'BBB')]), { loadOverallLatest: async () => document, loadServerDirectory: async () => ({ seasons: { 'Champion Season': { servers: [3223, 3224] } } }) })).links[0].path;
assert.deepEqual(['left', 'right'].map(side => new URL(guildLink, 'http://x').searchParams.get(side)), [guildComparisonId(3223, '10'), guildComparisonId(3224, '20')]);
assert(['left', 'right'].every(side => buildComparisonEntities(document, 'guilds').has(new URL(guildLink, 'http://x').searchParams.get(side))));
// Comparisons are limited to season 5 / champion servers; summaries are not.
const eligible = new Set([3223]);
assert.match(querySnapshot(document, servers, eligible).text, /s3224: 5시즌·챔피언/);
assert.match(querySnapshot(document, plan('player_compare', [target(0, '', '1'), target(0, '', '3')]), eligible).text, /s3224: 5시즌/);
assert.match(querySnapshot(document, plan('guild_compare', [target(0, 'AAA'), target(3224, 'BBB')]), eligible).text, /s3224: 5시즌/);
// AAA also exists on 3224; once that server is excluded both targets resolve to the 3223 guild.
assert.throws(() => querySnapshot(document, plan('guild_compare', [target(0, 'AAA'), target(3223, 'AAA')]), eligible), /중복/);
assert.equal(querySnapshot(document, plan('server_summary', [target(3224)]), eligible).rows.length, 1);
const compareRepository = { loadOverallLatest: async () => document, loadServerDirectory: async () => ({ seasons: { S5: { servers: [3223] }, 'Champion Season': { servers: [3224] } } }) };
assert.equal((await executeDataQuery(servers, compareRepository)).rows.length, 2);
assert.match((await executeDataQuery(servers, { ...compareRepository, loadServerDirectory: async () => ({ seasons: { S5: { servers: [3223] } } }) })).text, /s3224: 5시즌/);
assert.equal(querySnapshot(document, plan('server_summary', [target(3223)])).rows.length, 1);
assert.equal(querySnapshot(document, plan('player_summary', [target(0, 'Alpha')])).rows.length, 2);
assert.equal(querySnapshot(document, plan('player_summary', [target(3223, 'Alpha')])).context.targets[0].uid, '1');
assert.equal(querySnapshot(document, plan('player_compare', [target(0, '', '1'), target(0, '', '3')])).rows.length, 2);
assert.equal(querySnapshot(document, plan('guild_compare', [target(3223, 'AAA'), target(3224, 'BBB')])).rows[0][2], '2');
assert.match(querySnapshot(document, plan('guild_compare', [target(0, 'AAA'), target(3224, 'BBB')])).text, /특정하지/);
assert.match(querySnapshot(document, plan('server_summary', [target(9999)])).text, /찾지 못/);
assert.throws(() => validateDataQuery({ ...servers, startDate: '2026-11-01' }), /최신 스냅샷/);
assert.throws(() => validateDataQuery(plan('server_compare', [target(3223)])), /두 개 이상/);
assert.throws(() => validateDataQuery({ ...plan('server_history', [target(3223)]), startDate: '2026-02-30' }), /YYYY/);
const historyPlan = { ...plan('server_history', [target(3223)]), startDate: '2026-11-01', endDate: '2026-11-27' };
assert.equal(resolveQueryDates(historyPlan, '최근 한달 이력', new Date('2026-11-27')).startDate, '2026-10-29');
assert.equal(resolveQueryDates(historyPlan, '지난달 이력', new Date('2026-01-27')).startDate, '2025-12-01');
assert.equal(resolveQueryDates(historyPlan, '최근 7일 이력', new Date('2026-11-27')).startDate, '2026-11-21');
const movement = { uid: '1', nickname: 'Alpha', fromServer: 3224, toServer: 3223, detectedAt: '2026-11-26T12:00:00Z' };
const files = [{ date: '2026-11-26', path: 'overall/movement/2026-11-26.json' }, { date: '2026-11-27', path: 'overall/movement/2026-11-27.json' }];
const result = summarizeServerHistory(historyPlan, files, [{ status: 'fulfilled', value: { rows: [movement, movement, { ...movement, detectedAt: '2026-10-01T00:00:00Z' }] } }, { status: 'rejected' }]);
assert.equal(result.rows.length, 1);
assert.match(result.text, /유입 1건, 유출 0건/);
assert.match(result.text, /불완전/);
assert.equal(result.sources.length, 1);
assert.match(summarizeServerHistory(historyPlan, [], []).text, /확인할 수 없습니다/);
let active = 0;
let peak = 0;
await executeDataQuery(historyPlan, { listOverallHistoryFiles: async () => Array.from({ length: 9 }, () => files[0]), loadDataFile: async () => { active++; peak = Math.max(peak, active); await new Promise(resolve => setTimeout(resolve, 5)); active--; return { rows: [] }; } });
assert.equal(peak, 4);
const parsed = parseChatResponse({ message: { content: JSON.stringify({ type: 'data', reply: 'made-up response ignored', plan: servers }) } });
assert.equal(parsed.reply, undefined);
assert.deepEqual(parsed.plan, servers);
console.log('PASS all 6 query kinds, duplicate UID, missing power, ambiguous names/guilds, dates, partial failures, deduplicated history, concurrency and validated model plans');
