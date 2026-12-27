// Only presentation fields leave the server. Diagnostics, handler sources and raw game records stay out.
export function characterView(d) {
    const array = value => Array.isArray(value) ? value : [];
    const text = value => typeof value === 'string' ? value.slice(0, 300) : null;
    const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
    const options = list => array(list).map(o => ({name: text(o.name), kind: text(o.kind), unit: text(o.unit), value: number(o.value), displayValue: text(o.displayValue)}));
    const animal = b => b ? {name: text(b.name), level: number(b.level), star: number(b.star), potential: number(b.potential), placementStatus: text(b.placementStatus), placements: array(b.placements).map(p => ({fieldId: p.fieldId, slotId: p.slotId})), options: options(b.options)} : null;
    const heroMap = new Map([...array(d.heroes?.listItems), ...array(d.heroes?.items)].map(h => [h.heroIdCandidate, h]));
    const hero = h => ({name: text(h?.name), level: number(h?.detail?.resolvedLevel ?? h?.level), star: number(h?.star), exclusive: number(h?.eligibility?.awakening?.exclusiveSkillLevel), awakening: number(h?.awakening?.level), skills: array(h?.skills?.items).map(s => ({slot: number(s.slot), level: number(s.level)}))});
    const chipOption = o => ({name: text(o.name), value: number(o.value ?? (typeof o.rawValue === 'number' ? o.rawValue / 100 : null)), unit: text(o.unit)});
    const categories = Object.values(d.profile?.categories || {}).filter(c => c.label !== '영광의 장식').map(c => ({label: text(c.label), names: [...new Set(array(c.ownedItems).map(i => text(i.name)).filter(n => n && !['기본', '효과 없음'].includes(n)))]}));
    const inventory = array(d.inventory?.items).map(i => ({name: text(i.name), count: number(i.count)}));
    const diamonds = inventory.reduce((sum, i) => {const match = i.name?.match(/^([\d,]+)\s*다이아$/); return sum + (match ? Number(match[1].replace(/,/g, '')) * (i.count || 0) : 0);}, 0);
    const featured = {'기지 외관': ['히페리온 천공성', '풍간만년권', '신비한 매직볼', '구름 위의 성', '영광의 전당', '팬텀 전투함'], '대열 외관': ['헬 파이어'], '기지 효과': ['폭풍의 불씨', '눈보라 강림', '플로팅 라이트', '스타더스트 글로우', '환영의 삼각'], '기지 오라': ['사이버펄스']};
    const compact = n => n.replace(/\s/g, '');
    return {
        version: text(d.schemaVersion), collectedAt: text(d.collectedAt), ok: d.ok === true, qualityOk: d.qualityOk === true,
        account: {nickname: text(d.account?.nickname), server: d.account?.server == null ? null : text(String(d.account.server)), level: number(d.account?.level), vip: number(d.account?.vip)},
        troops: array(d.troopSpecs?.items).filter(t => t.ok && t.report).map(t => ({number: number(t.number), armyName: text(t.armyName), power: number(t.report.actualPower), size: number(t.report.totalTroops), heroes: array(t.params?.heroList).map(id => hero(heroMap.get(id))), stats: array(t.report.stats).map(s => ({name: text(s.name), value: text(s.value)}))})),
        heroes: array(d.heroes?.items).map(hero),
        beasts: {count: number(d.beasts?.inventory?.count), fields: array(d.beasts?.fields).map(f => ({id: number(f.id), status: text(f.unlockStatus), slots: array(f.slots).map(s => ({id: number(s.id), level: number(s.level), active: s.activationStatus === 'ACTIVE', beast: animal(s.beast)}))})), items: array(d.beasts?.inventory?.items).map(animal)},
        ht: {count: number(d.htChips?.count), equipped: number(d.htChips?.equippedCount), mother: d.htChips?.mothership ? {currentParts: number(d.htChips.mothership.currentParts), totalParts: number(d.htChips.mothership.totalParts), unlockedStage: number(d.htChips.mothership.unlockedStage), totalStages: number(d.htChips.mothership.totalStages)} : null, mechas: array(d.htChips?.equippedMechas).map(m => ({id: number(m.mechaId), chips: array(m.chips).map(c => ({position: number(c.position), level: number(c.level), base: array(c.baseOptions).map(chipOption), random: array(c.randomOptions).map(chipOption)}))}))},
        formation: {scienceTotal: number(d.formation?.science?.totalLevel), scienceMax: number(d.formation?.science?.expectedMaxTotal), science: array(d.formation?.science?.items).map(s => ({name: text(s.name), level: number(s.level)})), remaining: number(d.formation?.talents?.remaining), estimatedSpent: number(d.formation?.talents?.estimatedSpent), forms: array(d.formation?.formations).map(f => ({name: text(f.name), level: number(f.level), grade: number(f.quality), slots: array(f.slots).map(s => ({level: number(s.level), unlocked: s.unlocked === true}))}))},
        categories, highlights: Object.entries(featured).map(([label, names]) => ({label, items: names.map(name => ({name, owned: categories.find(c => c.label === label)?.names.some(n => compact(n) === compact(name)) || false}))})), inventory, diamonds,
        status: Object.fromEntries(['heroes', 'beasts', 'arsenal', 'formation', 'htChips', 'troopSpecs'].map(k => [k, {ok: d[k]?.ok === true, qualityOk: (d[k]?.qualityOk ?? d[k]?.detailQualityOk) === true}]))
    };
}
