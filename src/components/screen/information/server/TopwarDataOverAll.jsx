import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FaChevronDown, FaMagnifyingGlass, FaRotateRight, FaSliders } from "react-icons/fa6";
import { Virtuoso } from "react-virtuoso";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import DataLoadingPlaceholder from "@src/components/template/DataLoadingPlaceholder";
import CompositionSearchInput from "@src/components/template/CompositionSearchInput";
import { trackAnalyticsEvent } from "@src/utils/analytics";
import { useParamState } from "@src/hooks/useParamState";
import { normalizeOverallSearch as normalize } from "@src/utils/normalizeOverallSearch";
import TopwarOverallGroupView from "./TopwarOverallGroupView";
import KartzTrend from "./TopwarKartzTrend";
import { buildKartzIndexes, findPlayerKartz } from "./topwarKartzUtils";
import {
    listKartzHistoryFiles,
    listOverallHistoryFiles,
    loadDataFile,
    loadOverallLatest,
} from "@src/services/topwarDataRepository";

import "./TopwarDataOverAll.css";

function formatNumber(value, locale) {
    const number = Number(value);
    return Number.isFinite(number)
        ? number.toLocaleString(locale)
        : "-";
}

function formatCompactNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "-";

    const units = ["", "K", "M", "B", "T", "Q"];
    let compact = Math.abs(number);
    let unitIndex = 0;

    while (compact >= 1000 && unitIndex < units.length - 1) {
        compact /= 1000;
        unitIndex += 1;
    }

    const fractionDigits = compact >= 100 ? 0 : compact >= 10 ? 1 : 2;
    const sign = number < 0 ? "-" : "";
    return `${sign}${compact.toLocaleString("en-US", {
        maximumFractionDigits: fractionDigits,
    })}${units[unitIndex]}`;
}

function formatDate(value, locale) {
    const timestamp = Date.parse(value ?? "");
    if (!Number.isFinite(timestamp)) return "-";

    return new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "medium",
    }).format(timestamp);
}

function formatRelativeDate(value, locale, now) {
    const timestamp = Date.parse(value ?? "");
    if (!Number.isFinite(timestamp)) return "-";

    const difference = timestamp - now;
    const absolute = Math.abs(difference);
    const units = absolute < 60 * 60_000
        ? ["minute", 60_000]
        : absolute < 24 * 60 * 60_000
            ? ["hour", 60 * 60_000]
            : ["day", 24 * 60 * 60_000];

    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
        .format(Math.round(difference / units[1]), units[0]);
}

// Days since the last login, or null when unknown. Counting needs only this, not the translated label.
function getInactiveDays(lastLogin) {
    let timestamp = Number(lastLogin);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
    if (timestamp < 1_000_000_000_000) timestamp *= 1000;
    return Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
}

function getActivity(lastLogin, t) {
    const days = getInactiveDays(lastLogin);
    if (days === null) return { key: "unknown", label: t("activity.unknown") };
    if (days > 30) return { key: "stop", label: t("activity.stop", { count: days }) };
    if (days > 7) return { key: "pause", label: t("activity.pause", { count: days }) };
    return {
        key: "active",
        label: days === 0 ? t("activity.today") : t("activity.active", { count: days }),
    };
}

function getRecentInbound(player, movements) {
    const cutoff = Date.now() - 30 * 86_400_000;

    return movements
        .filter((row) => {
            const detectedAt = Date.parse(row.detectedAt ?? "");
            return Number.isFinite(detectedAt)
                && detectedAt >= cutoff
                && Number(row.toServer) === Number(player.server);
        })
        .sort((left, right) =>
            String(right.detectedAt).localeCompare(String(left.detectedAt)),
        )[0] ?? null;
}

function sourceLabel(source, t) {
    if (source === "both") return t("source.both");
    if (source === "realpower") return t("source.realpower");
    return t("source.power");
}

export default function TopwarDataOverAll() {
    const { t, i18n } = useTranslation("viewer", { keyPrefix: "TopwarDataOverAll" });
    const locale = i18n.resolvedLanguage?.startsWith("ja")
        ? "ja-JP"
        : i18n.resolvedLanguage?.startsWith("en") ? "en-US" : "ko-KR";
    const [document, setDocument] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [query, setQuery] = useParamState("nickname");
    const [allianceQuery, setAllianceQuery] = useParamState("alliance");
    const [server, setServer] = useParamState("server");
    const [sourceParam, setSourceParam] = useParamState("source");
    const source = ["both", "power", "realpower"].includes(sourceParam)
        ? sourceParam
        : "all";
    const setSource = (value) => setSourceParam(value === "all" ? "" : value);
    const [serverOut, setServerOut] = useParamState("serverOut");
    const [movedOnlyParam, setMovedOnlyParam] = useParamState("movedOnly");
    const movedOnly = movedOnlyParam === "1";
    const setMovedOnly = (enabled) => setMovedOnlyParam(enabled ? "1" : "");
    const [advancedOpen, setAdvancedOpen] = useState(() => (
        Boolean(sourceParam || serverOut || movedOnly)
    ));
    const [expandedPlayers, setExpandedPlayers] = useState(() => new Set());
    const [expandedNicknameHistories, setExpandedNicknameHistories] = useState(() => new Set());
    const [nicknameHistory, setNicknameHistory] = useState(() => new Map());
    const [historyLoading, setHistoryLoading] = useState(true);
    const [movementHistory, setMovementHistory] = useState(null);
    const [movementLoading, setMovementLoading] = useState(true);
    const [kartzHistory, setKartzHistory] = useState([]);
    const [kartzLoading, setKartzLoading] = useState(true);
    const [relativeTimeNow, setRelativeTimeNow] = useState(Date.now);
    const [searchParams, setSearchParams] = useSearchParams();
    const level80Only = searchParams.get("minLevel") === "80";
    const setLevel80Only = (enabled) => {
        setSearchParams(current => {
            const next = new URLSearchParams(current);
            if (enabled) next.set("minLevel", "80");
            else next.delete("minLevel");
            return next;
        });
    };
    const lastTrackedSearchRef = useRef("");

    useEffect(() => {
        if (sourceParam || serverOut || movedOnly) setAdvancedOpen(true);
    }, [sourceParam, serverOut, movedOnly]);

    useEffect(() => {
        const timer = window.setInterval(() => setRelativeTimeNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        if (!document) return;
        let cancelled = false;
        async function loadKartzHistory() {
            try {
                const files = await listKartzHistoryFiles();
                const snapshots = await Promise.all(files.map(async (file) => ({
                    month: file.fileName,
                    ...await loadDataFile(file.path),
                })));
                if (!cancelled) setKartzHistory(snapshots.sort((a, b) => a.month.localeCompare(b.month)));
            } catch (kartzError) {
                console.error("카르츠 전체 이력 로드 실패", kartzError);
            } finally {
                if (!cancelled) setKartzLoading(false);
            }
        }
        loadKartzHistory();
        return () => { cancelled = true; };
    }, [document]);
    const requestedView = searchParams.get("view");
    const view = ["players", "servers", "alliances"].includes(requestedView)
        ? requestedView
        : "players";
    const deferredQuery = useDeferredValue(query);
    const deferredAllianceQuery = useDeferredValue(allianceQuery);

    useEffect(() => {
        let cancelled = false;

        loadOverallLatest()
            .then((data) => {
                if (!cancelled) {
                    setDocument(data);
                    setError(null);
                }
            })
            .catch((loadError) => {
                console.error("통합 플레이어 스냅샷 로드 실패", loadError);
                if (!cancelled) setError(loadError);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!document) return;
        let cancelled = false;
        async function loadMovementHistory() {
            try {
                const files = await listOverallHistoryFiles("movement");
                const results = await Promise.allSettled(
                    files.map((file) => loadDataFile(file.path)),
                );
                const grouped = new Map();

                for (const result of results) {
                    if (result.status !== "fulfilled") {
                        console.warn("일부 서버 이동 이력 로드 실패", result.reason);
                        continue;
                    }
                    const data = result.value;
                    for (const row of data?.rows ?? []) {
                        const uid = String(row.uid ?? "");
                        if (!uid) continue;
                        const history = grouped.get(uid) ?? [];
                        history.push(row);
                        grouped.set(uid, history);
                    }
                }

                for (const history of grouped.values()) {
                    history.sort((left, right) => String(right.detectedAt ?? "")
                        .localeCompare(String(left.detectedAt ?? "")));
                }

                if (!cancelled) setMovementHistory(grouped);
            } catch (movementError) {
                console.error("서버 이동 이력 로드 실패", movementError);
                if (!cancelled) setMovementHistory(new Map());
            } finally {
                if (!cancelled) setMovementLoading(false);
            }
        }

        loadMovementHistory();
        return () => { cancelled = true; };
    }, [document]);

    useEffect(() => {
        if (!document) return;
        let cancelled = false;

        async function loadNicknameHistory() {
            try {
                const files = await listOverallHistoryFiles("nickname");
                const results = await Promise.allSettled(
                    files.map(async (file) => ({
                        date: file.date,
                        data: await loadDataFile(file.path),
                    })),
                );
                const grouped = new Map();

                for (const result of results) {
                    if (result.status !== "fulfilled") {
                        console.warn("일부 닉네임 변경 이력 로드 실패", result.reason);
                        continue;
                    }
                    const { date, data } = result.value;
                    for (const row of data?.rows ?? []) {
                        const uid = String(row.uid ?? "");
                        if (!uid) continue;
                        const history = grouped.get(uid) ?? [];
                        history.push({ ...row, date });
                        grouped.set(uid, history);
                    }
                }

                for (const history of grouped.values()) {
                    history.sort((left, right) =>
                        String(right.detectedAt ?? right.date)
                            .localeCompare(String(left.detectedAt ?? left.date)),
                    );
                }

                if (!cancelled) setNicknameHistory(grouped);
            } catch (historyError) {
                console.error("닉네임 변경 이력 로드 실패", historyError);
            } finally {
                if (!cancelled) setHistoryLoading(false);
            }
        }

        loadNicknameHistory();
        return () => { cancelled = true; };
    }, [document]);

    const players = useMemo(
        () => Array.isArray(document?.players) ? document.players : [],
        [document],
    );
    const kartzIndexes = useMemo(() => buildKartzIndexes(kartzHistory), [kartzHistory]);

    const sortedPlayers = useMemo(() => [...players].sort((left, right) => Number(right.power ?? 0) - Number(left.power ?? 0) || String(left.uid).localeCompare(String(right.uid))), [players]);
    const searchablePlayers = useMemo(() => sortedPlayers
        .map((player) => ({
            ...player,
            nicknameSearchText: [
                player.nickname,
                ...(nicknameHistory.get(String(player.uid)) ?? [])
                    .flatMap((row) => [row.fromNickname, row.toNickname]),
            ]
                .map(normalize)
                .join("\u0000"),
            allianceSearchText: [player.allianceTag, player.allianceName]
                .map(normalize)
                .join("\u0000"),
        })), [sortedPlayers, nicknameHistory]);

    const filteredPlayers = useMemo(() => {
        const keyword = normalize(deferredQuery);
        const allianceKeyword = normalize(deferredAllianceQuery);
        const serverNumber = server === "" ? null : Number(server);
        const serverOutNumber = serverOut === "" ? null : Number(serverOut);

        return searchablePlayers.filter((player) => {
                if (level80Only && !(Number(player.level) >= 80)) return false;
                if (source !== "all" && player.source !== source) return false;
                if (serverNumber != null && Number(player.server) !== serverNumber) return false;
                if (keyword && !player.nicknameSearchText.includes(keyword)) return false;
                if (allianceKeyword && !player.allianceSearchText.includes(allianceKeyword)) return false;
                const movements = movementHistory?.get(String(player.uid)) ?? [];
                if (movedOnly && movements.length === 0) return false;
                if (serverOutNumber != null) {
                    if (!movements.some((row) => Number(row.fromServer) === serverOutNumber)) return false;
                }

                return true;
            });
    }, [searchablePlayers, deferredQuery, deferredAllianceQuery, server, source, serverOut, movedOnly, movementHistory, level80Only]);

    const statistics = useMemo(() => {
        const counts = { total: filteredPlayers.length, longInactive: 0, both: 0, power: 0, realpower: 0 };
        for (const player of filteredPlayers) {
            if (getInactiveDays(player.lastLogin) > 30) counts.longInactive += 1;
            const key = ["both", "power", "realpower"].includes(player.source)
                ? player.source
                : "power";
            counts[key] += 1;
        }
        return counts;
    }, [filteredPlayers]);

    useEffect(() => {
        const activeFilterCount = [
            deferredQuery, deferredAllianceQuery, server, serverOut,
            source !== "all", movedOnly, level80Only,
        ].filter(Boolean).length;
        if (view !== "players" || activeFilterCount === 0) return undefined;

        const signature = JSON.stringify({
            hasNickname: Boolean(deferredQuery),
            hasAlliance: Boolean(deferredAllianceQuery),
            hasServer: Boolean(server),
            hasServerOut: Boolean(serverOut),
            source,
            movedOnly,
            level80Only,
            resultCount: filteredPlayers.length,
        });
        if (signature === lastTrackedSearchRef.current) return undefined;

        const timer = window.setTimeout(() => {
            lastTrackedSearchRef.current = signature;
            trackAnalyticsEvent("overall_search", {
                active_filter_count: activeFilterCount,
                has_nickname_filter: Boolean(deferredQuery),
                has_alliance_filter: Boolean(deferredAllianceQuery),
                has_server_filter: Boolean(server),
                has_server_out_filter: Boolean(serverOut),
                source_filter: source,
                moved_only: movedOnly,
                level_80_only: level80Only,
                result_count: filteredPlayers.length,
            });
        }, 800);
        return () => window.clearTimeout(timer);
    }, [view, deferredQuery, deferredAllianceQuery, server, serverOut, source, movedOnly, level80Only, filteredPlayers.length]);

    const resetFilters = () => {
        trackAnalyticsEvent("overall_filter_reset", { view: "players" });
        setQuery("");
        setAllianceQuery("");
        setServer("");
        setSource("all");
        setServerOut("");
        setMovedOnly(false);
        setLevel80Only(false);
    };

    const togglePlayer = (uid, analyticsData) => {
        setExpandedPlayers((current) => {
            const next = new Set(current);
            if (next.has(uid)) {
                next.delete(uid);
            } else {
                next.add(uid);
                trackAnalyticsEvent("overall_player_expand", analyticsData);
            }
            return next;
        });
    };

    const toggleNicknameHistory = (uid) => {
        setExpandedNicknameHistories((current) => {
            const next = new Set(current);
            if (next.has(uid)) next.delete(uid);
            else next.add(uid);
            return next;
        });
    };

    const changeView = (nextView) => {
        trackAnalyticsEvent("overall_view_change", {
            from_view: view,
            to_view: nextView,
        });
        const next = new URLSearchParams(searchParams);
        if (nextView === "players") next.delete("view");
        else next.set("view", nextView);
        setSearchParams(next, { replace: true });
    };

    if (loading) {
        return (
            <section className="overall-viewer">
                <h1>{t("title")}</h1>
                <p className="text-muted">{t("loading")}</p>
                <DataLoadingPlaceholder />
            </section>
        );
    }

    if (error || !document) {
        return (
            <section className="overall-viewer">
                <h1>{t("title")}</h1>
                <div className="alert alert-danger">
                    {t("loadError")}<br />
                    <small>{error?.message ?? t("checkLatest")}</small>
                </div>
            </section>
        );
    }

    return (
        <section className="overall-viewer">
            <header className="overall-viewer__header">
                <div>
                    <p className="overall-viewer__eyebrow">{t("eyebrow")}</p>
                    <h1>{t("title")}</h1>
                    <p className="text-muted mb-0">
                        {t("description")}
                    </p>
                </div>
                <div className="overall-viewer__updated">
                    <span>{t("sourceUpdatedAt")}</span>
                    <strong>{formatDate(document.sourceUpdatedAt, locale)}</strong>
                    <small>{formatRelativeDate(document.sourceUpdatedAt, locale, relativeTimeNow)}</small>
                </div>
            </header>

            <nav className="overall-viewer__tabs" aria-label={t("views.label")}>
                {["players", "servers", "alliances"].map((item) => (
                    <button
                        key={item}
                        type="button"
                        className={view === item ? "is-active" : ""}
                        aria-current={view === item ? "page" : undefined}
                        onClick={() => changeView(item)}
                    >
                        {t(`views.${item}`)}
                    </button>
                ))}
            </nav>

            {view === "players" && (<>
            <div className="overall-viewer__stats">
                <article className="overall-viewer__total-stat" aria-label={t("stats.populationLabel", { current: formatNumber(statistics.total - statistics.longInactive, locale), inactive: formatNumber(statistics.longInactive, locale), total: formatNumber(statistics.total, locale) })}>
                    <span>{t("stats.total")}</span>
                    <div className="overall-viewer__population">
                        <strong>{formatNumber(statistics.total - statistics.longInactive, locale)}</strong>
                        <small title={t("stats.longInactive")}>+{formatNumber(statistics.longInactive, locale)}</small>
                    </div>
                </article>
                <div
                    className="overall-viewer__venn"
                    role="img"
                    aria-label={t("stats.vennLabel", {
                        power: formatNumber(statistics.power + statistics.both, locale),
                        both: formatNumber(statistics.both, locale),
                        realpower: formatNumber(statistics.realpower + statistics.both, locale),
                    })}
                >
                    <div className="overall-viewer__venn-set is-power">
                        <span>{t("stats.powerPopulation")}</span>
                        <strong>{formatNumber(statistics.power + statistics.both, locale)}</strong>
                    </div>
                    <div className="overall-viewer__venn-overlap">
                        <span>{t("stats.both")}</span>
                        <strong>{formatNumber(statistics.both, locale)}</strong>
                    </div>
                    <div className="overall-viewer__venn-set is-realpower">
                        <span>{t("stats.realpowerPopulation")}</span>
                        <strong>{formatNumber(statistics.realpower + statistics.both, locale)}</strong>
                    </div>
                </div>
            </div>

            <div className="overall-viewer__filters">
                <label className="overall-viewer__search">
                    <FaMagnifyingGlass aria-hidden="true" />
                    <CompositionSearchInput
                        type="search"
                        value={query}
                        onValueChange={setQuery}
                        placeholder={t("filters.nickname")}
                        aria-label={t("filters.nicknameLabel")}
                    />
                </label>
                <input
                    className="form-control"
                    type="text"
                    inputMode="numeric"
                    min="1"
                    value={server}
                    onChange={(event) => setServer(event.target.value)}
                    placeholder={t("filters.server")}
                    aria-label={t("filters.server")}
                />
                <CompositionSearchInput
                    className="form-control"
                    type="search"
                    value={allianceQuery}
                    onValueChange={setAllianceQuery}
                    placeholder={t("filters.alliance")}
                    aria-label={t("filters.allianceLabel")}
                />
                <button
                    type="button"
                    className={`btn ${advancedOpen ? "btn-secondary" : "btn-outline-secondary"}`}
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((current) => {
                        trackAnalyticsEvent("overall_advanced_toggle", { open: !current });
                        return !current;
                    })}
                >
                    <FaSliders aria-hidden="true" /> {t("filters.advanced")}
                </button>
                <button type="button" className="btn btn-outline-secondary" onClick={resetFilters}>
                    <FaRotateRight aria-hidden="true" /> {t("filters.reset")}
                </button>
                {advancedOpen && (
                    <div className="overall-viewer__advanced-filters">
                        <select
                            className="form-select"
                            value={source}
                            onChange={(event) => setSource(event.target.value)}
                            aria-label={t("filters.source")}
                        >
                            <option value="all">{t("source.all")}</option>
                            <option value="both">{t("source.both")}</option>
                            <option value="power">{t("source.powerOnly")}</option>
                            <option value="realpower">{t("source.realpowerOnly")}</option>
                        </select>
                        <input
                            className="form-control"
                            type="text"
                            inputMode="numeric"
                            min="1"
                            value={serverOut}
                            disabled={movementLoading}
                            onChange={(event) => setServerOut(event.target.value)}
                            placeholder={movementLoading ? t("filters.movementLoading") : t("filters.serverOut")}
                            aria-label={t("filters.serverOutLabel")}
                        />
                        <label className="overall-viewer__movement-check">
                            <input
                                className="form-check-input"
                                type="checkbox"
                                checked={movedOnly}
                                disabled={movementLoading}
                                onChange={(event) => {
                                    setMovedOnly(event.target.checked);
                                    trackAnalyticsEvent("overall_moved_only_toggle", { enabled: event.target.checked });
                                }}
                            />
                            <span>{movementLoading ? t("filters.movementLoading") : t("filters.movedOnly")}</span>
                        </label>
                    </div>
                )}
            </div>

            <div className="overall-viewer__result-meta">
                <label className="overall-viewer__movement-check">
                    <input
                        className="form-check-input"
                        type="checkbox"
                        checked={level80Only}
                        onChange={event => setLevel80Only(event.target.checked)}
                    />
                    <span>{t("filters.level80Only")}</span>
                </label>
                <span>{t("resultCount", { count: formatNumber(filteredPlayers.length, locale) })}</span>
            </div>

            <div className="overall-viewer__table-wrap">
                {filteredPlayers.length > 0 ? (
                    <>
                        <div className="overall-viewer__compact-header" aria-hidden="true">
                            <span>{t("columns.server")}</span>
                            <span>{t("columns.player")}</span>
                            <span>{t("columns.alliance")}</span>
                            <span className="text-end">{t("columns.power")}</span>
                            <span className="text-end">{t("columns.observed")}</span>
                            <span />
                        </div>
                    <Virtuoso
                        className="overall-viewer__virtual-table"
                        style={{ height: "clamp(540px, 72vh, 900px)" }}
                        data={filteredPlayers}
                        increaseViewportBy={400}
                        computeItemKey={(_index, player) => player.uid}
                        itemContent={(_index, player) => {
                            const expanded = expandedPlayers.has(player.uid);
                            const playerNicknameHistory = nicknameHistory.get(String(player.uid)) ?? [];
                            const nicknameHistoryExpanded = expandedNicknameHistories.has(String(player.uid));
                            const playerMovementHistory = movementHistory?.get(String(player.uid)) ?? [];
                            const activity = getActivity(player.lastLogin, t);
                            const recentInbound = getRecentInbound(
                                player,
                                playerMovementHistory,
                            );
                            const playerKartz = findPlayerKartz(
                                kartzIndexes,
                                player,
                                playerNicknameHistory,
                                playerMovementHistory,
                            );
                            const expandAnalytics = {
                                source: player.source,
                                activity_status: activity.key,
                                has_movement_history: playerMovementHistory.length > 0,
                                has_nickname_history: playerNicknameHistory.length > 0,
                                has_kartz_history: playerKartz.length > 0,
                            };
                            return (
                                <article
                                    className={`overall-viewer__compact-item is-${activity.key}${expanded ? " is-expanded" : ""}`}
                                    role="button"
                                    tabIndex={0}
                                    aria-expanded={expanded}
                                    onClick={() => togglePlayer(player.uid, expandAnalytics)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter" || event.key === " ") {
                                            event.preventDefault();
                                            togglePlayer(player.uid, expandAnalytics);
                                        }
                                    }}
                                >
                                    <div className="overall-viewer__compact-row">
                                        <span className="overall-viewer__server">
                                            <small>s</small>{player.server ?? "-"}
                                            {recentInbound && (
                                                <em
                                                    className="overall-viewer__move-in"
                                                    title={t("recentMoveTitle", {
                                                        from: recentInbound.fromServer,
                                                        to: recentInbound.toServer,
                                                    })}
                                                >IN</em>
                                            )}
                                        </span>
                                        <strong className="overall-viewer__nickname text-truncate">
                                            {player.nickname || t("unnamed")}
                                        </strong>
                                        <span className="text-truncate">
                                            {player.allianceTag ? `[${player.allianceTag}]` : "-"}
                                            {player.allianceName ? ` ${player.allianceName}` : ""}
                                        </span>
                                        <strong className="text-end" title={formatNumber(player.power, locale)}>
                                            {formatCompactNumber(player.power)}
                                        </strong>
                                        <time
                                            className="overall-viewer__observed-at"
                                            dateTime={player.observedAt || undefined}
                                            title={formatDate(player.observedAt, locale)}
                                        >
                                            {formatRelativeDate(player.observedAt, locale, relativeTimeNow)}
                                        </time>
                                        <span
                                            className="overall-viewer__expand-button"
                                            aria-hidden="true"
                                        >
                                            <FaChevronDown aria-hidden="true" />
                                        </span>
                                    </div>
                                    {expanded && (
                                        <div className="overall-viewer__details">
                                            <span className="overall-viewer__details-alliance">
                                                <b>{t("columns.alliance")}</b>
                                                {player.allianceTag ? `[${player.allianceTag}]` : ""}
                                                {player.allianceTag && player.allianceName ? " " : ""}
                                                {player.allianceName || (!player.allianceTag ? t("unknown") : "")}
                                            </span>
                                            {player.previousObservation && (
                                                <span>
                                                    <b>{t("details.previous")}</b> <span className="overall-viewer__server"><small>s</small>{player.previousObservation.server ?? "-"}</span>
                                                    {player.previousObservation.nickname ? ` · ${player.previousObservation.nickname}` : ""}
                                                    {player.previousObservation.power != null ? ` · ${formatCompactNumber(player.previousObservation.power)}` : ""}
                                                </span>
                                            )}
                                            <span><b>{t("details.source")}</b> {sourceLabel(player.source, t)}</span>
                                            <span><b>{t("details.observed")}</b> {formatDate(player.observedAt, locale)}</span>
                                            <span><b>{t("details.activity")}</b> {activity.label}</span>
                                            {(player.armyPower != null || player.armyPowerText) && (
                                                <span title={player.armyPower ? String(player.armyPower) : undefined}>
                                                    <b>{t("details.armyPower")}</b>
                                                    {player.armyPowerText || formatCompactNumber(String(player.armyPower).replaceAll(",", ""))}
                                                </span>
                                            )}
                                            {player.x != null && player.y != null ? (
                                                <span>
                                                    <b>{t("details.baseLocation")}</b> x {player.x}, y {player.y}
                                                    {player.locationObservedAt ? ` · ${formatDate(player.locationObservedAt, locale)}` : ""}
                                                </span>
                                            ) : (
                                                <span><b>{t("details.baseLocation")}</b> {t("unknown")}</span>
                                            )}
                                            {recentInbound && (
                                                <span>
                                                    <b>{t("details.recentMove")}</b>
                                                    s{recentInbound.fromServer ?? "-"} → s{recentInbound.toServer ?? "-"}
                                                    {recentInbound.detectedAt ? ` · ${formatDate(recentInbound.detectedAt, locale)}` : ""}
                                                </span>
                                            )}
                                            <div className="overall-viewer__movement-history">
                                                <b>{t("details.movementHistory")}</b>
                                                {movementLoading ? (
                                                    <span>{t("history.loading")}</span>
                                                ) : playerMovementHistory.length > 0 ? (
                                                    playerMovementHistory.slice(0, 3).map((history, index) => (
                                                        <span key={`${history.detectedAt ?? index}-${index}`}>
                                                            <time>{formatDate(history.detectedAt, locale)}</time>
                                                            s{history.fromServer ?? "-"} → s{history.toServer ?? "-"}
                                                        </span>
                                                    ))
                                                ) : (
                                                    <span>{t("history.movementEmpty")}</span>
                                                )}
                                                {playerMovementHistory.length > 3 && (
                                                    <small>{t("history.remaining", { count: playerMovementHistory.length - 3 })}</small>
                                                )}
                                            </div>
                                            <div className="overall-viewer__nickname-history">
                                                <b>{t("details.nicknameHistory")}</b>
                                                {historyLoading ? (
                                                    <span>{t("history.loading")}</span>
                                                ) : playerNicknameHistory.length > 0 ? (
                                                    playerNicknameHistory
                                                        .slice(0, nicknameHistoryExpanded ? playerNicknameHistory.length : 3)
                                                        .map((history, index) => (
                                                        <span key={`${history.detectedAt ?? history.date}-${index}`}>
                                                            <time>{history.date}</time>
                                                            {history.fromNickname || "-"} → {history.toNickname || "-"}
                                                        </span>
                                                        ))
                                                ) : (
                                                    <span>{t("history.empty")}</span>
                                                )}
                                                {playerNicknameHistory.length > 3 && (
                                                    <button
                                                        type="button"
                                                        className="overall-viewer__history-toggle"
                                                        aria-expanded={nicknameHistoryExpanded}
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            toggleNicknameHistory(String(player.uid));
                                                        }}
                                                        onKeyDown={(event) => event.stopPropagation()}
                                                    >
                                                        {nicknameHistoryExpanded
                                                            ? t("history.less")
                                                            : t("history.more", { count: playerNicknameHistory.length - 3 })}
                                                    </button>
                                                )}
                                            </div>
                                            <KartzTrend
                                                entries={playerKartz}
                                                loading={kartzLoading}
                                                emptyLabel={t("kartz.unranked")}
                                                title={t("kartz.playerHistory")}
                                            />
                                        </div>
                                    )}
                                </article>
                            );
                        }}
                    />
                    </>
                ) : (
                    <div className="text-center text-muted py-5">{t("noResults")}</div>
                )}
            </div>
            </>)}

            {view === "servers" && (
                <TopwarOverallGroupView
                    type="servers"
                    players={players}
                    movementHistory={movementHistory}
                    movementLoading={movementLoading}
                    kartzIndexes={kartzIndexes}
                    kartzLoading={kartzLoading}
                />
            )}
            {view === "alliances" && (
                <TopwarOverallGroupView
                    type="alliances"
                    players={players}
                    kartzIndexes={kartzIndexes}
                    kartzLoading={kartzLoading}
                />
            )}
        </section>
    );
}
