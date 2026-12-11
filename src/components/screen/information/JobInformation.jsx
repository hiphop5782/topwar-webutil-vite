import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import JobData from "@src/assets/json/job.json";
import SEO from "../../template/SEO";
import CalculatorGuide from "../../template/CalculatorGuide";
import "./JobInformation.css";

// Skill names and effects in job.json are Korean only; the UI around them is translated.
const JOBS = [["CL", "CE", "Combat Elite"], ["MM", "MM", "Mechanic Master"]];
const LOCALES = { ko: "ko-KR", en: "en-US", ja: "ja-JP" };
const EMPTY = { oil: 0, food: 0, item: 0, core: 0, seconds: 0 };

// job.json stores times as Korean text such as "3일 15시간 04분 17초" (days, hours, minutes, seconds).
function timeToSeconds(value = "") {
    const [d = 0, h = 0, m = 0, s = 0] = value.match(/\d+/g)?.map(Number) || [];
    return (((d * 24 + h) * 60 + m) * 60) + s;
}

function totalOf(upgrades) {
    return upgrades.reduce((sum, item) => ({
        oil: sum.oil + (item.oil || 0),
        food: sum.food + (item.food || 0),
        item: sum.item + (item.item || 0),
        core: sum.core + (item.core || 0),
        seconds: sum.seconds + timeToSeconds(item.time),
    }), { ...EMPTY });
}

function JobInformation() {
    const { t, i18n } = useTranslation("viewer");
    const [job, setJob] = useState("CL");
    const [skill, setSkill] = useState(null);
    const [selectedLevels, setSelectedLevels] = useState([]);
    const [plans, setPlans] = useState([]);
    const locale = LOCALES[i18n.resolvedLanguage] ?? "en-US";
    const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);
    const compact = useMemo(() => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }), []);
    const upgrades = useMemo(
        () => skill?.upgrades.filter(item => selectedLevels.includes(item.level)) || [],
        [skill, selectedLevels]
    );
    const total = useMemo(() => totalOf(upgrades), [upgrades]);
    const grandTotal = useMemo(() => totalOf(plans.flatMap(plan => plan.upgrades)), [plans]);
    const hasCore = skill?.upgrades.some(item => item.core !== undefined);

    const formatTime = (value, withSeconds = false) => {
        const parts = [[Math.floor(value / 86400), "day"], [Math.floor((value % 86400) / 3600), "hour"], [Math.floor((value % 3600) / 60), "minute"], [withSeconds ? value % 60 : 0, "second"]];
        return parts.filter(([count]) => count).map(([count, unit]) => t(`jobCalculator.time.${unit}`, { count })).join(" ") || t("jobCalculator.time.minute", { count: 0 });
    };

    const chooseSkill = (row, item) => {
        setSkill({ ...item, row });
        setSelectedLevels([]);
    };
    const changeJob = next => {
        setJob(next);
        setSkill(null);
        setPlans([]);
    };
    const addPlan = () => {
        const key = `${job}-${skill.row}-${skill.col}`;
        const plan = { key, name: skill.name[job], levels: selectedLevels, upgrades, total };
        setPlans(previous => [...previous.filter(item => item.key !== key), plan]);
    };
    const toggleLevel = level => {
        setSelectedLevels(previous => previous.includes(level)
            ? previous.filter(item => item !== level)
            : [...previous, level].sort((a, b) => a - b));
    };
    const resourceCards = (value, condensed = false) => (
        <div className={`job-resources ${condensed ? "condensed" : ""} ${value.core > 0 ? "has-core" : ""}`}>
            <Resource className="item" label={t("jobCalculator.resource.item")} value={numbers.format(value.item)} />
            {value.core > 0 && <Resource className="core" label={t("jobCalculator.resource.core")} value={numbers.format(value.core)} />}
            <Resource className="oil" label={t("jobCalculator.resource.oil")} value={compact.format(value.oil)} title={numbers.format(value.oil)} />
            <Resource className="food" label={t("jobCalculator.resource.food")} value={compact.format(value.food)} title={numbers.format(value.food)} />
            <Resource className="time" wide label={t("jobCalculator.resource.time")} value={formatTime(value.seconds)} />
        </div>
    );

    return <>
        <SEO title={t("seo:information.job.title")}/>
        <main className="job-page">
            <header className="job-header">
                <div><h1>{t("jobCalculator.title")}</h1><p>{t("jobCalculator.description")}</p></div>
                <div className="job-switcher" aria-label={t("jobCalculator.jobSelect")}>
                    {JOBS.map(([value, code, english]) => <button key={value} type="button" className={job === value ? "active" : ""} aria-pressed={job === value} onClick={() => changeJob(value)}><strong>{t(`jobCalculator.jobs.${value}`)}</strong><small>{i18n.resolvedLanguage === "en" ? code : english}</small></button>)}
                </div>
            </header>

            <div className="job-workspace">
                <section className="job-card job-tree">
                    <Heading step="STEP 1" title={t("jobCalculator.skillSelect")} description={t("jobCalculator.skillSelectDescription")} />
                    {JobData.map(row => <div className="job-row" key={row.row}>
                        <span>{t("jobCalculator.row", { row: row.row })}</span>
                        <div>{[1, 2, 3].map(column => {
                            const item = row.items.find(candidate => candidate.col === column);

                            if (!item) {
                                return <span className="job-skill-slot-empty" key={column} aria-hidden="true" />;
                            }

                            const active = skill?.row === row.row && skill?.col === item.col;
                            return <button type="button" key={column} className={active ? "active" : ""} aria-pressed={active} onClick={() => chooseSkill(row.row, item)}>
                                <img src={`${import.meta.env.VITE_PUBLIC_URL}/images/job/${job}-${row.row}-${item.col}.png`} alt="" />
                                <b>{item.name[job]}</b>
                            </button>;
                        })}</div>
                    </div>)}
                </section>

                <aside className={`job-card job-calculator ${skill ? "active" : ""}`} aria-label={t("jobCalculator.calculatorLabel")}>
                    {skill ? <>
                        <button className="job-close" type="button" onClick={() => setSkill(null)} aria-label={t("jobCalculator.close")}>×</button>
                        <div className="job-skill-title">
                            <img src={`${import.meta.env.VITE_PUBLIC_URL}/images/job/${job}-${skill.row}-${skill.col}.png`} alt="" />
                            <div><small>{t("jobCalculator.rowSkill", { row: skill.row })}</small><h2>{skill.name[job]}</h2><p>{skill.explain[job]}</p></div>
                        </div>
                        <section className="job-details job-level-costs">
                            <Heading step="LEVEL COST" title={t("jobCalculator.levelCosts")} />
                            <div><table><thead><tr><th><input type="checkbox" aria-label={t("jobCalculator.selectAllLevels")} checked={selectedLevels.length === skill.upgrades.length} onChange={event => setSelectedLevels(event.target.checked ? skill.upgrades.map(item => item.level) : [])} /></th><th>{t("jobCalculator.column.level")}</th><th>{t("jobCalculator.column.item")}</th><th>{t("jobCalculator.resource.oil")}</th><th>{t("jobCalculator.resource.food")}</th>{hasCore && <th>{t("jobCalculator.resource.core")}</th>}<th>{t("jobCalculator.column.time")}</th></tr></thead><tbody>
                                {skill.upgrades.map(item => {
                                    const selected = selectedLevels.includes(item.level);
                                    return <tr key={item.level} className={selected ? "selected" : ""} onClick={() => toggleLevel(item.level)}><td><input type="checkbox" aria-label={t("jobCalculator.selectLevel", { level: item.level })} checked={selected} onClick={event => event.stopPropagation()} onChange={() => toggleLevel(item.level)} /></td><td>Lv.{item.level}</td><td>{numbers.format(item.item)}</td><td title={numbers.format(item.oil)}>{compact.format(item.oil)}</td><td title={numbers.format(item.food)}>{compact.format(item.food)}</td>{hasCore && <td>{numbers.format(item.core || 0)}</td>}<td>{formatTime(timeToSeconds(item.time), true)}</td></tr>;
                                })}
                            </tbody></table></div>
                        </section>
                        {selectedLevels.length > 0 && <section className="job-selection-total"><h3>{t("jobCalculator.selectionTotal")}</h3>{resourceCards(total, true)}</section>}
                        <button type="button" className="job-add" onClick={addPlan} disabled={selectedLevels.length === 0}>{t("jobCalculator.addPlan")}</button>
                    </> : <div className="job-empty"><h2>{t("jobCalculator.emptyTitle")}</h2><p>{t("jobCalculator.emptyDescription")}</p></div>}
                </aside>
            </div>

            <section className="job-card job-plans">
                <Heading step="PLAN" title={t("jobCalculator.planTitle", { count: plans.length })} />
                {plans.length ? <>
                    <div className="job-plan-list">{plans.map(plan => <article key={plan.key}><div><strong>{plan.name}</strong><small>Lv. {plan.levels.join(", ")}</small></div><span>{t("jobCalculator.planItems", { count: numbers.format(plan.total.item) })}</span><button type="button" onClick={() => setPlans(value => value.filter(item => item.key !== plan.key))} aria-label={t("jobCalculator.removePlan", { name: plan.name })}>×</button></article>)}</div>
                    <div className="job-grand-total"><div className="job-grand-title"><h3>{t("jobCalculator.grandTotal")}</h3><button type="button" onClick={() => setPlans([])}>{t("jobCalculator.clearPlans")}</button></div>{resourceCards(grandTotal)}</div>
                </> : <p className="job-plan-empty">{t("jobCalculator.planEmpty")}</p>}
            </section>
        </main>
        <CalculatorGuide name="job" />
        {skill && <button type="button" className="job-backdrop" onClick={() => setSkill(null)} aria-label={t("jobCalculator.closeCalculator")} />}
    </>;
}

function Heading({ step, title, description }) {
    return <div className="job-heading"><div><span>{step}</span><h2>{title}</h2></div>{description && <small>{description}</small>}</div>;
}

function Resource({ label, value, title, wide = false, className = "" }) {
    return <div className={`job-resource ${wide ? "wide" : ""} ${className}`}><span>{label}</span><strong title={title}>{value}</strong></div>;
}

export default JobInformation;
