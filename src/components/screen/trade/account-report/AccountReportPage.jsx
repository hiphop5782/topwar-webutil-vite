import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import SEO from "@src/components/template/SEO";
import { cleanSavedReport, describeBoost, describeInactive, featuredItems, formatCount, formatPowerM, isBuffBase, isFeatured, maskNickname, serverSeasonLabel, serverText, sumBeastOptions, summarizeBag, titanEffectGrade } from "./accountReportModel";
import { LISTING_STATUS, loadListing } from "@src/services/accountListingRepository";
import { REPORT_FILE_ACCEPT, readCharacterReport } from "@src/services/characterFileReader";
import { loadServerDirectory } from "@src/services/topwarDataRepository";
import { appearanceImage, loadAppearanceImages } from "./appearanceAssets";
import { buildAccountText } from "./accountReportText";
import { MECHA_NAMES } from "../mechaNames";
import "./AccountReport.css";

const STORAGE_KEY = "account-report:v1";
const PUBLIC_URL = import.meta.env.VITE_PUBLIC_URL;
const imageMap = modules => Object.fromEntries(Object.entries(modules).map(([path, url]) => [path.split("/").pop().replace(/\.\w+$/, ""), url]));
const HERO_IMAGES = imageMap(import.meta.glob("/src/assets/images/heros/*.webp", { eager: true, import: "default" }));
const UNIT_IMAGES = imageMap(import.meta.glob("/src/assets/images/units/*.webp", { eager: true, import: "default" }));
const MECHA_IMAGES = imageMap(import.meta.glob("/src/assets/images/ht/*.webp", { eager: true, import: "default" }));
const SLOT_ICONS = { 무기: "weapon-orange", 장갑: "armor-orange", 엔진: "engine-orange", 변속: "transmission-orange", 칩: "chip-orange" };
const SCREENS = [["profile", "개인정보", "👤"], ["heroes", "영웅 목록", "🎖️"], ["troops", "부대", "⚔️"], ["titan", "타이탄", "🤖"], ["beasts", "초능력", "🦌"], ["bag", "가방", "🎒"], ["equipment", "장비 설정", "🛠️"], ["arsenal", "무기고", "⚙️"], ["formation", "군진", "🔷"], ["decor", "장식 도감", "🏛️"], ["text", "텍스트", "📝"]];
const ARMY_ICONS = { 101: "🛡️", 201: "⚓", 301: "✈️" };

function loadSaved() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved ? cleanSavedReport(JSON.parse(saved)) : null;
    } catch {
        return null;
    }
}

export default function AccountReportPage() {
    const [params] = useSearchParams();
    const listingId = params.get("id");
    return <>
        <SEO title="계정 리포트" noindex />
        <div className="ar-page">{listingId ? <SharedReport key={listingId} id={listingId} /> : <LocalReport />}</div>
    </>;
}

// 관리자가 올린 계정을 링크로 여는 화면. 내 브라우저에 저장된 리포트는 건드리지 않는다.
function SharedReport({ id }) {
    const [listing, setListing] = useState(undefined);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let alive = true;
        loadListing(id).then(value => { if (alive) setListing(value); }).catch(() => { if (alive) setFailed(true); });
        return () => { alive = false; };
    }, [id]);
    if (failed) return <p className="ar-empty" role="alert">계정 정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>;
    if (listing === undefined) return <p className="ar-empty" role="status">불러오는 중…</p>;
    if (!listing) return <p className="ar-empty">없는 링크이거나 삭제된 계정입니다.</p>;
    return <ReportView report={listing.report} title={listing.title} notice={<section className="ar-listing"><span className={`ar-listing-status ${listing.status}`}>{LISTING_STATUS[listing.status]}</span>{listing.description && <p>{listing.description}</p>}</section>} />;
}

function LocalReport() {
    const [report, setReport] = useState(loadSaved);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const openFile = async file => {
        if (!file) return;
        setLoading(true);
        setError("");
        try {
            const next = await readCharacterReport(file);
            setReport(next);
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* storage full or blocked */ }
        } catch (cause) {
            setError(cause.message);
        } finally {
            setLoading(false);
        }
    };

    if (!report) return <Uploader onFile={openFile} error={error} loading={loading} />;
    return <ReportView key={report.collectedAt} report={report} title="계정 리포트" notice={error && <p className="ar-file-error" role="alert">{error} 기존 정보는 그대로입니다.</p>} action={<label className="ar-open-file" title="새 파일을 읽으면 지금 정보를 바꿉니다.">{loading ? "읽는 중…" : "다른 파일 열기"}<input type="file" accept={REPORT_FILE_ACCEPT} onChange={event => { openFile(event.target.files?.[0]); event.target.value = ""; }} hidden /></label>} />;
}

function ReportView({ report, title, notice, action }) {
    const [screen, setScreen] = useState("profile");
    return <div className="ar-app">
        <header className="ar-titlebar"><h1>{title}</h1><div className="ar-titlebar-side"><span className="ar-collected">{report.collectedAt?.slice(0, 10)}</span>{action}</div></header>
        {notice}
        <nav className="ar-screen-nav" aria-label="리포트 화면">{SCREENS.map(([key, label, icon]) => <button type="button" key={key} className={screen === key ? "active" : ""} aria-current={screen === key ? "page" : undefined} onClick={() => setScreen(key)}><span aria-hidden="true">{icon}</span>{label}</button>)}</nav>
        <main className="ar-body">
            {screen === "profile" && <ProfileScreen report={report} />}
            {screen === "heroes" && <HeroScreen heroes={report.heroes} />}
            {screen === "troops" && <TroopScreen troops={report.troops} />}
            {screen === "titan" && <TitanScreen titans={report.titans} />}
            {screen === "beasts" && <BeastScreen beasts={report.beasts} />}
            {screen === "bag" && <BagScreen tabs={report.inventory} />}
            {screen === "equipment" && <EquipmentScreen armies={report.armies} />}
            {screen === "arsenal" && <ArsenalScreen armies={report.armies} />}
            {screen === "formation" && <FormationScreen formations={report.formations} tactics={report.tactics} />}
            {screen === "decor" && <DecorScreen decorations={report.decorations} />}
            {screen === "text" && <TextScreen report={report} />}
        </main>
    </div>;
}

function Uploader({ onFile, error, loading }) {
    const [dragging, setDragging] = useState(false);
    const drop = event => {
        event.preventDefault();
        setDragging(false);
        onFile(event.dataTransfer.files?.[0]);
    };
    return <label className={`ar-uploader ${dragging ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
        <input type="file" accept={REPORT_FILE_ACCEPT} onChange={event => onFile(event.target.files?.[0])} hidden />
        <strong>{loading ? "읽는 중…" : "조사기 파일(.twchar, .json)을 끌어다 놓거나 눌러서 선택"}</strong>
        <span>.twchar 파일은 서버에서 암호를 풀어 바로 돌려주며 보관하지 않습니다. JSON 파일은 이 브라우저 안에서만 읽습니다.</span>
        {error && <em>{error}</em>}
    </label>;
}

function Tabs({ items, active, onChange, className = "" }) {
    return <div className={`ar-tabs ${className}`} role="tablist">{items.map(([key, label]) => <button type="button" role="tab" key={key} aria-selected={active === key} className={active === key ? "active" : ""} onClick={() => onChange(key)}>{label}</button>)}</div>;
}

function SearchBox({ value, onChange, placeholder }) {
    return <div className="ar-search"><span aria-hidden="true">🔍</span><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} />{value && <button type="button" onClick={() => onChange("")} aria-label="검색어 지우기">✕</button>}</div>;
}

function useServerSeason({ server, season = "" }) {
    const [label, setLabel] = useState(season);
    useEffect(() => {
        if (!server) return;
        let alive = true;
        loadServerDirectory().then(directory => { if (alive) setLabel(serverSeasonLabel(directory, server)); }).catch(() => {});
        return () => { alive = false; };
    }, [server]);
    return label;
}

function useAppearanceImages() {
    const [images, setImages] = useState(null);
    useEffect(() => {
        let alive = true;
        loadAppearanceImages().then(value => alive && setImages(value));
        return () => { alive = false; };
    }, []);
    return images;
}

function ProfileScreen({ report }) {
    const { account, skins } = report;
    const season = useServerSeason(account);
    const images = useAppearanceImages();
    const skinImage = (categoryKey, item) => appearanceImage(images, categoryKey, item);
    const [tab, setTab] = useState(skins[0]?.key);
    const [showAll, setShowAll] = useState(false);
    const category = skins.find(item => item.key === tab) || skins[0];
    const current = skins.flatMap(item => item.items).find(item => item.current);
    const featured = featuredItems(skins);
    const tier = item => isFeatured(category?.key, item) ? "featured" : isBuffBase(category?.key, item) ? "buff" : "";
    const tierOrder = item => ["featured", "buff", ""].indexOf(tier(item));
    const items = (category?.items || []).filter(item => showAll || item.owned).sort((a, b) => tierOrder(a) - tierOrder(b) || Number(b.current) - Number(a.current) || Number(b.owned) - Number(a.owned));
    const nickname = maskNickname(account.nickname);
    return <div className="ar-split ar-profile">
        <div className="ar-stack">
        <section className="ar-paper">
            <div className="ar-paper-name"><span className="ar-vip">VIP {account.vip}</span><b>{nickname}</b></div>
            <div className="ar-paper-grid">
                <div className="ar-avatar"><span aria-hidden="true">👤</span><small>❤ {account.likes}</small></div>
                <dl>
                    <dt>서버:</dt><dd>{serverText(account)}{season && <span className="ar-season">{season}</span>}</dd><dt>레벨:</dt><dd>{account.level}</dd>
                    <dt>전투력:</dt><dd>{formatPowerM(account.power)}</dd><dt>유닛 전투력</dt><dd>{account.unitPower || "-"}</dd>
                </dl>
            </div>
        </section>
        {current && <section className="ar-current-skin">{skinImage("baseSkins", current) && <img src={skinImage("baseSkins", current)} alt="" />}<h2>{current.name}</h2><span>사용 중</span></section>}
        {featured.map(group => <section key={group.key} className="ar-featured"><h2>{group.title}</h2><div className="ar-featured-list">{group.items.map(item => <div key={item.name} className={`ar-featured-item ${item.owned ? "owned" : "locked"}`}>{skinImage(group.key, item) ? <img src={skinImage(group.key, item)} alt="" /> : <i className="ar-featured-blank" aria-hidden="true" />}<b>{item.name}</b><span>{item.owned ? "보유" : "미보유"}</span></div>)}</div></section>)}
        </div>
        <div>
        <Tabs items={skins.map(item => [item.key, item.label])} active={category?.key} onChange={setTab} className="ar-tabs-scroll" />
        <div className="ar-panel">
            <div className="ar-panel-head"><span>보유 {category?.ownedCount ?? 0} / {category?.count ?? 0}</span>{category?.key === "baseSkins" && <span className="ar-legend"><i className="featured" />주요 <i className="buff" />버프기지</span>}<label><input type="checkbox" checked={showAll} onChange={event => setShowAll(event.target.checked)} /> 미보유 포함</label></div>
            <div className="ar-grid ar-grid-auto ar-scroll">{items.map((item, index) => <div key={`${category.key}-${item.id}-${index}`} className={`ar-skin ${item.current ? "current" : ""} ${item.owned ? "" : "locked"} ${tier(item)}`}><div className="ar-skin-art" aria-hidden="true">{skinImage(category.key, item) ? <img src={skinImage(category.key, item)} alt="" loading="lazy" /> : [...item.name][0]}</div>{item.current && <span className="ar-skin-flag">현재 사용</span>}<b>{item.name}</b></div>)}</div>
            {items.length === 0 && <p className="ar-empty">보유한 항목이 없습니다.</p>}
        </div>
        </div>
    </div>;
}

function Stars({ count, max = 5 }) {
    return <span className="ar-stars" aria-label={`${count}성`}>{Array.from({ length: max }, (_, index) => <i key={index} className={index < count ? "on" : ""}>★</i>)}</span>;
}

const heroTone = hero => hero.promotable ? "red" : hero.quality >= 5 ? "gold" : hero.quality === 4 ? "purple" : "blue";

function HeroScreen({ heroes }) {
    const [query, setQuery] = useState("");
    const list = heroes.filter(hero => hero.name.includes(query.trim()));
    return <div className="ar-panel">
        <SearchBox value={query} onChange={setQuery} placeholder="영웅 이름을 입력하여 검색" />
        <div className="ar-grid ar-grid-hero ar-scroll">{list.map(hero => <article key={hero.id} className={`ar-hero ${heroTone(hero)}`}>
            <div className="ar-hero-art">{HERO_IMAGES[hero.id] ? <img src={HERO_IMAGES[hero.id]} alt="" loading="lazy" /> : <span>{[...hero.name][0]}</span>}
                {hero.promotable ? <div className="ar-hero-promo"><small>승격 가능</small><b>{hero.promotion}</b></div> : <b className="ar-hero-level">{hero.level}</b>}
            </div>
            <Stars count={hero.star} />
            <h3>{hero.name}</h3>
        </article>)}</div>
    </div>;
}

function TroopCard({ march }) {
    return <section className="ar-troop">
        <header><h2>{march.number}번 부대</h2><span>{ARMY_ICONS[march.armyType]} {march.armyName}</span>{march.formation && <span>군진 {march.formation}</span>}<span>병력 {march.soldiers}{march.reinforcements > 0 && ` + 지원 ${march.reinforcements}`}</span><strong><small>출정 전투력</small>{formatPowerM(march.power)}</strong></header>
        <div className="ar-troop-body">
            <ul className="ar-troop-heroes">{march.heroes.map((hero, index) => <li key={`${hero.id}-${index}`}>{HERO_IMAGES[hero.id] ? <img src={HERO_IMAGES[hero.id]} alt="" loading="lazy" /> : <i aria-hidden="true">?</i>}<b>{hero.name || "이름 미확인"}</b></li>)}</ul>
            <ul className="ar-troop-units">{march.units.map(unit => {
                const image = unit.mechaId ? MECHA_IMAGES[unit.mechaId] : UNIT_IMAGES[unit.id];
                const name = unit.mechaId ? MECHA_NAMES[unit.mechaId] || "메카" : `${march.armyName} 유닛`;
                return <li key={unit.pos} className={unit.mechaId ? "mecha" : ""} title={name}>{image ? <img src={image} alt={name} loading="lazy" /> : <span>{name}</span>}<b>{unit.count}</b></li>;
            })}</ul>
            <dl className="ar-troop-stats">{march.stats.map(stat => <div key={stat.name}><dt>{stat.name}</dt><dd>{stat.value}</dd></div>)}</dl>
        </div>
    </section>;
}

function TroopScreen({ troops }) {
    if (!troops) return <p className="ar-empty">이 리포트에는 부대 조사 정보가 없습니다. 부대 조사가 들어 있는 수집기 파일로 다시 만들어야 표시됩니다.</p>;
    return <>
        {troops.marches.length === 0 && <p className="ar-empty">출정 조사가 완료된 부대가 없습니다.</p>}
        {troops.marches.map(march => <TroopCard key={march.number} march={march} />)}
        {troops.skipped.length > 0 && <p className="ar-troop-skipped">출정 조사를 하지 않은 부대: {troops.skipped.map(item => `${item.number}번(${item.reason})`).join(", ")}</p>}
    </>;
}

const BEAST_GRADES = { 5: ["에픽", "gold"], 4: ["유니크", "purple"], 3: ["레어", "blue"], 2: ["매직", "green"] };
const FIELD_PURPOSES = { 1: "전문강화", 2: "방어도·군진 강화", 3: "무기 장비·개조 강화", 4: "무기 장비·타이탄 강화", 5: "무기 장비·타이탄 강화" };

// 게임의 초능력 영역 화면에서 각 슬롯이 놓인 자리(가로 %, 세로 %). 슬롯은 번호 순서대로 이어진다. 배치를 모르는 영역은 목록만 보여 준다.
const FIELD_LAYOUTS = {
    1: [[70, 14], [19, 24], [50, 42], [83, 63], [34, 80]],
    2: [[58, 11], [84, 25], [51, 41], [18, 28], [17, 61], [79, 64], [43, 82]],
    3: [[54, 11], [84, 25], [18, 30], [50, 45], [73, 80], [24, 72]],
    4: [[82, 22], [55, 11], [26, 17], [18, 41], [49, 36], [82, 47], [82, 82], [53, 65], [22, 80]],
    5: [[36, 13], [61, 26], [86, 26], [87, 51], [52, 47], [20, 40], [18, 70], [79, 75], [46, 86]],
};
const ELEMENT_TONES = { 불: "fire", 물: "water", 바람: "wind", 땅: "earth" };

function FieldMap({ field, selected, onSelect }) {
    const layout = FIELD_LAYOUTS[field.id];
    return <div className={`ar-field ar-field-${field.id}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={layout.map(point => point.join(",")).join(" ")} vectorEffect="non-scaling-stroke" /></svg>
        {field.slots.map(({ level, active, beast }, index) => <button type="button" key={index} className={`ar-field-slot ${BEAST_GRADES[beast?.quality]?.[1] || "gray"} ${active ? "active" : ""} ${selected === index ? "selected" : ""}`} style={{ left: `${layout[index][0]}%`, top: `${layout[index][1]}%` }} aria-pressed={selected === index} aria-label={`${index + 1}번 슬롯 레벨 ${level} ${beast ? `${beast.name} ${beast.star}성` : "빈 슬롯"} ${active ? "활성" : "비활성"}`} onClick={() => onSelect(index)}>
            <span className="ar-field-disc">{beast ? <><b>{beast.species || beast.name}</b><small>★{beast.star}</small></> : <b>빈 슬롯</b>}</span>
            {beast?.element && <i className={ELEMENT_TONES[beast.element]}>{beast.element}</i>}
            <em className={active ? "on" : ""} aria-hidden="true">{active ? "✓" : "✕"}</em>
            <span className="ar-field-plate">{index + 1}번 <b>Lv.{level}</b></span>
        </button>)}
    </div>;
}

function FieldSlots({ field }) {
    const [selected, setSelected] = useState(null);
    const cards = useRef([]);
    const select = index => {
        setSelected(index);
        cards.current[index]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const list = <div className="ar-grid ar-grid-beast">{field.slots.map((slot, index) => <div key={index} ref={element => { cards.current[index] = element; }} className={`ar-field-card ${selected === index ? "selected" : ""}`}><BeastCard beast={slot.beast} boost={describeBoost(field.id, index, slot.boost)} active={slot.active} reason={describeInactive(field, index)} head={<><b>{index + 1}번 슬롯</b><strong>Lv.{slot.level}</strong><span className={slot.active ? "on" : "off"}>{slot.active ? "활성" : "비활성"}</span></>} /></div>)}</div>;
    if (FIELD_LAYOUTS[field.id]?.length !== field.slots.length) return list;
    return <div className="ar-field-split"><FieldMap field={field} selected={selected} onSelect={select} />{list}</div>;
}

function BeastCard({ beast, head, boost, active = true, reason }) {
    const [grade, tone] = BEAST_GRADES[beast?.quality] || ["", "gray"];
    return <article className={`ar-beast ${tone}`}>
        {head && <header>{head}</header>}
        {(boost || !active) && <div className={`ar-boost ${active ? "" : "off"}`}>{boost && <><span>{boost.name}</span><b>{boost.total}</b></>}<small>{active ? `슬롯 ${boost.upgrade} · 동물 ${boost.potential}` : <>비활성이라 적용되지 않음{reason && <><br />{reason}</>}</>}</small></div>}
        {beast ? <>
            <div className="ar-beast-name"><b>{beast.name}</b><Stars count={beast.star} /><small>{[grade, [beast.element, beast.species].filter(Boolean).join(" ")].filter(Boolean).join(" · ")}</small><small>Lv.{beast.level} · 잠재력 {beast.potential?.toLocaleString("ko-KR") ?? "-"}</small></div>
            <dl>{beast.options.map((option, index) => <div key={index} className={option.main ? "main" : ""}><dt>{option.name}</dt><dd>{option.text}</dd></div>)}</dl>
        </> : <p>빈 슬롯</p>}
    </article>;
}

function FieldStatus({ field }) {
    const inactive = field.slots.flatMap((slot, index) => slot.active ? [] : [index + 1]);
    return <span className="ar-field-status">레벨 합계 {field.level} · <b className="on">✓ 활성 {field.slots.length - inactive.length}</b>{inactive.length > 0 && <> · <b className="off">✕ 비활성 {inactive.length} ({inactive.join("·")}번)</b></>}</span>;
}

function BeastScreen({ beasts }) {
    const [tab, setTab] = useState(beasts?.fields[0]?.id ?? "all");
    const [species, setSpecies] = useState("");
    if (!beasts) return <p className="ar-empty">이 리포트에는 초능력 영역과 동물 정보가 없습니다. 조사기 파일을 다시 열어 주세요.</p>;
    const field = beasts.fields.find(item => item.id === tab);
    const totals = sumBeastOptions(beasts);
    const list = beasts.items.filter(item => !species || item.species === species);
    return <>
        <div>
            <Tabs items={[...beasts.fields.map(item => [item.id, `${item.id}영역${item.open ? "" : " 🔒"}`]), ["all", "동물"]]} active={tab} onChange={setTab} className="ar-tabs-folder" />
            <div className="ar-panel">
                {field && <><div className="ar-panel-head"><b>{FIELD_PURPOSES[field.id]}</b>{field.open && <FieldStatus field={field} />}</div>
                    {field.open ? <FieldSlots key={field.id} field={field} /> : <p className="ar-empty">아직 열리지 않은 영역입니다.</p>}</>}
                {!field && <><div className="ar-panel-head"><b>전체 {formatCount(beasts.count)}마리</b><span>{beasts.qualities.map(({ quality, count }) => `${BEAST_GRADES[quality]?.[0] || "기타"} ${formatCount(count)}`).join(" · ")}</span></div>
                    <Tabs items={[["", "전체"], ...[...new Set(beasts.items.map(item => item.species).filter(Boolean))].map(name => [name, name])]} active={species} onChange={setSpecies} className="ar-tabs-small" />
                    <div className="ar-grid ar-grid-beast ar-scroll">{list.map((beast, index) => <BeastCard key={index} beast={beast} head={<><b>{beast.place ? `${beast.place.field}영역 ${beast.place.slot}번` : "미장착"}</b>{beast.place && <span className="on">장착 중</span>}</>} />)}</div>
                    <p className="ar-beast-note">장착 중이거나 에픽 등급이거나 3성 이상인 동물 {beasts.items.length}마리만 자세히 표시합니다.</p></>}
            </div>
        </div>
        {field && totals.length > 0 && <BonusTable title="장착 동물 능력치 합계 (전체 영역, 슬롯 강화 제외)" rows={totals} columns={3} />}
    </>;
}

const TITAN_PARTS = { 1: "pistol", 2: "backarmor", 3: "addon", 4: "headset", 5: "gps", 6: "boots" };
const TITAN_EFFECTS = { "폭발의 허리케인": "storm", "전군 돌격": "surge", "강철의 흐름": "steel", 불굴: "unbreakable", "전장 통찰": "awareness", 점화: "searing", 취약: "breaking", 쇠약: "impact", 자기장: "magnetic", "스텔스 홀로그램": "hologram", 인화: "flammable", "헤비 스매시": "heavyblow", "해비 스매시": "heavyblow", 진동: "debilitate", 자석화: "magnetize" };

function TitanGear({ gear }) {
    const grade = gear.effect && titanEffectGrade(gear.effect);
    if (!gear.equipped) return <div className="ar-titan-gear empty">미장착</div>;
    return <div className="ar-titan-gear">
        <div className="ar-titan-gear-head"><img src={`${PUBLIC_URL}/images/titan/${TITAN_PARTS[gear.slot]}-${gear.grade}.png`} alt="" loading="lazy" /><div><b>{gear.name}</b><small>Lv.{gear.level}</small></div></div>
        <ul>{gear.base.map((option, index) => <li key={`base-${index}`} className="base">{option.name}<em>{option.value}</em></li>)}{gear.random.map((option, index) => <li key={index}>{option.name}<em>{option.value}</em></li>)}</ul>
        {gear.effect && <div className="ar-titan-effect"><b>{TITAN_EFFECTS[gear.effect.name] && <img src={`${PUBLIC_URL}/images/titan/${TITAN_EFFECTS[gear.effect.name]}.png`} alt="" loading="lazy" />}{gear.effect.name}{grade?.stars.length > 0 && <span className="ar-titan-stars" role="img" aria-label={grade.text || "켜진 별 없음"}>{grade.stars.map((state, index) => <i key={index} className={state}>★</i>)}</span>}</b><p>{gear.effect.text}</p></div>}
    </div>;
}

function TitanScreen({ titans }) {
    if (!titans) return <p className="ar-empty">저장된 리포트에 타이탄 정보가 없습니다. 위의 &lsquo;다른 파일 열기&rsquo;로 수집기 파일을 다시 열어 주세요.</p>;
    return <>
        {!titans.complete && <p className="ar-file-error">수집이 끝까지 되지 않아 일부 영웅의 타이탄 장비가 빠졌을 수 있습니다.</p>}
        {titans.heroes.length === 0 && <p className="ar-empty">타이탄 장비를 장착한 영웅이 없습니다.</p>}
        {titans.heroes.map(hero => <section key={hero.id} className="ar-titan">
            <header>{HERO_IMAGES[hero.id] && <img src={HERO_IMAGES[hero.id]} alt="" loading="lazy" />}<h2>{hero.name}</h2><span>장착 {hero.equippedCount}/6</span><span>특수 효과 {hero.slots.filter(gear => gear.effect).length}개</span></header>
            <div className="ar-titan-gears">{hero.slots.map(gear => <TitanGear key={gear.slot} gear={gear} />)}</div>
        </section>)}
    </>;
}

const ITEM_TONES = { 1: "gray", 2: "green", 3: "blue", 4: "purple", 5: "gold", 6: "red" };

function ItemTile({ name, count, quality, selected, onClick }) {
    return <button type="button" className={`ar-item ${ITEM_TONES[quality] || "gray"} ${selected ? "selected" : ""}`} onClick={onClick} title={name}><span className="ar-item-name">{name}</span>{count != null && <b>{formatCount(count)}</b>}</button>;
}

function BagSummary({ tabs }) {
    const { diamonds, diamondTotal, luckyBags, universalShards } = useMemo(() => summarizeBag(tabs), [tabs]);
    const number = value => value.toLocaleString("ko-KR");
    return <div className="ar-bag-summary">
        <details><summary><b>다이아</b><strong>{number(diamondTotal)}</strong></summary><ul>{diamonds.map(item => <li key={item.value}>{number(item.value)} <b>×{number(item.count)}</b></li>)}{luckyBags.map(item => <li key={item.id} className="bag">{item.name} <b>×{number(item.count)}</b></li>)}</ul></details>
        <div className="ar-bag-total"><b>전속 스킬 만능 조각</b><strong>{number(universalShards)}</strong></div>
    </div>;
}

function BagScreen({ tabs }) {
    const [tab, setTab] = useState(tabs[0]?.tab);
    const [sub, setSub] = useState(0);
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState(null);
    const current = tabs.find(item => item.tab === tab) || tabs[0];
    const source = current?.subtabs.length ? current.subtabs[sub]?.items || [] : current?.items || [];
    const list = source.filter(item => item.name.includes(query.trim()));
    const changeTab = next => {
        setTab(next);
        setSub(0);
        setSelected(null);
    };
    return <>
        <BagSummary tabs={tabs} />
        <Tabs items={tabs.map(item => [item.tab, item.label])} active={current?.tab} onChange={changeTab} className="ar-tabs-folder" />
        <div className="ar-panel ar-bag">
            <SearchBox value={query} onChange={setQuery} placeholder="아이템 명칭을 입력하여 검색" />
            {current?.subtabs.length > 0 && <Tabs items={current.subtabs.map((item, index) => [index, `${item.label} ${item.items.length}`])} active={sub} onChange={setSub} className="ar-tabs-small" />}
            <div className="ar-grid ar-grid-item ar-scroll">{list.map(item => <ItemTile key={item.id} {...item} selected={selected?.id === item.id} onClick={() => setSelected(item)} />)}</div>
            {list.length === 0 && <p className="ar-empty">아이템이 없습니다.</p>}
        </div>
        <div className="ar-item-detail">{selected ? <><b>{selected.name}</b><span>보유 {selected.count.toLocaleString("ko-KR")}개</span></> : <span>아이템을 눌러 이름과 수량을 확인하세요.</span>}</div>
    </>;
}

function ArmyTabs({ armies, active, onChange }) {
    return <nav className="ar-army-tabs">{armies.map(army => <button type="button" key={army.id} className={active === army.id ? "active" : ""} onClick={() => onChange(army.id)}><span aria-hidden="true">{ARMY_ICONS[army.id]}</span>{army.name}</button>)}</nav>;
}

function BonusTable({ title, rows, columns = 2 }) {
    return <section className="ar-bonus"><h2>{title}</h2><dl className={`cols-${columns}`}>{rows.map((row, index) => <div key={`${row.name}-${index}`} className={row.name.length > 14 ? "wide" : ""}><dt>{row.name}</dt><dd>{row.value}</dd></div>)}</dl></section>;
}

function EquipmentScreen({ armies }) {
    const [armyId, setArmyId] = useState(armies[0]?.id);
    const army = armies.find(item => item.id === armyId) || armies[0];
    if (!army) return <p className="ar-empty">장비 정보가 없습니다.</p>;
    const [left, right] = [army.slots.slice(0, 2), army.slots.slice(2)];
    const slot = item => <div key={item.slot} className={`ar-equip-slot ${item.equipped ? "" : "empty"}`}><div className="ar-equip-icon"><img src={`${PUBLIC_URL}/images/items/${SLOT_ICONS[item.slot]}.png`} alt="" />{item.level > 0 && <span className="ar-badge">{item.level}</span>}</div><b>{item.slot}</b></div>;
    return <>
        <ArmyTabs armies={armies} active={army.id} onChange={setArmyId} />
        <div className="ar-split ar-split-even">
        <section className="ar-equip-stage">
            <div className="ar-equip-col">{left.map(slot)}</div>
            <div className="ar-equip-unit">{UNIT_IMAGES[army.id * 100 + 3] && <img src={UNIT_IMAGES[army.id * 100 + 3]} alt="" />}</div>
            <div className="ar-equip-col">{right.map(slot)}</div>
        </section>
        <BonusTable title="현재 장비 보너스" rows={army.bonus} />
        </div>
    </>;
}

function ArsenalScreen({ armies }) {
    const [armyId, setArmyId] = useState(armies[0]?.id);
    const army = armies.find(item => item.id === armyId) || armies[0];
    if (!army) return <p className="ar-empty">무기고 정보가 없습니다.</p>;
    const maxed = army.masteryLevel >= army.masteryMax;
    return <>
        <ArmyTabs armies={armies} active={army.id} onChange={setArmyId} />
        <div className="ar-split ar-split-even">
        <section className="ar-arsenal-stage">
            <div className="ar-hex big"><small>레벨</small><b>{army.masteryLevel}</b></div>
            <div className="ar-arsenal-info"><h2>{army.name} 전문 강화</h2><p>{maxed ? "최고 전문 레벨 도달" : `다음 레벨 재료 ${army.materials}`}</p><div className="ar-progress"><i style={{ width: `${Math.min(100, (army.masteryLevel / army.masteryMax) * 100)}%` }} /></div><small>{army.masteryLevel} / {army.masteryMax}</small></div>
        </section>
        <BonusTable title="누적 획득 능력치" rows={army.effects} columns={1} />
        </div>
    </>;
}

const GRADES = [3, 4, 5, 6, 7, 8, 9, 10];

function FormationScreen({ formations, tactics }) {
    const { i18n } = useTranslation();
    const [id, setId] = useState(formations[0]?.id);
    const formation = formations.find(item => item.id === id) || formations[0];
    const perkLink = `/${i18n.resolvedLanguage || "ko"}/simulator/formation-perk?levels=${tactics.talents.filter(item => item.level > 0).map(item => `${item.id}.${item.level}`).join(",")}`;
    return <div className="ar-split ar-split-even">
        {formation && <section className="ar-formation">
            <Tabs items={formations.map(item => [item.id, item.name])} active={formation.id} onChange={setId} />
            <h2>군진({formation.name})[{formation.grade}급] <small>Lv.{formation.level}</small></h2>
            <dl className="ar-formation-stats">{formation.stats.map(stat => <div key={stat.name}><dt>{stat.name}</dt><dd>{stat.before}{stat.after && <><i>➜</i><em>{stat.after}</em></>}</dd></div>)}</dl>
            <div className="ar-formation-skills">{formation.skills.map(skill => <span key={skill.name}><i>{skill.level}</i>{skill.name} <b>{skill.before}</b></span>)}</div>
            <div className="ar-grades">{GRADES.map(grade => <span key={grade} className={grade === formation.grade ? "current" : grade < formation.grade ? "done" : ""}>{grade}</span>)}</div>
            <p className="ar-materials">승진 재료 {formation.fragments}</p>
            <h3>특화 연구</h3>
            <div className="ar-research">{formation.research.map(item => <div key={item.slot} className={item.level ? "on" : ""}><b>{item.slot}</b><small>LV.{item.level}</small><span>슬롯 {item.slot}</span></div>)}</div>
            <p className="ar-materials">연구 재료 {formation.researchMaterials}</p>
        </section>}
        <div className="ar-stack">
        <section className="ar-tactics">
            <h2>군진</h2>
            <TacticsMap tactics={tactics} />
        </section>
        <section className="ar-perk"><div><h2>군진 특성</h2><p>사용 포인트 {tactics.talentSpent ?? "-"} / {tactics.talentTotal ?? "-"}</p></div><Link to={perkLink} className="ar-button">시뮬레이터에서 보기</Link></section>
        </div>
    </div>;
}

// Formation tech nodes as the game places them around the core (x, y in % of the map).
// Matched by max level: 돌격 and 철벽 15 on the right, 방어 30 on the left, 전면 방어 60 top left, 스위프트 120 at the bottom.
const TACTIC_NODES = { 1: [84, 24], 2: [86, 66], 3: [14, 62], 4: [16, 24], 5: [50, 87] };
const TACTIC_ICONS = {
    1: <path d="M8 4h8l6 8-6 8H8l6-8z" />,
    2: <path d="M12 3l8 5v8l-8 5-8-5V8zM12 8l-4 2.5v3L12 16l4-2.5v-3z" fillRule="evenodd" />,
    3: <path d="M12 2l5 5-5 5-5-5zM5 9l5 5-5 5-5-5zM19 9l5 5-5 5-5-5zM12 16l5 5-5 3-5-3z" transform="scale(.9) translate(1.3 0)" />,
    4: <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM9 10h6v2H9zM9 14h6v2H9z" fillRule="evenodd" />,
    5: <path d="M9 3h6v6l3 3v3H6v-3l3-3zM4 17h16v4H4z" />,
};

function TacticsMap({ tactics }) {
    return <div className="ar-tactics-map">
        <svg className="ar-tactics-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{tactics.science.map(item => {
            const [x, y] = TACTIC_NODES[item.group] || [50, 50];
            return <path key={item.group} d={`M50 44 Q${(x + 50) / 2} ${y < 44 ? y - 10 : y + 6} ${x} ${y}`} />;
        })}</svg>
        <div className="ar-tactics-core"><div className="ar-tactics-core-hex"><b>Lv.{tactics.scienceTotal ?? 0}</b></div></div>
        {tactics.science.map(item => {
            const [x, y] = TACTIC_NODES[item.group] || [50, 50];
            const maxed = item.maxLevel && item.level >= item.maxLevel;
            return <div key={item.group} className={`ar-tactic-node ${item.level ? "on" : ""} ${maxed ? "max" : ""}`} style={{ left: `${x}%`, top: `${y}%` }} title={`${item.name} Lv.${item.level}${item.maxLevel ? ` / ${item.maxLevel}` : ""}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{TACTIC_ICONS[item.group]}</svg>
                <b>Lv.{item.level}</b>
                <span className="visually-hidden">{item.name}</span>
            </div>;
        })}
    </div>;
}

const DECOR_TONES = { 1: "gray", 2: "green", 3: "blue", 4: "purple", 5: "gold", 6: "red" };

function DecorScreen({ decorations }) {
    const [categoryId, setCategoryId] = useState(decorations.categories[0]?.id);
    const [groupIndex, setGroupIndex] = useState(0);
    const [showAll, setShowAll] = useState(false);
    const category = decorations.categories.find(item => item.id === categoryId) || decorations.categories[0];
    const group = category?.groups[groupIndex] || category?.groups[0];
    const items = useMemo(() => (group?.items || []).filter(item => showAll || item.owned).sort((a, b) => Number(b.owned) - Number(a.owned) || (b.quality ?? 0) - (a.quality ?? 0) || (b.level ?? 0) - (a.level ?? 0)), [group, showAll]);
    const changeCategory = next => {
        setCategoryId(next);
        setGroupIndex(0);
    };
    return <>
        <Tabs items={[...decorations.categories.map(item => [item.id, item.name]), ["sets", "세트"]]} active={categoryId} onChange={changeCategory} className="ar-tabs-folder" />
        <div className="ar-panel">
            {categoryId === "sets" ? <div className="ar-sets">{decorations.sets.map(set => <div key={set.id} className={set.owned ? "on" : ""}><b>{set.name}</b><span>Lv.{set.level}</span><div className="ar-progress"><i style={{ width: `${set.required ? (set.owned / set.required) * 100 : 0}%` }} /></div><small>{set.owned}/{set.required}</small></div>)}</div> : <>
                {category?.groups.length > 1 && <Tabs items={category.groups.map((item, index) => [index, item.name])} active={groupIndex} onChange={setGroupIndex} className="ar-tabs-small" />}
                <div className="ar-panel-head"><span>보유 {(group?.items || []).filter(item => item.owned).length} / {group?.items.length ?? 0}</span><label><input type="checkbox" checked={showAll} onChange={event => setShowAll(event.target.checked)} /> 미보유 포함</label></div>
                <div className="ar-grid ar-grid-decor ar-scroll">{items.map(item => <article key={item.id} className={`ar-decor ${DECOR_TONES[item.quality] || "gray"} ${item.owned ? "" : "locked"}`}>
                    <div className="ar-decor-head"><Stars count={item.star ?? 0} max={item.star > 5 ? item.star : 5} /><span>Lv.{item.owned ? item.level : 0}/{item.maxLevel}</span></div>
                    <b>{item.name}</b>
                    <ul>{item.effects.map(effect => <li key={effect.name}>{effect.name} <em>+{effect.value}</em></li>)}</ul>
                </article>)}</div>
                {items.length === 0 && <p className="ar-empty">보유한 장식이 없습니다.</p>}
            </>}
        </div>
    </>;
}

function TextScreen({ report }) {
    const [copied, setCopied] = useState(false);
    const season = useServerSeason(report.account);
    const text = useMemo(() => buildAccountText(report, { season }), [report, season]);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    };
    return <div className="ar-panel ar-text">
        <div className="ar-panel-head"><span>UID·길드·닉네임은 넣지 않습니다.</span><button type="button" className="ar-button" onClick={copy}>{copied ? "복사됨" : "텍스트 복사"}</button></div>
        <textarea readOnly value={text} onFocus={event => event.target.select()} aria-label="계정 정보 텍스트" />
    </div>;
}
