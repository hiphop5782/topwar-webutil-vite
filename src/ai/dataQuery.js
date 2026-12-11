import i18n from 'i18next';
import { buildComparisonEntities, comparableServerIds, compareServerPopulation, comparisonPathForTargets, coverageRatio, defaultComparisonPeriod, defaultServerScope, freshnessCutoff, powerVerdict, splitByFreshness } from '../utils/compareData.js';

export const queryKinds = ['player_summary', 'player_compare', 'guild_compare', 'server_summary', 'server_compare', 'server_history'];
export const dataQuerySchema = {
    type: 'object', additionalProperties: false,
    properties: {
        kind: { type: 'string', enum: queryKinds },
        targets: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' }, uid: { type: 'string' }, server: { type: 'integer', minimum: 0 } }, required: ['name', 'uid', 'server'] } },
        startDate: { type: 'string', description: 'YYYY-MM-DD or empty for default' },
        endDate: { type: 'string', description: 'YYYY-MM-DD or empty for today' },
    },
    required: ['kind', 'targets', 'startDate', 'endDate'],
};

const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
// Chat answers follow the site language; Korean words in the regexes below parse what users type and stay as they are.
const tr = (key, options) => i18n.t(`viewer:chatbot.data.${key}`, options);
const locale = () => ({ ko: 'ko-KR', ja: 'ja-JP' })[i18n.resolvedLanguage] ?? 'en-US';
const displayNumber = value => value == null ? tr('notCollected') : Number(value).toLocaleString(locale(), { maximumFractionDigits: 0 });
const numericPower = player => player.power != null && player.power !== '' && Number.isFinite(Number(player.power)) && Number(player.power) >= 0 ? Number(player.power) : null;
const sourceNote = () => tr('sourceNote');
const dateValid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function resolveQueryDates(plan, message, now = new Date()) {
    if (plan?.kind !== 'server_history') return plan;
    const today = now.toISOString().slice(0, 10);
    const end = Date.parse(today);
    const relativeDays = message.match(/최근\s*(\d+)\s*일|(?:last|past)\s+(\d+)\s+days|過去\s*(\d+)\s*日/i);
    let days = relativeDays ? Number(relativeDays[1] || relativeDays[2] || relativeDays[3]) : /최근\s*(?:한\s*달|1\s*개월|한\s*개월)|past\s+month|過去\s*1\s*か月/i.test(message) ? 30 : /최근\s*(?:일주일|한\s*주)|past\s+week/i.test(message) ? 7 : null;
    if (days !== null) {
        if (!Number.isInteger(days) || days < 1 || days > 3660) throw new Error(tr('error.periodRange'));
        return { ...plan, startDate: new Date(end - (days - 1) * 86400000).toISOString().slice(0, 10), endDate: today };
    }
    if (/지난\s*달|last\s+month|先月/i.test(message)) return { ...plan, startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10), endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10) };
    if (/이번\s*달|this\s+month|今月/i.test(message)) return { ...plan, startDate: `${today.slice(0, 7)}-01`, endDate: today };
    return plan;
}

export function validateDataQuery(plan) {
    if (!plan || !queryKinds.includes(plan.kind) || !Array.isArray(plan.targets) || plan.targets.length < 1 || plan.targets.length > 4) throw new Error(tr('error.kindTargets'));
    const compare = plan.kind.endsWith('_compare');
    if (compare ? plan.targets.length < 2 : plan.targets.length !== 1) throw new Error(tr(compare ? 'error.compareTwo' : 'error.summaryOne'));
    for (const target of plan.targets) {
        if (!target || typeof target.name !== 'string' || typeof target.uid !== 'string' || !Number.isInteger(target.server) || target.server < 0 || target.server > 99999 || target.name.length > 100 || target.uid.length > 30) throw new Error(tr('error.targetFormat'));
        if (plan.kind.startsWith('server_') ? !target.server : !target.name.trim() && !target.uid.trim()) throw new Error(tr('error.targetRequired'));
    }
    for (const key of ['startDate', 'endDate']) if (typeof plan[key] !== 'string' || (plan[key] && !dateValid(plan[key]))) throw new Error(tr('error.dateFormat'));
    if (plan.startDate && plan.endDate && plan.startDate > plan.endDate) throw new Error(tr('error.dateOrder'));
    if (plan.kind !== 'server_history' && (plan.startDate || plan.endDate)) throw new Error(tr('error.snapshotOnly'));
    return plan;
}

function ambiguity(label, candidates) {
    return { text: tr('ambiguous', { label }), columns: [tr('column.target'), tr('column.server'), 'ID'], rows: candidates.slice(0, 8).map(item => [item.name, item.server, item.uid]), notes: [tr('ambiguousNote', { count: candidates.length })], links: [] };
}

// comparableIds: servers allowed in comparisons (season 5 and champion); summaries are not restricted.
export function querySnapshot(document, plan, comparableIds = null) {
    validateDataQuery(plan);
    if (!Array.isArray(document?.players)) throw new Error(tr('error.dataFormat'));
    // Groups use the same recent-records window as the comparison page so both show the same numbers.
    const groupKind = !plan.kind.startsWith('player_');
    const { recent, stale } = groupKind ? splitByFreshness(document) : { recent: document.players, stale: [] };
    const seen = new Set();
    const players = recent.filter(player => {
        if (player.uid == null || seen.has(String(player.uid))) return false;
        seen.add(String(player.uid));
        return true;
    });
    const restricted = comparableIds && plan.kind.endsWith('_compare');
    const ineligible = server => ({ text: tr('ineligible', { server }), columns: [], rows: [] });
    const base = { notes: [sourceNote()], sources: [{ label: tr('snapshotSource'), path: 'overall/latest.json', at: document.sourceUpdatedAt || document.generatedAt || null }], links: [] };
    const resolved = [];
    if (plan.kind.startsWith('player_')) {
        for (const target of plan.targets) {
            const scope = players.filter(player => !target.server || Number(player.server) === target.server);
            let matches = target.uid ? scope.filter(player => String(player.uid) === target.uid) : scope.filter(player => normalize(player.nickname) === normalize(target.name));
            if (!matches.length && !target.uid) matches = scope.filter(player => normalize(player.nickname).includes(normalize(target.name)));
            if (!matches.length) return { ...base, text: tr('playerNotFound', { name: target.name || target.uid }), columns: [], rows: [] };
            if (matches.length !== 1) return { ...base, ...ambiguity(target.name, matches.map(player => ({ name: player.nickname, server: player.server, uid: player.uid }))) };
            if (restricted && !comparableIds.has(Number(matches[0].server))) return { ...base, ...ineligible(matches[0].server) };
            resolved.push(matches[0]);
        }
        if (new Set(resolved.map(player => String(player.uid))).size !== resolved.length) throw new Error(tr('error.duplicatePlayer'));
        const cutoff = freshnessCutoff(document);
        const old = resolved.filter(player => !(Date.parse(player.observedAt) >= cutoff));
        if (old.length) base.notes.push(tr('oldRecord', { names: old.map(player => player.nickname || player.uid).join(', '), days: defaultComparisonPeriod }));
        return { ...base, text: tr(plan.kind === 'player_compare' ? 'playerCompared' : 'playerSummary'), columns: [tr('column.nickname'), 'UID', tr('column.server'), tr('column.guild'), tr('column.level'), tr('column.power'), tr('column.observedAt')], rows: resolved.map(player => [player.nickname || '-', String(player.uid), player.server, `[${player.allianceTag || '-'}] ${player.allianceName || ''}`, player.level ?? tr('notCollected'), displayNumber(numericPower(player)), player.observedAt || tr('notCollected')]), links: resolved.map(player => ({ label: tr('detailLink', { name: player.nickname || player.uid }), path: `/information/data/player-detail?nickname=${encodeURIComponent(player.nickname || '')}` })), context: { ...plan, targets: resolved.map(player => ({ name: player.nickname || '', uid: String(player.uid), server: Number(player.server) })) } };
    }
    // Servers and guilds are aggregated by compareData.js, the same code the comparison page uses.
    const guild = plan.kind === 'guild_compare';
    const type = guild ? 'guilds' : 'servers';
    const compare = plan.kind.endsWith('_compare');
    const scope = compare && !guild ? defaultServerScope : 'all';
    const blocked = restricted && plan.targets.find(target => target.server && !comparableIds.has(target.server));
    if (blocked) return { ...base, ...ineligible(blocked.server) };
    const pool = { players: restricted ? players.filter(player => comparableIds.has(Number(player.server))) : players };
    const entities = buildComparisonEntities(pool, type);
    for (const target of plan.targets) {
        const candidates = [...entities.values()].filter(entity => !target.server || entity.server === target.server);
        const matches = guild ? candidates.filter(entity => target.uid ? entity.detail === target.uid : [entity.name, entity.tag, entity.allianceName, entity.tag && `[${entity.tag}]`].some(value => value && normalize(value) === normalize(target.name))) : candidates;
        if (!matches.length) return { ...base, text: `${target.name || `s${target.server}`}: ${target.server && stale.some(player => Number(player.server) === target.server) ? tr('groupStaleOnly', { days: defaultComparisonPeriod }) : tr('groupNotFound')}`, columns: [], rows: [] };
        if (matches.length !== 1) return { ...base, ...ambiguity(target.name, matches.map(entity => ({ name: entity.name, server: entity.server, uid: entity.detail }))) };
        resolved.push(guild ? matches[0] : { ...matches[0], ...compareServerPopulation(pool, matches[0].server, scope) });
    }
    if (new Set(resolved.map(entity => entity.id)).size !== resolved.length) throw new Error(tr('error.duplicateTarget'));
    const staleEntities = buildComparisonEntities({ players: stale }, type);
    const staleCounts = resolved.map(entity => staleEntities.get(entity.id)?.metrics.players ?? 0);
    if (staleCounts.some(Boolean)) base.notes.push(tr('staleExcluded', { days: defaultComparisonPeriod, list: resolved.map((entity, index) => tr('staleItem', { name: entity.name, count: staleCounts[index] })).join(', ') }));
    const scopeLabel = scope === 'all' ? '' : tr('scopePrefix', { scope });
    let text = plan.kind === 'server_summary' ? tr('serverSummarized') : tr('compared', { prefix: scopeLabel });
    if (compare && resolved.length === 2) {
        const [a, b] = resolved;
        const { winner, reason } = powerVerdict(type, a, b, scope);
        const ratio = coverageRatio(a.metrics.knownPower, b.metrics.knownPower);
        text = winner === 'a' || winner === 'b' ? tr('powerWinner', { prefix: scopeLabel, name: (winner === 'a' ? a : b).name }) : winner === 'tie' ? tr('powerTie', { prefix: scopeLabel }) : reason === 'sample' ? tr('heldSample', { scope }) : reason === 'coverage' ? (ratio === null ? tr('heldCoverageMissing') : tr('heldCoverageRatio', { ratio: ratio.toFixed(1) })) : tr('insufficient');
    } else if (compare && scope !== 'all' && resolved.some(entity => entity.metrics.knownPower < Number(scope))) base.notes.push(tr('scopeNote', { scope }));
    const metricKeys = guild ? ['players', 'knownPower', 'totalPower', 'averagePower', 'maxPower'] : compare ? ['knownPower', 'totalPower', 'averagePower', 'medianPower', 'maxPower'] : ['players', 'knownPower', 'totalPower', 'averagePower', 'medianPower', 'maxPower'];
    const metricLabels = { players: tr('metric.players'), knownPower: scope === 'all' ? tr('metric.knownPower') : tr('metric.topPlayers', { scope }), totalPower: tr('metric.totalPower'), averagePower: tr('metric.averagePower'), medianPower: tr('metric.medianPower'), maxPower: tr('metric.maxPower') };
    return { ...base, text, columns: [tr('column.target'), tr('column.server'), ...metricKeys.map(key => metricLabels[key])], rows: resolved.map(entity => [entity.name, entity.server, ...metricKeys.map(key => displayNumber(entity.metrics[key]))]), links: resolved.map(entity => ({ label: tr('detailLink', { name: entity.name }), path: `/information/data/overall?view=${guild ? 'alliances' : 'servers'}&server=${entity.server}${guild ? `&alliance=${encodeURIComponent(entity.tag || entity.allianceName || entity.detail)}` : ''}` })), context: { ...plan, targets: resolved.map(entity => ({ name: guild ? entity.tag || entity.allianceName || '' : '', uid: guild ? entity.detail : '', server: entity.server })) } };
}

export function summarizeServerHistory(plan, files, results) {
    const server = plan.targets[0].server;
    const rows = [];
    const seen = new Set();
    let failed = 0;
    const successful = [];
    results.forEach((result, index) => {
        if (result.status !== 'fulfilled' || !Array.isArray(result.value?.rows)) { failed++; return; }
        successful.push({ ...files[index], at: result.value.updatedAt || null });
        for (const row of result.value.rows) {
            if (Number(row.fromServer) !== server && Number(row.toServer) !== server) continue;
            const date = String(row.detectedAt || '').slice(0, 10);
            if (!dateValid(date) || date < plan.startDate || date > plan.endDate) continue;
            const key = JSON.stringify([row.uid, row.fromServer, row.toServer, row.detectedAt]);
            if (seen.has(key)) continue;
            seen.add(key);
            rows.push(row);
        }
    });
    rows.sort((a, b) => String(b.detectedAt).localeCompare(String(a.detectedAt)));
    const inbound = rows.filter(row => Number(row.toServer) === server).length;
    const outbound = rows.filter(row => Number(row.fromServer) === server).length;
    const text = successful.length ? tr(failed ? 'historyPartial' : 'history', { server, start: plan.startDate, end: plan.endDate, inbound, outbound }) : tr('historyNone');
    return { text, columns: [tr('column.detectedAt'), tr('column.nickname'), 'UID', tr('column.fromServer'), tr('column.toServer')], rows: rows.slice(0, 50).map(row => [row.detectedAt, row.nickname || '-', String(row.uid), row.fromServer, row.toServer]), notes: [sourceNote(), tr('historyFiles', { ok: successful.length, total: files.length }), tr('historyScope')], sources: successful.map(file => ({ label: tr('movementSource', { date: file.date }), path: file.path, at: file.at })), links: [{ label: tr('inboundLink'), path: `/information/data/move?in=${server}&begin=${plan.startDate}&end=${plan.endDate}` }, { label: tr('outboundLink'), path: `/information/data/move?out=${server}&begin=${plan.startDate}&end=${plan.endDate}` }], context: plan };
}

export async function executeDataQuery(input, repository, progress = () => {}) {
    const plan = validateDataQuery(input);
    progress(tr('progress'));
    if (plan.kind !== 'server_history') {
        const [document, directory] = await Promise.all([repository.loadOverallLatest(), plan.kind.endsWith('_compare') ? repository.loadServerDirectory() : null]);
        const result = querySnapshot(document, plan, directory ? comparableServerIds(directory) : null);
        const comparisonPath = comparisonPathForTargets(result.context?.kind, result.context?.targets);
        if (comparisonPath) result.links.unshift({ label: tr('comparePage'), path: comparisonPath });
        return result;
    }
    const endDate = plan.endDate || new Date().toISOString().slice(0, 10);
    const startDate = plan.startDate || new Date(Date.parse(endDate) - 29 * 86400000).toISOString().slice(0, 10);
    const dated = validateDataQuery({ ...plan, startDate, endDate });
    // 파일 날짜와 감지 날짜가 다를 수 있으므로 감지일 필터는 원문 행에 적용한다.
    // topwar-json이 날짜별 파일을 합친 파일을 제공하면 한 번에 받고, 없으면 날짜별로 4개씩 받는다.
    const merged = repository.loadMergedOverallHistory ? await repository.loadMergedOverallHistory('movement') : null;
    if (merged) return summarizeServerHistory(dated, merged.files, merged.results);
    const files = await repository.listOverallHistoryFiles('movement');
    const results = [];
    for (let offset = 0; offset < files.length; offset += 4) {
        results.push(...await Promise.allSettled(files.slice(offset, offset + 4).map(file => repository.loadDataFile(file.path))));
        progress(tr('historyProgress', { done: results.length, total: files.length }));
    }
    return summarizeServerHistory(dated, files, results);
}
