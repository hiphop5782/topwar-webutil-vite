import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Virtuoso } from "react-virtuoso";
import { FaArrowDown, FaArrowUp, FaXmark } from "react-icons/fa6";
import { trackAnalyticsEvent } from "@src/utils/analytics";
import { useParamState } from "@src/hooks/useParamState";
import CompositionSearchInput from "@src/components/template/CompositionSearchInput";
import KartzTrend from "./TopwarKartzTrend";
import { findAllianceKartz } from "./topwarKartzUtils";

function normalize(value) {
    return String(value ?? "").normalize("NFKD").replace(/\p{M}+/gu, "").toLocaleLowerCase().trim();
}

function activityKey(lastLogin) {
    let timestamp = Number(lastLogin);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return "unknown";
    if (timestamp < 1_000_000_000_000) timestamp *= 1000;
    const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
    return days > 30 ? "inactive" : days > 7 ? "dormant" : "active";
}

function compact(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "-";
    const units = ["", "K", "M", "B", "T", "Q"];
    let amount = Math.abs(number);
    let unit = 0;
    while (amount >= 1000 && unit < units.length - 1) { amount /= 1000; unit += 1; }
    return `${number < 0 ? "-" : ""}${amount.toLocaleString("en-US", { maximumFractionDigits: amount >= 100 ? 0 : 1 })}${units[unit]}`;
}

function barWidth(value, maximum) {
    const ratio = maximum > 0 ? Number(value) / maximum : 0;
    return `${Math.max(0, Math.min(100, ratio * 100))}%`;
}

export default function TopwarOverallGroupView({ type, players, movementHistory, kartzIndexes, kartzLoading }) {
    const { t, i18n } = useTranslation("viewer", { keyPrefix: "TopwarDataOverAll" });
    const locale = i18n.resolvedLanguage?.startsWith("ja") ? "ja-JP" : i18n.resolvedLanguage?.startsWith("en") ? "en-US" : "ko-KR";
    const [serverQueryParam, setServerQueryParam] = useParamState("server");
    const [allianceQuery, setAllianceQuery] = useParamState("alliance");
    const query = type === "servers" ? serverQueryParam : allianceQuery;
    const setQuery = type === "servers" ? setServerQueryParam : setAllianceQuery;
    const serverQuery = type === "alliances" ? serverQueryParam : "";
    const setServerQuery = setServerQueryParam;
    const [selectedKeys, setSelectedKeys] = useState([]);
    const toolbarRef = useRef(null);
    const comparisonRef = useRef(null);
    const lastTrackedSearchRef = useRef("");
    const deferredQuery = useDeferredValue(query);
    const deferredServerQuery = useDeferredValue(serverQuery);

    const rows = useMemo(() => {
        const groups = new Map();
        for (const player of players) {
            const isServer = type === "servers";
            if (!isServer && !player.allianceTag && !player.allianceName) continue;
            const key = isServer
                ? String(player.server ?? "-")
                : `${player.server ?? "-"}|${player.allianceId ?? player.allianceTag ?? player.allianceName}`;
            const current = groups.get(key) ?? {
                key,
                server: player.server,
                name: isServer ? `s${player.server ?? "-"}` : (player.allianceName || player.allianceTag || "-"),
                tag: isServer ? null : player.allianceTag,
                players: 0, totalPower: 0, active: 0, dormant: 0, inactive: 0, unknown: 0,
                power: 0, realpower: 0, both: 0, alliances: new Set(), inbound: 0, outbound: 0,
            };
            current.players += 1;
            current.totalPower += Number(player.power) || 0;
            current[activityKey(player.lastLogin)] += 1;
            current[["power", "realpower", "both"].includes(player.source) ? player.source : "power"] += 1;
            if (isServer && (player.allianceId || player.allianceTag || player.allianceName)) {
                current.alliances.add(String(player.allianceId ?? player.allianceTag ?? player.allianceName));
            }
            groups.set(key, current);
        }

        if (type === "servers" && movementHistory) {
            const cutoff = Date.now() - 30 * 86_400_000;
            for (const history of movementHistory.values()) {
                for (const movement of history) {
                    const detectedAt = Date.parse(movement.detectedAt ?? "");
                    if (!Number.isFinite(detectedAt) || detectedAt < cutoff) continue;
                    const from = groups.get(String(movement.fromServer));
                    const to = groups.get(String(movement.toServer));
                    if (from) from.outbound += 1;
                    if (to) to.inbound += 1;
                }
            }
        }

        return [...groups.values()]
            .map((row) => {
                const kartzEntries = type === "servers"
                    ? kartzIndexes?.servers.get(String(row.server)) ?? []
                    : findAllianceKartz(kartzIndexes, row);
                const kartzSummary = type === "servers"
                    ? kartzIndexes?.serverSummaries.get(String(row.server)) ?? null
                    : null;
                return {
                    ...row,
                    alliances: row.alliances.size,
                    averagePower: row.players ? row.totalPower / row.players : 0,
                    kartzEntries,
                    kartzSummary,
                };
            })
            .sort((left, right) => right.totalPower - left.totalPower || Number(left.server) - Number(right.server));
    }, [players, type, movementHistory, kartzIndexes]);

    const filtered = useMemo(() => {
        const keyword = normalize(deferredQuery);
        const serverKeyword = normalize(deferredServerQuery).replace(/^s/, "");
        return rows.filter((row) => {
            const matchesName = !keyword || normalize(type === "servers"
                ? row.server
                : `${row.tag ?? ""} ${row.name}`).includes(keyword);
            const matchesServer = type !== "alliances" || !serverKeyword
                || normalize(row.server).includes(serverKeyword);
            return matchesName && matchesServer;
        });
    }, [rows, type, deferredQuery, deferredServerQuery]);

    const selectedRows = useMemo(() => selectedKeys
        .map((key) => rows.find((row) => row.key === key))
        .filter(Boolean), [selectedKeys, rows]);

    const comparisonMax = useMemo(() => ({
        players: Math.max(0, ...selectedRows.map((row) => row.players)),
        averagePower: Math.max(0, ...selectedRows.map((row) => row.averagePower)),
    }), [selectedRows]);

    useEffect(() => {
        if (!deferredQuery && !deferredServerQuery) return undefined;
        const signature = `${type}|${Boolean(deferredQuery)}|${Boolean(deferredServerQuery)}|${filtered.length}`;
        if (signature === lastTrackedSearchRef.current) return undefined;
        const timer = window.setTimeout(() => {
            lastTrackedSearchRef.current = signature;
            trackAnalyticsEvent("overall_group_search", {
                group_type: type,
                has_name_filter: Boolean(deferredQuery),
                has_server_filter: Boolean(deferredServerQuery),
                result_count: filtered.length,
            });
        }, 800);
        return () => window.clearTimeout(timer);
    }, [type, deferredQuery, deferredServerQuery, filtered.length]);

    const toggleSelection = (key) => {
        const removing = selectedKeys.includes(key);
        trackAnalyticsEvent("overall_comparison_selection", {
            group_type: type,
            action: removing ? "remove" : "add",
            selected_count: selectedKeys.length + (removing ? -1 : 1),
        });
        setSelectedKeys((current) => removing
            ? current.filter((item) => item !== key)
            : [...current, key]);
    };

    const clearSelection = (location) => {
        trackAnalyticsEvent("overall_comparison_clear", {
            group_type: type,
            location,
            selected_count: selectedKeys.length,
        });
        setSelectedKeys([]);
    };

    const jumpTo = (target) => {
        trackAnalyticsEvent("overall_comparison_jump", {
            group_type: type,
            target,
            selected_count: selectedKeys.length,
        });
        (target === "results" ? comparisonRef : toolbarRef).current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
        });
    };

    const serverView = type === "servers";
    return (
        <section className="overall-group-view">
            <div className="overall-group-view__toolbar" ref={toolbarRef}>
                <div className="overall-group-view__searches">
                    <CompositionSearchInput
                        className="form-control"
                        type="search"
                        value={query}
                        onValueChange={setQuery}
                        placeholder={t(serverView ? "groups.serverSearch" : "groups.allianceSearch")}
                    />
                    {!serverView && (
                        <CompositionSearchInput
                            className="form-control"
                            type="search"
                            inputMode="numeric"
                            value={serverQuery}
                            onValueChange={setServerQuery}
                            placeholder={t("groups.allianceServerSearch")}
                        />
                    )}
                </div>
                <div className="overall-group-view__toolbar-meta">
                    <span>{t("groups.count", { count: filtered.length.toLocaleString(locale) })}</span>
                    <span>{t("comparison.selected", { count: selectedRows.length })}</span>
                    {selectedRows.length > 0 && (
                        <>
                            <button
                                type="button"
                                className="is-jump"
                                onClick={() => jumpTo("results")}
                            ><FaArrowDown aria-hidden="true" /> {t("comparison.goToResults")}</button>
                            <button type="button" onClick={() => clearSelection("toolbar")}>{t("comparison.clear")}</button>
                        </>
                    )}
                </div>
            </div>
            <div className={`overall-group-view__header is-${type}`}>
                <span>{t(serverView ? "columns.server" : "columns.alliance")}</span>
                <span>{t("groups.players")}</span>
                <span>{t("groups.averagePower")}</span>
                <span>{t("groups.active")}</span>
                <span>{t(serverView ? "groups.alliances" : "columns.server")}</span>
            </div>
            <Virtuoso
                className="overall-group-view__list"
                style={{ height: "clamp(540px, 72vh, 900px)" }}
                data={filtered}
                increaseViewportBy={300}
                computeItemKey={(_index, row) => row.key}
                itemContent={(_index, row) => (
                    <div className={`overall-group-view__row is-${type}${selectedKeys.includes(row.key) ? " is-selected" : ""}`}>
                        <label className="overall-group-view__identity text-truncate">
                            <input
                                type="checkbox"
                                checked={selectedKeys.includes(row.key)}
                                onChange={() => toggleSelection(row.key)}
                            />
                            <strong className="text-truncate">{serverView ? row.name : `${row.tag ? `[${row.tag}] ` : ""}${row.name}`}</strong>
                            {row.kartzEntries.length > 0 && (
                                <small className="overall-group-view__kartz-rank">
                                    {serverView ? t("performance.short") : "K"} #{serverView ? row.kartzSummary?.rank : row.kartzEntries.at(-1).rank}
                                </small>
                            )}
                        </label>
                        <span>{row.players.toLocaleString(locale)}</span>
                        <span>{compact(row.averagePower)}</span>
                        <span className="is-active">{row.active.toLocaleString(locale)}</span>
                        <span>{serverView ? row.alliances.toLocaleString(locale) : `s${row.server ?? "-"}`}</span>
                    </div>
                )}
            />
            {selectedRows.length > 0 && (
                <div className="overall-group-view__comparison" ref={comparisonRef}>
                    <div className="overall-group-view__comparison-meta">
                        <strong>{t("comparison.selected", { count: selectedRows.length })}</strong>
                        <div>
                            <button
                                type="button"
                                className="is-jump"
                                onClick={() => jumpTo("search")}
                            ><FaArrowUp aria-hidden="true" /> {t("comparison.goToSearch")}</button>
                            <button type="button" onClick={() => clearSelection("results")}>{t("comparison.clear")}</button>
                        </div>
                    </div>
                    <div className="overall-group-view__comparison-track">
                        {selectedRows.map((row) => (
                            <article key={row.key}>
                                <button
                                    type="button"
                                    aria-label={t("comparison.remove", { name: row.name })}
                                    onClick={() => toggleSelection(row.key)}
                                ><FaXmark aria-hidden="true" /></button>
                                <div className="overall-group-view__card-info">
                                    <strong>{serverView ? row.name : `${row.tag ? `[${row.tag}] ` : ""}${row.name}`}</strong>
                                    <span>{t("groups.players")} <b>{row.players.toLocaleString(locale)}</b></span>
                                    <span>{t("groups.averagePower")} <b>{compact(row.averagePower)}</b></span>
                                    <span>{t("groups.active")} <b>{row.active.toLocaleString(locale)}</b></span>
                                    <span>{t("groups.inactive")} <b>{row.inactive.toLocaleString(locale)}</b></span>
                                    {serverView && <span>IN / OUT <b>{row.inbound.toLocaleString(locale)} / {row.outbound.toLocaleString(locale)}</b></span>}
                                    {serverView && row.kartzEntries.length > 0 && (() => {
                                        const latest = row.kartzEntries.at(-1);
                                        const previous = row.kartzEntries.at(-2);
                                        const change = previous ? previous.rank - latest.rank : null;
                                        return (
                                            <div className="overall-group-view__performance" title={t("performance.formula")}>
                                                <b>{t("performance.title")}</b>
                                                <span>{t("performance.overallRank")} <strong>#{row.kartzSummary?.rank ?? "-"}</strong></span>
                                                <span>{t("performance.top100")} <strong>{latest.top100}</strong></span>
                                                <span>{t("performance.top500")} <strong>{latest.top500}</strong></span>
                                                <span>{t("performance.averageRound")} <strong>{latest.averageRound.toFixed(1)}R</strong></span>
                                                <span>{t("performance.efficiency")} <strong>{row.active ? (latest.top500 / row.active * 100).toFixed(1) : "0.0"}%</strong></span>
                                                <span>{t("performance.change")} <strong>{change == null ? "-" : change > 0 ? `▲${change}` : change < 0 ? `▼${Math.abs(change)}` : "-"}</strong></span>
                                                <span>{t("performance.appearances")} <strong>{row.kartzSummary?.appearances ?? 0}</strong></span>
                                            </div>
                                        );
                                    })()}
                                </div>
                                <div className="overall-group-view__chart">
                                    {[
                                        { key: "players", label: t("groups.players"), value: row.players, text: row.players.toLocaleString(locale), maximum: comparisonMax.players },
                                        { key: "power", label: t("groups.averagePower"), value: row.averagePower, text: compact(row.averagePower), maximum: comparisonMax.averagePower },
                                        { key: "active", label: t("groups.activeRate"), value: row.players ? row.active / row.players : 0, text: `${row.players ? Math.round(row.active / row.players * 100) : 0}%`, maximum: 1 },
                                        { key: "inactive", label: t("groups.inactiveRate"), value: row.players ? row.inactive / row.players : 0, text: `${row.players ? Math.round(row.inactive / row.players * 100) : 0}%`, maximum: 1 },
                                    ].map((metric) => (
                                        <div className={`overall-group-view__chart-row is-${metric.key}`} key={metric.key}>
                                            <span>{metric.label}</span>
                                            <div><i style={{ width: barWidth(metric.value, metric.maximum) }} /></div>
                                            <b>{metric.text}</b>
                                        </div>
                                    ))}
                                </div>
                                <div className="overall-group-view__kartz">
                                    <KartzTrend
                                        entries={row.kartzEntries}
                                        loading={kartzLoading}
                                        emptyLabel={t("kartz.unranked")}
                                        title={t(serverView ? "kartz.serverHistory" : "kartz.allianceHistory")}
                                        score={!serverView}
                                    />
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
