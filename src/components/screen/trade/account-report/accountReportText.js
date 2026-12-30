// Plain text version of the report, for pasting into a sale post or a chat.
import { describeBoost, describeInactive, featuredItems, formatCount, formatPowerM, serverText, sumBeastOptions, titanEffectGrade } from "./accountReportModel";

const HERO_GRADES = [[5, "금색"], [4, "보라"], [3, "파랑"]];

const ownedNames = category => (category?.items || []).filter(item => item.owned).map(item => item.name);

// Nothing that identifies the account goes in: no UID, guild or nickname, and the server is masked.
export function buildAccountText(report, { season = "" } = {}) {
    const { account, skins, heroes, titans, troops, beasts, armies, formations, tactics, decorations } = report;
    const lines = [];
    const section = title => lines.push("", `■ ${title}`);

    lines.push(`[Top War 계정 정보]${report.collectedAt ? ` 수집일 ${report.collectedAt.slice(0, 10)}` : ""}`);
    lines.push(`서버 ${serverText(account)}${season ? `(${season})` : ""} · 레벨 ${account.level} · VIP ${account.vip}`);
    lines.push(`전투력 ${formatPowerM(account.power)}${account.unitPower ? ` · 유닛 전투력 ${account.unitPower}` : ""}`);

    const featured = featuredItems(skins);
    if (featured.length) {
        section("주요 외관");
        for (const group of featured) lines.push(`${group.title.replace("주요 ", "")}: ${group.items.map(item => `${item.name}(${item.owned ? "보유" : "미보유"})`).join(", ")}`);
    }

    const baseSkins = skins.find(item => item.key === "baseSkins");
    const current = skins.flatMap(item => item.items).find(item => item.current);
    section(`기지 외관 ${baseSkins?.ownedCount ?? 0}/${baseSkins?.count ?? 0}`);
    if (current) lines.push(`사용 중: ${current.name}`);
    if (baseSkins) lines.push(`보유: ${ownedNames(baseSkins).join(", ") || "-"}`);

    const formationSkins = skins.find(item => item.key === "formationSkins");
    if (formationSkins) {
        section(`대열 외관 ${formationSkins.ownedCount}/${formationSkins.count}`);
        lines.push(`보유: ${ownedNames(formationSkins).join(", ") || "-"}`);
    }
    const others = skins.filter(item => !["baseSkins", "formationSkins"].includes(item.key));
    if (others.length) {
        section("기타 외관");
        lines.push(others.map(item => `${item.label} ${item.ownedCount}/${item.count}`).join(" · "));
        for (const item of others) {
            const names = ownedNames(item).filter(name => name !== "효과 없음");
            if (names.length) lines.push(`${item.label}: ${names.join(", ")}`);
        }
    }

    section(`영웅 ${heroes.length}명`);
    lines.push(HERO_GRADES.map(([quality, label]) => [label, heroes.filter(hero => hero.quality === quality).length]).filter(([, count]) => count).map(([label, count]) => `${label} ${count}`).join(" · "));
    const promotable = heroes.filter(hero => hero.promotable);
    if (promotable.length) lines.push(`승격 가능: ${promotable.map(hero => `${hero.name}(${hero.promotion})`).join(", ")}`);
    const top = heroes.filter(hero => !hero.promotable).slice(0, 12);
    if (top.length) lines.push(`상위 영웅: ${top.map(hero => `${hero.name} Lv.${hero.level} ★${hero.star}`).join(", ")}`);

    if (troops?.marches.length) {
        section(`부대 출정 전투력 ${troops.marches.length}개`);
        for (const march of troops.marches) {
            lines.push(`${march.number}번 ${march.armyName} ${formatPowerM(march.power)}: ${march.heroes.map(hero => hero.name || "이름 미확인").join(", ")}${march.formation ? ` · 군진 ${march.formation}` : ""} · 병력 ${march.soldiers}${march.reinforcements ? `+${march.reinforcements}` : ""}`);
            if (march.stats.length) lines.push(`  ${march.stats.map(stat => `${stat.name} ${stat.value}`).join(", ")}`);
        }
    }

    if (beasts) {
        section(`초능력 영역 · 동물 ${formatCount(beasts.count)}마리`);
        for (const field of beasts.fields) {
            if (!field.open) { lines.push(`${field.id}영역: 잠김`); continue; }
            lines.push(`${field.id}영역 (레벨 합계 ${field.level}, 활성 ${field.slots.filter(slot => slot.active).length}/${field.slots.length}): ${field.slots.map(slot => `Lv.${slot.level} ${slot.beast ? `${slot.beast.name} ${slot.beast.star}성` : "빈 슬롯"}(${slot.active ? "활성" : "비활성"})`).join(", ")}`);
            const boosts = field.slots.map((slot, index) => ({ active: slot.active, boost: describeBoost(field.id, index, slot.boost) }));
            if (boosts.some(({ boost }) => boost)) lines.push(`  영역 능력치: ${boosts.map(({ active, boost }, index) => boost && `${index + 1}번 ${boost.name} ${boost.total}${active ? "" : `(비활성${describeInactive(field, index) && `, ${describeInactive(field, index)}`})`}`).filter(Boolean).join(", ")}`);
        }
        const totals = sumBeastOptions(beasts);
        if (totals.length) lines.push(`장착 동물 능력치 합계: ${totals.map(total => `${total.name} ${total.value}`).join(", ")}`);
    }

    if (titans?.heroes.length) {
        section(`타이탄 장착 ${titans.heroes.length}명`);
        for (const hero of titans.heroes) lines.push(`${hero.name} ${hero.equippedCount}/6: ${hero.slots.filter(gear => gear.equipped).map(gear => `${gear.name} Lv.${gear.level}${gear.effect ? `(${gear.effect.name}${titanEffectGrade(gear.effect)?.text ? ` ${titanEffectGrade(gear.effect).text}` : ""})` : ""}`).join(", ")}`);
    }

    if (armies.length) {
        section("장비 · 전문 강화");
        for (const army of armies) lines.push(`${army.name}: 전문 강화 ${army.masteryLevel}/${army.masteryMax} · 장비 ${army.slots.map(slot => `${slot.slot} ${slot.equipped ? `+${slot.level}` : "없음"}`).join(", ")}`);
    }

    section("군진");
    for (const formation of formations) lines.push(`${formation.name}: ${formation.grade}급 Lv.${formation.level} · 특화 연구 ${formation.research.map(item => item.level).join("/")}`);
    lines.push(`군진 기술 Lv.${tactics.scienceTotal ?? 0}${tactics.talentSpent != null ? ` · 군진 특성 ${tactics.talentSpent}/${tactics.talentTotal}` : ""}`);

    section(`장식 도감 ${decorations.ownedCount}/${decorations.count}`);
    lines.push(decorations.categories.map(category => `${category.name} ${category.groups.flatMap(group => group.items).filter(item => item.owned).length}`).join(" · "));
    const completedSets = decorations.sets.filter(set => set.required && set.owned >= set.required);
    if (decorations.sets.length) lines.push(`세트 완성 ${completedSets.length}/${decorations.sets.length}${completedSets.length ? `: ${completedSets.map(set => set.name).join(", ")}` : ""}`);

    return lines.join("\n");
}
