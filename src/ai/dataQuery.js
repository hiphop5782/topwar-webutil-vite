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
const displayNumber = value => value == null ? '미수집' : Number(value).toLocaleString('ko-KR', { maximumFractionDigits: 0 });
const numericPower = player => player.power != null && player.power !== '' && Number.isFinite(Number(player.power)) && Number(player.power) >= 0 ? Number(player.power) : null;
const sourceNote = '수집된 표본 기준입니다. 실시간 전체 인원이나 실제 전투 승패를 의미하지 않습니다. 서로 다른 조사 시점의 자료가 포함될 수 있습니다.';
const dateValid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function resolveQueryDates(plan, message, now = new Date()) {
    if (plan?.kind !== 'server_history') return plan;
    const today = now.toISOString().slice(0, 10);
    const end = Date.parse(today);
    const relativeDays = message.match(/최근\s*(\d+)\s*일|(?:last|past)\s+(\d+)\s+days|過去\s*(\d+)\s*日/i);
    let days = relativeDays ? Number(relativeDays[1] || relativeDays[2] || relativeDays[3]) : /최근\s*(?:한\s*달|1\s*개월|한\s*개월)|past\s+month|過去\s*1\s*か月/i.test(message) ? 30 : /최근\s*(?:일주일|한\s*주)|past\s+week/i.test(message) ? 7 : null;
    if (days !== null) {
        if (!Number.isInteger(days) || days < 1 || days > 3660) throw new Error('조회 기간은 1~3660일로 알려주세요.');
        return { ...plan, startDate: new Date(end - (days - 1) * 86400000).toISOString().slice(0, 10), endDate: today };
    }
    if (/지난\s*달|last\s+month|先月/i.test(message)) return { ...plan, startDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 10), endDate: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10) };
    if (/이번\s*달|this\s+month|今月/i.test(message)) return { ...plan, startDate: `${today.slice(0, 7)}-01`, endDate: today };
    return plan;
}

export function validateDataQuery(plan) {
    if (!plan || !queryKinds.includes(plan.kind) || !Array.isArray(plan.targets) || plan.targets.length < 1 || plan.targets.length > 4) throw new Error('조회 종류와 대상을 다시 알려주세요. 한 번에 최대 4개 대상을 비교할 수 있습니다.');
    const compare = plan.kind.endsWith('_compare');
    if (compare ? plan.targets.length < 2 : plan.targets.length !== 1) throw new Error(compare ? '비교할 대상을 두 개 이상 알려주세요.' : '요약 또는 이력 조회는 대상 하나를 알려주세요.');
    for (const target of plan.targets) {
        if (!target || typeof target.name !== 'string' || typeof target.uid !== 'string' || !Number.isInteger(target.server) || target.server < 0 || target.server > 99999 || target.name.length > 100 || target.uid.length > 30) throw new Error('조회 대상의 형식이 올바르지 않습니다.');
        if (plan.kind.startsWith('server_') ? !target.server : !target.name.trim() && !target.uid.trim()) throw new Error('서버 번호 또는 정확한 이름·ID를 알려주세요.');
    }
    for (const key of ['startDate', 'endDate']) if (typeof plan[key] !== 'string' || (plan[key] && !dateValid(plan[key]))) throw new Error('기간은 YYYY-MM-DD 형식으로 알려주세요.');
    if (plan.startDate && plan.endDate && plan.startDate > plan.endDate) throw new Error('시작일이 종료일보다 늦습니다.');
    if (plan.kind !== 'server_history' && (plan.startDate || plan.endDate)) throw new Error('현재 비교·요약은 최신 스냅샷만 지원합니다. 기간 지정은 서버 이동 이력에 사용할 수 있습니다.');
    return plan;
}

function ambiguity(label, candidates) {
    return { text: `${label} 대상을 하나로 특정하지 못했습니다. 서버 번호와 정확한 이름 또는 ID를 함께 알려주세요.`, columns: ['대상', '서버', 'ID'], rows: candidates.slice(0, 8).map(item => [item.name, item.server, item.uid]), notes: [`후보 ${candidates.length}개 중 최대 8개 표시`], links: [] };
}

// comparableIds: servers allowed in comparisons (season 5 and champion); summaries are not restricted.
export function querySnapshot(document, plan, comparableIds = null) {
    validateDataQuery(plan);
    if (!Array.isArray(document?.players)) throw new Error('통합 데이터 형식이 올바르지 않습니다.');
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
    const ineligible = server => ({ text: `s${server}: 5시즌·챔피언 시즌 서버만 비교할 수 있습니다. 그 이후 개설된 서버는 아직 성장 중이라 비교에서 제외합니다.`, columns: [], rows: [] });
    const base = { notes: [sourceNote], sources: [{ label: '통합 플레이어 스냅샷', path: 'overall/latest.json', at: document.sourceUpdatedAt || document.generatedAt || null }], links: [] };
    const resolved = [];
    if (plan.kind.startsWith('player_')) {
        for (const target of plan.targets) {
            const scope = players.filter(player => !target.server || Number(player.server) === target.server);
            let matches = target.uid ? scope.filter(player => String(player.uid) === target.uid) : scope.filter(player => normalize(player.nickname) === normalize(target.name));
            if (!matches.length && !target.uid) matches = scope.filter(player => normalize(player.nickname).includes(normalize(target.name)));
            if (!matches.length) return { ...base, text: `${target.name || target.uid}: 최신 수집 데이터에서 찾지 못했습니다. UID 또는 현재 닉네임을 확인해 주세요.`, columns: [], rows: [] };
            if (matches.length !== 1) return { ...base, ...ambiguity(target.name, matches.map(player => ({ name: player.nickname, server: player.server, uid: player.uid }))) };
            if (restricted && !comparableIds.has(Number(matches[0].server))) return { ...base, ...ineligible(matches[0].server) };
            resolved.push(matches[0]);
        }
        if (new Set(resolved.map(player => String(player.uid))).size !== resolved.length) throw new Error('같은 유저가 중복 선택됐습니다. 다른 비교 대상을 알려주세요.');
        const cutoff = freshnessCutoff(document);
        const old = resolved.filter(player => !(Date.parse(player.observedAt) >= cutoff));
        if (old.length) base.notes.push(`${old.map(player => player.nickname || player.uid).join(', ')}: 최근 ${defaultComparisonPeriod}일보다 오래된 조사 기록입니다. 현재 상태와 다를 수 있습니다.`);
        return { ...base, text: plan.kind === 'player_compare' ? '유저별 최신 수집 정보를 비교했습니다.' : '유저의 최신 수집 정보입니다.', columns: ['닉네임', 'UID', '서버', '길드', '레벨', '전투력', '조사 시각'], rows: resolved.map(player => [player.nickname || '-', String(player.uid), player.server, `[${player.allianceTag || '-'}] ${player.allianceName || ''}`, player.level ?? '미수집', displayNumber(numericPower(player)), player.observedAt || '미수집']), links: resolved.map(player => ({ label: `${player.nickname || player.uid} 상세`, path: `/information/data/player-detail?nickname=${encodeURIComponent(player.nickname || '')}` })), context: { ...plan, targets: resolved.map(player => ({ name: player.nickname || '', uid: String(player.uid), server: Number(player.server) })) } };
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
        if (!matches.length) return { ...base, text: `${target.name || `s${target.server}`}: ${target.server && stale.some(player => Number(player.server) === target.server) ? `최근 ${defaultComparisonPeriod}일 안에 조사된 기록이 없습니다. 그보다 오래된 기록만 있습니다.` : '최신 수집 데이터에서 찾지 못했습니다. 서버 번호와 길드 태그를 확인해 주세요.'}`, columns: [], rows: [] };
        if (matches.length !== 1) return { ...base, ...ambiguity(target.name, matches.map(entity => ({ name: entity.name, server: entity.server, uid: entity.detail }))) };
        resolved.push(guild ? matches[0] : { ...matches[0], ...compareServerPopulation(pool, matches[0].server, scope) });
    }
    if (new Set(resolved.map(entity => entity.id)).size !== resolved.length) throw new Error('같은 대상이 중복 선택됐습니다.');
    const staleEntities = buildComparisonEntities({ players: stale }, type);
    const staleCounts = resolved.map(entity => staleEntities.get(entity.id)?.metrics.players ?? 0);
    if (staleCounts.some(Boolean)) base.notes.push(`최근 ${defaultComparisonPeriod}일 안에 조사된 기록만 집계했습니다. 이전 기록 제외: ${resolved.map((entity, index) => `${entity.name} ${staleCounts[index]}명`).join(', ')}.`);
    const scopeLabel = scope === 'all' ? '' : `Top${scope} 기준 `;
    let text = plan.kind === 'server_summary' ? '서버의 최근 수집 표본을 요약했습니다.' : `${scopeLabel}수집 표본을 비교했습니다.`;
    if (compare && resolved.length === 2) {
        const [a, b] = resolved;
        const { winner, reason } = powerVerdict(type, a, b, scope);
        const ratio = coverageRatio(a.metrics.knownPower, b.metrics.knownPower);
        text = winner === 'a' || winner === 'b' ? `${scopeLabel}전투력 합계는 ${(winner === 'a' ? a : b).name} 우세입니다.` : winner === 'tie' ? `${scopeLabel}전투력 합계가 같습니다.` : reason === 'sample' ? `판정 보류: 전투력 수집 인원이 ${scope}명보다 적은 서버가 있어 같은 기준으로 비교할 수 없습니다.` : reason === 'coverage' ? `판정 보류: 전투력 수집 인원이 ${ratio === null ? '한쪽에 없어' : `${ratio.toFixed(1)}배 차이 나서`} 합계는 실제 전력보다 수집량을 반영합니다. 평균 전투력을 참고해 주세요.` : '판단할 데이터가 부족합니다.';
    } else if (compare && scope !== 'all' && resolved.some(entity => entity.metrics.knownPower < Number(scope))) base.notes.push(`전투력 수집 인원이 ${scope}명보다 적은 서버가 있어 같은 기준의 비교가 아닙니다.`);
    const metricKeys = guild ? ['players', 'knownPower', 'totalPower', 'averagePower', 'maxPower'] : compare ? ['knownPower', 'totalPower', 'averagePower', 'medianPower', 'maxPower'] : ['players', 'knownPower', 'totalPower', 'averagePower', 'medianPower', 'maxPower'];
    const metricLabels = { players: '수집 인원', knownPower: scope === 'all' ? '전투력 수집 인원' : `Top${scope} 인원`, totalPower: '전투력 합계', averagePower: '평균 전투력', medianPower: '중앙값 전투력', maxPower: '최대 전투력' };
    return { ...base, text, columns: ['대상', '서버', ...metricKeys.map(key => metricLabels[key])], rows: resolved.map(entity => [entity.name, entity.server, ...metricKeys.map(key => displayNumber(entity.metrics[key]))]), links: resolved.map(entity => ({ label: `${entity.name} 상세`, path: `/information/data/overall?view=${guild ? 'alliances' : 'servers'}&server=${entity.server}${guild ? `&alliance=${encodeURIComponent(entity.tag || entity.allianceName || entity.detail)}` : ''}` })), context: { ...plan, targets: resolved.map(entity => ({ name: guild ? entity.tag || entity.allianceName || '' : '', uid: guild ? entity.detail : '', server: entity.server })) } };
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
    const text = successful.length ? `s${server} 이동 감지 기록 (${plan.startDate} ~ ${plan.endDate}, UTC): 유입 ${inbound}건, 유출 ${outbound}건${failed ? ' — 일부 파일 조회 실패로 불완전한 집계입니다.' : '.'}` : '해당 기간의 이동 이력을 확인할 수 없습니다. 기록이 없다는 뜻은 아닙니다.';
    return { text, columns: ['감지 시각', '닉네임', 'UID', '이전 서버', '이후 서버'], rows: rows.slice(0, 50).map(row => [row.detectedAt, row.nickname || '-', String(row.uid), row.fromServer, row.toServer]), notes: [sourceNote, `조회 성공 ${successful.length}/${files.length}개 파일. 반복 이동은 각각 집계하며, 최신 50건까지 표시합니다.`, '서버 역사 전체가 아닌 수집된 서버 이동 기록입니다. 감지 시각은 실제 이동 시각과 다를 수 있습니다.'], sources: successful.map(file => ({ label: `서버 이동 ${file.date}`, path: file.path, at: file.at })), links: [{ label: '유입 이력 보기', path: `/information/data/move?in=${server}&begin=${plan.startDate}&end=${plan.endDate}` }, { label: '유출 이력 보기', path: `/information/data/move?out=${server}&begin=${plan.startDate}&end=${plan.endDate}` }], context: plan };
}

export async function executeDataQuery(input, repository, progress = () => {}) {
    const plan = validateDataQuery(input);
    progress('데이터를 조회하고 있습니다…');
    if (plan.kind !== 'server_history') {
        const [document, directory] = await Promise.all([repository.loadOverallLatest(), plan.kind.endsWith('_compare') ? repository.loadServerDirectory() : null]);
        const result = querySnapshot(document, plan, directory ? comparableServerIds(directory) : null);
        const comparisonPath = comparisonPathForTargets(result.context?.kind, result.context?.targets);
        if (comparisonPath) result.links.unshift({ label: '비교 전용 페이지 열기', path: comparisonPath });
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
        progress(`이동 이력을 조회하고 있습니다… ${results.length}/${files.length}`);
    }
    return summarizeServerHistory(dated, files, results);
}
