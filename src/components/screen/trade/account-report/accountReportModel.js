// Turns the in-game collector dump (schema 0.9.x) into the small model the report screens render.
// The dump is several MB of raw panel data, so only the fields the screens need are kept.

// Appearances worth pointing out on a sale post, per skin category, in the order they are shown.
export const FEATURED_GROUPS = [
    { key: "baseSkins", title: "주요 기지 외관", names: ["구름 위의 성", "풍간만년권", "운산미경도", "히페리온 천공성", "신비한 매직볼", "팬클럽 단장", "인기 스타", "영광의 전당", "팬텀 전투함"] },
    { key: "formationSkins", title: "주요 대열 외관", names: ["헬 파이어", "황금 눈물", "히페리온 정찰자", "신선의 유람", "보이드 아이", "좀비 군단", "찬란한 날개", "운권용행", "라이트 퓨어리", "투슬리스", "가면 슈퍼스타"] },
    { key: "baseEffects", title: "주요 기지 효과", names: ["폭풍의 불씨", "눈보라 강림", "플로팅 라이트", "스타더스트 글로우", "환영의 삼각"] },
];

// "찬란한 날개"는 이름이 같은 외관이 둘이다. 85번은 보유 효과가 없어, 전체 공격력이 붙는 218번만 주요 외관으로 본다.
const FEATURED_IDS = { "찬란한 날개": "218" };
const matchesFeatured = (item, name) => item.name === name && (!FEATURED_IDS[name] || String(item.id) === FEATURED_IDS[name]);

export function featuredItems(skins) {
    return FEATURED_GROUPS.map(group => {
        const items = skins.find(category => category.key === group.key)?.items || [];
        return { ...group, items: group.names.map(name => items.find(item => matchesFeatured(item, name))).filter(Boolean) };
    }).filter(group => group.items.length);
}

export const isFeatured = (categoryKey, item) => FEATURED_GROUPS.some(group => group.key === categoryKey && group.names.some(name => matchesFeatured(item, name)));

// 버프기지: 주요 외관은 아니지만 능력치 때문에 찾는 기지. 목록에서 주요 외관 바로 다음에 다른 색으로 모은다.
const BUFF_BASES = new Set(["섀터돔", "섀도우 드래곤", "유령 해적선", "블루 드림", "핑크 럭셔리", "가면 카니발", "아크", "비취옥 궁전", "코브라 아일랜드", "크리스탈 오두막", "아틀란티스", "플라잉 매직 캐슬", "피닉스 캐슬", "R.P.D."]);
export const isBuffBase = (categoryKey, item) => categoryKey === "baseSkins" && BUFF_BASES.has(item.name);

// Sale posts hide what identifies the account: server digits after the first, and the whole nickname.
export const maskServer = server => server ? `S${String(server)[0]}${"X".repeat(Math.max(String(server).length - 1, 0))}` : "-";
// 글자 수도 드러나지 않게 길이를 고정한다.
export const maskNickname = name => name ? "*****" : "";
// 공유용으로 저장한 리포트에는 원래 서버 번호가 없고 가린 표시만 있다.
export const serverText = account => account.serverLabel || maskServer(account.server);
export const formatPowerM = power => `${(Number(power || 0) / 1e6).toFixed(1)}M`;

// Season groups from servers/servers-object.json; only these two matter to buyers.
const SEASON_LABELS = { "Champion Season": "챔피언 서버", S5: "시즌 5" };
export function serverSeasonLabel(directory, server) {
    for (const [key, season] of Object.entries(directory?.seasons || {})) {
        if ((season.servers || []).map(Number).includes(Number(server))) return SEASON_LABELS[key] || key;
    }
    return "";
}

const textOf = label => (label?.texts || []).join(" ").trim();
const toNumber = value => Number(String(value ?? "").replace(/[^\d.-]/g, "")) || 0;

// Game panels expose stats as a flat list of label nodes: a name node followed by its value node.
function pairs(labels = [], nameKey, valueKey) {
    const result = [];
    let pending = null;
    for (const label of labels) {
        const name = label.name?.trim();
        if (name === nameKey) pending = textOf(label);
        else if (name === valueKey && pending) {
            result.push({ name: pending, value: textOf(label) });
            pending = null;
        }
    }
    return result;
}

function headerValues(raw) {
    const values = {};
    for (const label of raw.diagnostics?.profileHeaderLabels || []) {
        const node = label.path?.split("/").slice(-2).join("/");
        values[node] = label.text;
    }
    return values;
}

function normalizeAccount(raw) {
    const header = headerValues(raw);
    const account = raw.account || {};
    return {
        nickname: account.nickname || header["NameLayout/LabName"] || "",
        uid: account.uid || header["idNode/value"] || "",
        server: account.server || toNumber(header["serverNode/value"]),
        level: account.level || toNumber(header["levelNode/value"]),
        vip: account.vip || toNumber(header["Layout/vipLevel"]),
        power: account.power || toNumber(header["powerNode/value"]),
        guild: header["alianNode/value"] || "",
        unitPower: header["armyPowerNode/value"] || "",
        likes: toNumber(header["heartBtn/count(引用AutoFitSizeLabel)"]),
        birthday: header["desnode/day"] || "",
    };
}

// 효과 분류마다 들어 있는 "효과 없음"은 외관이 아니라 끄기 선택지라 목록과 개수에서 뺀다.
const EMPTY_EFFECT = "효과 없음";
function withoutEmptyEffect(category) {
    const items = category.items || [];
    const empty = items.filter(item => item.name === EMPTY_EFFECT);
    if (!empty.length) return category;
    return { ...category, count: Math.max(0, (category.count ?? items.length) - empty.length), ownedCount: Math.max(0, (category.ownedCount ?? 0) - empty.filter(item => item.owned).length), items: items.filter(item => item.name !== EMPTY_EFFECT) };
}

// 예전에 저장해 둔 리포트도 같은 기준으로 맞춘다.
export const cleanSavedReport = report => report?.skins ? { ...report, skins: report.skins.map(withoutEmptyEffect) } : report;

function normalizeSkins(raw) {
    return Object.values(raw.profile?.categories || {}).map(category => withoutEmptyEffect({
        key: category.key,
        label: category.label,
        count: category.count,
        ownedCount: category.ownedCount,
        items: (category.items || []).map(item => ({ id: item.id, name: item.name, owned: Boolean(item.owned), current: (item.texts || []).includes("현재 사용") })),
    }));
}

function normalizeHeroes(raw) {
    const details = new Map((raw.heroes?.items || []).map(item => [item.heroIdCandidate, item]));
    // A hero card shows "승격 가능" with a count instead of its level when the normal level node is hidden.
    // The game lists those first, then sorts by rarity, level and stars.
    return (raw.heroes?.listItems || [])
        .map(hero => ({
            id: hero.heroIdCandidate,
            name: hero.name,
            level: hero.level,
            star: hero.star,
            promotable: hero.normalNode?.active === false && hero.awakenLevel != null,
            promotion: hero.awakenLevel,
            quality: hero.rarityBasis,
            power: details.get(hero.heroIdCandidate)?.detail?.power ?? null,
        }))
        .sort((a, b) => Number(b.promotable) - Number(a.promotable) || b.quality - a.quality || b.level - a.level || b.star - a.star);
}

// 타이탄 기어: 화면을 넘기며 모은 titanScan이 전체 목록이고, 상세를 연 영웅만 heroes.items에도 들어 있다.
const TITAN_GRADES = { 1: "green", 2: "blue", 3: "purple", 4: "gold" };
const titanOptions = options => (options?.items || []).map(item => ({ name: item.name, value: (item.values || []).map(value => value.text).join(" ") }));

// 수집기는 마석의 강화 단계를 숫자로 주지 않는다. 20레벨 장비 점수는 1단계 20000에서 시작해 1단계마다 7000씩 오르고,
// 랜덤 능력치 점수는 해당 병종에만 더해지므로 세 병종 중 가장 낮은 점수가 기본값이다.
const TITAN_STAR_SCORE = { first: 20000, step: 7000 };
// 점수로 알 수 없을 때는 수치와 단계의 관계가 확인된 효과만 수치로 구한다.
const TITAN_STAR_RATES = { "전장 통찰": ["10%", "15%", "20%", "25%"], "스텔스 홀로그램": ["10%", "15%", "20%", "25%"], "헤비 스매시": ["15%", "22%", "30%"], "해비 스매시": ["15%", "22%", "30%"], 진동: ["15%", "22%", "30%"], 자석화: ["15%", "22%", "30%"] };

function titanStar({ level, score, specialEffect }) {
    const above = Math.min(...["land", "navy", "air"].map(type => score?.[type] ?? NaN)) - TITAN_STAR_SCORE.first;
    if (level === 20 && above >= 0 && above % TITAN_STAR_SCORE.step === 0) return above / TITAN_STAR_SCORE.step + 1;
    const rate = (specialEffect.texts || []).find(text => /^\d+(\.\d+)?%$/.test(text));
    return (TITAN_STAR_RATES[specialEffect.name] || []).indexOf(rate) + 1 || null;
}

// 별 하나는 테두리가 켜지고 나서 색칠되므로 2단계씩 걸린다. 1단계는 켜진 별이 없고, 별 1칸은 3단계, 3칸은 7단계가 최고다.
// 별 칸 수는 조사기가 남긴 별 노드 개수로 안다. 칸 수가 없는 예전 리포트에서 두 가지가 다 있는 마석은 4단계부터만 3칸으로 확정되므로, 그 아래는 켜진 별만 보여 준다.
const SINGLE_STAR_EFFECTS = new Set(["자기장", "자석화", "인화", "점화", "쇠약", "진동", "취약", "헤비 스매시", "해비 스매시"]);
const MIXED_STAR_EFFECTS = new Set(["스텔스 홀로그램", "전장 통찰"]);

export function titanEffectGrade({ name, star, starSlots }) {
    if (!star) return null;
    const slots = SINGLE_STAR_EFFECTS.has(name) ? 1 : starSlots || (MIXED_STAR_EFFECTS.has(name) && star <= 3 ? null : 3);
    const stars = Array.from({ length: slots || Math.floor(star / 2) }, (_, index) => star >= index * 2 + 3 ? "full" : star === index * 2 + 2 ? "edge" : "");
    const full = stars.filter(state => state === "full").length;
    return { stars, text: [full && `별 ${full}개`, stars.includes("edge") && "테두리 별 1개"].filter(Boolean).join(" + ") };
}

function normalizeTitanSlot(slot) {
    if (!slot.equipped) return { slot: slot.slot, equipped: false };
    const equipId = (slot.componentData || []).map(item => item.fields?.["_equipData.equipId"]).find(Boolean);
    const effect = slot.specialEffect;
    // 효과 설명 조각은 화면 뒤쪽부터 담겨 있어 뒤집어야 문장이 된다.
    return { slot: slot.slot, equipped: true, name: slot.name, level: slot.level, grade: TITAN_GRADES[equipId % 100] || "gold", base: titanOptions(slot.baseOptions), random: titanOptions(slot.randomOptions), effect: effect?.name ? { name: effect.name, star: titanStar(slot), starSlots: (slot.componentData || []).filter(item => item.component === "HeroEquipSpeEffectStar").length || null, text: [...(effect.texts || [])].reverse().join(" ") } : null };
}

function normalizeTitans(raw) {
    const scan = raw.heroes?.titanScan;
    const byHero = new Map([...(raw.heroes?.items || []).map(item => item.titan), ...(scan?.items || [])].filter(titan => titan?.equippedCount > 0).map(titan => [titan.heroId, titan]));
    const order = new Map(normalizeHeroes(raw).map((hero, index) => [hero.id, index]));
    return {
        complete: Boolean(scan?.complete),
        heroes: [...byHero.values()].map(titan => ({ id: titan.heroId, name: titan.name, equippedCount: titan.equippedCount, slots: (titan.slots || []).map(normalizeTitanSlot) })).sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity)),
    };
}

const SKIP_REASONS = { UNITS_NOT_FULL: "병력 부족", EMPTY_HEROES: "영웅 없음", HUNTING_HERO_INCLUDED: "사냥용 영웅 포함", COMBAT_HERO_NOT_VERIFIED: "전투용 영웅 아님" };

function skipReason({ reasons = [], duplicateOf }) {
    if (duplicateOf) return `${duplicateOf}번과 같은 편성`;
    return SKIP_REASONS[["EMPTY_HEROES", "UNITS_NOT_FULL", "HUNTING_HERO_INCLUDED", "COMBAT_HERO_NOT_VERIFIED"].find(reason => reasons.includes(reason))] || "조사 제외";
}

// 부대 번호별 실제 출정 조사. 전투 리포트까지 받은 출정만 전투력을 믿을 수 있다.
function normalizeTroops(raw) {
    const troops = raw.troopSpecs;
    if (!Array.isArray(troops?.items)) return null;
    const heroNames = new Map([...(raw.heroes?.titanScan?.items || []).map(hero => [hero.heroId, hero.name]), ...(raw.heroes?.listItems || []).map(hero => [hero.heroIdCandidate, hero.name])]);
    const formationNames = new Map((raw.formation?.formations || []).map(formation => [formation.id, formation.name]));
    const presets = new Map((troops.survey?.presets || []).map(preset => [preset.number, preset]));
    const surveyed = troops.items.filter(item => item.ok && item.report?.actualPower);
    return {
        marches: surveyed.map(({ number, armyType, armyName, params, report }) => ({
            number, armyType, armyName,
            formation: formationNames.get(params.formationV2) || "",
            power: Math.round(report.actualPower / 1e5) * 1e5,
            soldiers: report.primaryTroops ?? 0,
            reinforcements: report.reinforcementTroops ?? 0,
            heroes: (params.heroList || []).map(id => ({ id, name: heroNames.get(id) || "" })),
            units: (presets.get(number)?.units || params.armyListNew || []).filter(unit => !unit.extra).map(unit => ({ pos: unit.pos, id: unit.armyId, count: unit.armyNum, mechaId: unit.configCandidates?.find(item => item.mechaId)?.mechaId || null })).sort((a, b) => a.pos - b.pos),
            stats: (report.stats || []).map(stat => ({ name: stat.name, value: stat.value })),
        })).sort((a, b) => a.number - b.number),
        skipped: (troops.skipped || []).map(item => ({ number: item.number, reason: skipReason(item) })),
    };
}

const BEAST_SPECIES = { 1: "사슴", 2: "가오리", 3: "독수리", 4: "곰", 5: "스라소니", 6: "캥거루", 7: "말", 8: "사자", 9: "해오라기" };
const BEAST_ELEMENTS = { 1: "불", 2: "물", 3: "바람", 4: "땅" };

function normalizeBeast(beast) {
    if (!beast) return null;
    const config = beast.fields?._cfg || {}, species = BEAST_SPECIES[config.type] || "";
    return {
        name: beast.name || species || "이름 미확인", species, element: BEAST_ELEMENTS[config.faction] || "",
        quality: beast.quality, level: beast.level, star: beast.star, potential: beast.potential,
        options: (beast.options || []).filter(option => option.name && (option.displayValue || option.value != null)).map(option => ({ main: option.kind === "main", name: option.name, value: option.value, percent: option.unit === "percent", text: option.displayValue || `+${option.value}${option.unit === "percent" ? "%" : ""}` })),
    };
}

// 조사기는 영역 능력치를 백만 배 한 퍼센트 값으로 담는다(99000000 → 99%).
const boostPercent = attributes => Array.isArray(attributes) && attributes.length ? attributes.reduce((sum, item) => sum + (Number(item.rawValue) || 0), 0) / 1e6 : null;

function normalizeBoost(slot) {
    const upgrade = boostPercent(slot.upgradeAttributes), potential = boostPercent(slot.beastAttributes);
    return upgrade == null && potential == null ? null : { upgrade: upgrade || 0, potential: potential || 0 };
}

// 동물은 천 마리가 넘기도 해서 장착 중이거나 에픽이거나 3성 이상인 것만 자세히 담고, 전체는 등급별 마리 수로 남긴다.
function normalizeBeasts(raw) {
    const items = raw.beasts?.inventory?.items;
    if (!Array.isArray(items) || !Array.isArray(raw.beasts.fields)) return null;
    const qualities = [...new Set(items.map(item => item.quality))].filter(Boolean).sort((a, b) => b - a);
    const slotNumbers = new Map(raw.beasts.fields.flatMap(field => (field.slots || []).map((slot, index) => [slot.id, { field: field.id, slot: index + 1 }])));
    return {
        count: raw.beasts.inventory.count ?? items.length,
        qualities: qualities.map(quality => ({ quality, count: items.filter(item => item.quality === quality).length })),
        fields: raw.beasts.fields.map(field => ({ id: field.id, open: field.unlockStatus === "OPEN", level: field.levelTotal || 0, slots: (field.slots || []).map(slot => ({ level: slot.level || 0, active: slot.activationStatus === "ACTIVE", boost: normalizeBoost(slot), beast: normalizeBeast(slot.beast) })) })),
        items: items.filter(item => item.quality >= 5 || item.star >= 3 || item.placements?.length)
            .map(item => ({ ...normalizeBeast(item), place: slotNumbers.get(item.placements?.[0]?.slotId) || null }))
            .sort((a, b) => b.quality - a.quality || b.star - a.star || b.level - a.level || b.potential - a.potential),
    };
}

// 슬롯마다 강화하는 대상.
const FIELD_BOOSTS = {
    1: ["전문강화 5단계 효과", "전문강화 10단계 효과", "해군 전문강화 15단계 효과", "공군 전문강화 15단계 효과", "육군 전문강화 15단계 효과"],
    2: ["방어 군진 효과", "샤크 군진 단계 효과", "스콜피온 군진 단계 효과", "이글 군진 단계 효과", "샤크 군진 슬롯 효과", "스콜피온 군진 슬롯 효과", "이글 군진 슬롯 효과"],
    3: ["육군 장비(무기) 효과", "공군 장비(무기) 효과", "해군 장비(무기) 효과", "육군 장비 개조 32단 효과", "해군 장비 개조 32단 효과", "공군 장비 개조 32단 효과"],
    4: ["육군 장비(엔진) 효과", "해군 장비(엔진) 효과", "공군 장비(엔진) 효과", "레이서 헤드셋 기본 능력치", "파워 부츠 기본 능력치", "택티컬 아머 기본 능력치", "레이서 헤드셋 랜덤 능력치", "파워 부츠 랜덤 능력치", "택티컬 아머 랜덤 능력치"],
    5: ["공군 장비(변속기) 효과", "해군 장비(변속기) 효과", "육군 장비(변속기) 효과", "시야 확장기 기본 능력치", "위치 추적기 기본 능력치", "돌격 권총 기본 능력치", "시야 확장기 랜덤 능력치", "위치 추적기 랜덤 능력치", "돌격 권총 랜덤 능력치"],
};
const formatBoost = value => `+${Number(value.toFixed(3)).toLocaleString("ko-KR", { maximumFractionDigits: 3 })}%`;

export function describeBoost(fieldId, index, boost) {
    if (!boost) return null;
    return { name: FIELD_BOOSTS[fieldId]?.[index] || "영역 능력치", total: formatBoost(boost.upgrade + boost.potential), upgrade: formatBoost(boost.upgrade), potential: formatBoost(boost.potential) };
}

// 슬롯이 켜지는 조건 [최소 성급, 에픽 마리 수]. 모든 슬롯에 동물이 있어야 하는 것은 공통이다.
const FIELD_CONDITIONS = {
    1: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
    2: [[0, 0], [0, 2], [0, 3], [0, 4], [2, 5], [2, 6], [2, 7]],
    3: [[0, 0], [0, 1], [0, 2], [2, 5], [2, 5], [2, 5]],
    4: [[0, 0], [0, 1], [0, 2], [2, 4], [2, 5], [2, 6], [3, 7], [3, 8], [3, 9]],
    5: [[0, 0], [0, 1], [0, 2], [2, 4], [2, 5], [2, 6], [3, 7], [3, 8], [3, 9]],
};

export function describeInactive(field, index) {
    const empty = field.slots.filter(slot => !slot.beast).length, condition = FIELD_CONDITIONS[field.id]?.[index];
    if (empty) return `모든 슬롯에 동물 필요 (빈 슬롯 ${empty}개)`;
    if (!condition?.[1]) return "";
    const [star, count] = condition;
    return `${star ? `${star}성 이상 ` : ""}에픽 ${count}마리 필요 (현재 ${field.slots.filter(({ beast }) => beast.quality >= 5 && beast.star >= star).length}마리)`;
}

// 장착한 동물의 능력치를 이름별로 더한다. 영역 슬롯 강화 효과는 들어 있지 않다.
export function sumBeastOptions(beasts) {
    const totals = new Map();
    for (const option of beasts.fields.flatMap(field => field.slots).flatMap(slot => slot.beast?.options || [])) {
        const total = totals.get(option.name) || { name: option.name, percent: option.percent, value: 0 };
        total.value += Number(option.value) || 0;
        totals.set(option.name, total);
    }
    return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")).map(total => ({ name: total.name, value: `+${Number(total.value.toFixed(2)).toLocaleString("ko-KR")}${total.percent ? "%" : ""}` }));
}

function normalizeInventory(raw) {
    const inventory = raw.inventory || {};
    const byId = new Map((inventory.items || []).map(item => [item.itemId, item]));
    const pick = ids => ids.map(id => byId.get(id)).filter(Boolean).map(item => ({ id: item.itemId, name: item.name, count: item.count, quality: item.quality }));
    return (inventory.tabs || []).map(tab => ({
        tab: tab.tab,
        label: tab.label,
        items: pick(tab.itemIds || []),
        subtabs: (tab.subtabs || []).map(sub => ({ label: sub.label, items: pick(sub.itemIds || []) })),
    }));
}

const SLOT_NAMES = ["무기", "장갑", "엔진", "변속", "칩"];

function normalizeArmies(raw) {
    return (raw.arsenal?.armies || []).map(army => {
        const mastery = army.mastery || [];
        const levelText = textOf(mastery.find(label => label.name === "currLevel"));
        const effects = army.masteryEffects || [];
        const overviewIndex = effects.findIndex(label => label.name === "label" && textOf(label) === "개요");
        const equipment = army.equipment || [];
        const slots = [];
        equipment.forEach((label, index) => {
            const record = label.records?.[0];
            if (label.name !== "Item") return;
            const name = textOf(equipment[index + 1]);
            const levelNode = equipment[index + 2]?.name === "suitLevel" ? equipment[index + 2] : null;
            slots.push({ slot: name, equipped: Boolean(record?.data?._eid), level: levelNode ? toNumber(textOf(levelNode)) : record?.data?._suitLevel ?? 0 });
        });
        return {
            id: army.id,
            name: army.name,
            masteryLevel: toNumber(levelText),
            masteryMax: 20,
            materials: textOf(mastery.find(label => label.name === "LabCount")),
            effects: pairs(overviewIndex > 0 ? effects.slice(0, overviewIndex) : effects, "name", "value"),
            slots: SLOT_NAMES.map(name => slots.find(slot => slot.slot === name) || { slot: name, equipped: false, level: 0 }),
            bonus: pairs(equipment, "buffitemlb", "num"),
        };
    });
}

function parsePromotion(labels = []) {
    const stats = [];
    const skills = [];
    let target = null;
    let skillLevel = null;
    let pieces = [];
    for (const label of labels) {
        const name = label.name?.trim();
        const text = textOf(label);
        if (name === "name" && !text.startsWith("군진")) {
            target = { name: text, before: "", after: "" };
            stats.push(target);
        } else if (name === "LabelNum") skillLevel = text;
        else if (name === "title") {
            target = { name: text, level: skillLevel, before: "" };
            skills.push(target);
        } else if (name === "beforeLab" && target) target.before = text;
        else if (name === "afterLab" && target) target.after = text;
        else if (name === "numbefore" || name === "numaffter") pieces.push(text);
    }
    return { stats, skills, fragments: pieces.join("/") };
}

function normalizeFormations(raw) {
    return (raw.formation?.formations || []).map(formation => {
        const [promotionTab, researchTab] = [1, 2].map(tab => formation.tabs?.find(item => item.tab === tab)?.labels || []);
        const promotion = parsePromotion(promotionTab);
        const research = new Map();
        researchTab.forEach((label, index) => {
            if (label.name !== "pos") return;
            const slot = toNumber(textOf(label));
            const level = Number(textOf(researchTab[index + 1]).match(/(\d+)\s*$/)?.[1] ?? 0);
            if (!research.has(slot) || level > research.get(slot)) research.set(slot, level);
        });
        const pieces = researchTab.filter(label => label.name === "numbefore" || label.name === "numaffter").map(textOf);
        return {
            id: formation.id,
            name: formation.name,
            level: formation.level,
            grade: formation.quality,
            ...promotion,
            research: [...research].sort((a, b) => a[0] - b[0]).map(([slot, level]) => ({ slot, level })),
            researchMaterials: pieces.join("/"),
        };
    });
}

function normalizeTactics(raw) {
    const science = raw.formation?.science || {};
    const talents = raw.formation?.talents || {};
    return {
        science: (science.items || []).map(item => ({ group: item.group, name: item.name, level: item.level, maxLevel: item.config?.level_show ?? null })),
        scienceTotal: science.totalLevel ?? null,
        scienceMax: science.expectedMaxTotal ?? null,
        talents: (talents.items || []).map(item => ({ id: item.coordinateId, level: item.level, maxLevel: item.maxLevel })),
        talentSpent: talents.estimatedSpent ?? null,
        talentTotal: talents.estimatedTotal ?? null,
    };
}

function normalizeDecorations(raw) {
    const catalog = raw.decorationCatalog || {};
    const byGroup = new Map();
    for (const item of catalog.decorations || []) {
        const entry = { id: item.buildingId, name: item.name, owned: Boolean(item.owned), level: item.currentLevel, maxLevel: item.maxLevel, quality: item.quality, star: item.star, effects: (item.effects || []).map(effect => ({ name: effect.description, value: effect.displayValue })) };
        byGroup.set(item.groupId, [...(byGroup.get(item.groupId) || []), entry]);
    }
    const collect = groupIds => groupIds.flatMap(id => byGroup.get(id) || []);
    return {
        categories: (catalog.categories || []).map(category => ({
            id: category.id,
            name: category.name,
            groups: category.subgroups?.length
                ? category.subgroups.map(sub => ({ name: sub.name, items: collect(sub.groupIds || []) }))
                : [{ name: category.name, items: collect(category.groupIds || []) }],
        })),
        sets: (catalog.sets || []).map(set => ({ id: set.setId, name: set.name, level: set.level, owned: set.ownedGroupCount, required: set.requiredGroupCount })),
        count: catalog.count ?? 0,
        ownedCount: catalog.ownedCount ?? 0,
    };
}

export function normalizeReport(raw) {
    if (!raw || typeof raw !== "object" || !raw.account || !raw.inventory) throw new Error("수집기 JSON 형식이 아닙니다.");
    return {
        schemaVersion: raw.schemaVersion,
        collectedAt: raw.collectedAt,
        account: normalizeAccount(raw),
        skins: normalizeSkins(raw),
        heroes: normalizeHeroes(raw),
        titans: normalizeTitans(raw),
        troops: normalizeTroops(raw),
        beasts: normalizeBeasts(raw),
        inventory: normalizeInventory(raw),
        armies: normalizeArmies(raw),
        formations: normalizeFormations(raw),
        tactics: normalizeTactics(raw),
        decorations: normalizeDecorations(raw),
    };
}

// 링크로 공개할 리포트. 화면에서 가리는 값은 저장 단계에서 지워야 받은 데이터에서도 찾을 수 없다.
export function toPublicReport(report, season = "") {
    const { nickname, server, level, vip, power, unitPower, likes } = report.account;
    return { ...report, account: { nickname: maskNickname(nickname), serverLabel: maskServer(server), season, level, vip, power: Math.round((Number(power) || 0) / 1e5) * 1e5, unitPower, likes } };
}

// 가방에 여러 묶음으로 흩어진 다이아를 합산하고, 전속 스킬 조각은 아무 영웅에나 쓰는 만능 조각만 센다.
export function summarizeBag(tabs) {
    const items = [...new Map(tabs.flatMap(tab => [...tab.items, ...tab.subtabs.flatMap(sub => sub.items)]).map(item => [item.id, item])).values()];
    const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);
    const diamonds = items.map(item => ({ value: Number(item.name.match(/^(\d+) 다이아$/)?.[1]), count: item.count })).filter(item => item.value).sort((a, b) => b.value - a.value);
    // 복주머니는 열어야 다이아 수가 정해지므로 합계에 넣지 않고 개수만 보여 준다.
    const luckyBags = items.filter(item => item.name.includes("복주머니")).map(item => ({ id: item.id, name: item.name, count: item.count }));
    const universalShards = sum(items.filter(item => item.name === "전속 스킬 만능 조각"), item => item.count);
    return { diamonds, diamondTotal: sum(diamonds, item => item.value * item.count), luckyBags, universalShards };
}

// Game style short counts: 791, 4.08K, 20.6K, 1.35M.
export function formatCount(value) {
    const number = Number(value) || 0;
    if (number < 1000) return String(number);
    const units = [["B", 1e9], ["M", 1e6], ["K", 1e3]];
    const [suffix, size] = units.find(([, unit]) => number >= unit);
    const scaled = number / size;
    const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
    return `${Number(scaled.toFixed(digits))}${suffix}`;
}
