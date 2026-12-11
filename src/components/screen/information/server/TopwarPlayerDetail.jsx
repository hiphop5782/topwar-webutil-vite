import CountryFlagJson from "@src/assets/json/power/countryFlag.json";
import LanguageRouterLink from "@src/components/template/LanguageRouterLink";
import DataLoadError from "@src/components/template/DataLoadError";
import { useCanonicalUrl } from "@src/hooks/useCanonicalUrl";
import { useParamState } from "@src/hooks/useParamState";
import {
    loadPlayerNicknameShard,
    loadPlayerSearchManifest,
    loadPlayerUidShard,
} from "@src/services/topwarDataRepository";
import {
    filterPlayerSearchRecords,
    getNicknameShardForQuery,
    getPlayerSearchQuery,
    getPlayerSearchShard,
} from "@src/utils/playerSearchIndex";
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";
import {
    FaArrowRightArrowLeft,
    FaClockRotateLeft,
    FaMagnifyingGlass,
    FaServer,
    FaShieldHalved,
    FaSignal,
    FaUser,
    FaUserPen,
} from "react-icons/fa6";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import "flag-icons/sass/flag-icons.scss";
import "./TopwarPlayerDetail.css";

const SEARCH_LIMIT = 20;

function formatCompactPower(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "-";

    const format = (divisor, suffix) => {
        const compact = Number((number / divisor).toFixed(2));
        return `${compact.toLocaleString()}${suffix}`;
    };

    if (Math.abs(number) >= 1_000_000) return format(1_000_000, "M");
    if (Math.abs(number) >= 1_000) return format(1_000, "K");
    return number.toLocaleString();
}

function formatDate(value) {
    if (value == null || value === "") return "-";
    const numeric = Number(value);
    const date = Number.isFinite(numeric)
        ? new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000)
        : new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

const LOCALES = { ko: "ko-KR", en: "en-US", ja: "ja-JP" };

function formatRelativeTime(value, language) {
    if (value == null || value === "") return "-";
    const numeric = Number(value);
    const date = Number.isFinite(numeric)
        ? new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000)
        : new Date(value);
    if (Number.isNaN(date.getTime())) return "-";

    const seconds = Math.round((date.getTime() - Date.now()) / 1000);
    const elapsed = Math.abs(seconds);
    const sign = Math.sign(seconds) || -1;
    const format = new Intl.RelativeTimeFormat(LOCALES[language] ?? "en-US", { numeric: "auto" });

    if (elapsed < 60) return format.format(0, "second");
    if (elapsed < 3600) return format.format(sign * Math.floor(elapsed / 60), "minute");
    if (elapsed < 86400) return format.format(sign * Math.floor(elapsed / 3600), "hour");
    if (elapsed < 2_592_000) return format.format(sign * Math.floor(elapsed / 86400), "day");
    if (elapsed < 31_536_000) return format.format(sign * Math.floor(elapsed / 2_592_000), "month");
    return format.format(sign * Math.floor(elapsed / 31_536_000), "year");
}

function displayValue(value, t) {
    if (value == null || value === "") return "-";
    if (typeof value === "boolean") return t(value ? "playerDetail.yes" : "playerDetail.no");
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
}

function getCountryCode(countryFlag) {
    const code = CountryFlagJson[countryFlag];
    return typeof code === "string" ? code.toLowerCase() : null;
}

function InfoItem({ label, value, accent = false }) {
    const { t } = useTranslation("viewer");
    return (
        <div className={`player-detail-info-item${accent ? " is-accent" : ""}`}>
            <span>{label}</span>
            <strong>{displayValue(value, t)}</strong>
        </div>
    );
}

export default function TopwarPlayerDetail() {
    const { t, i18n } = useTranslation("viewer");
    const canonicalUrl = useCanonicalUrl();
    const [nicknameParam, setNicknameParam] = useParamState("nickname", "");
    const [nickname, setNickname] = useState(nicknameParam);
    const [debouncedNickname, setDebouncedNickname] = useState(nicknameParam);
    const [suggestions, setSuggestions] = useState([]);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [searchState, setSearchState] = useState("idle");
    const [searchError, setSearchError] = useState("");
    const [selectedUid, setSelectedUid] = useState(null);
    const [detail, setDetail] = useState(null);
    const [detailState, setDetailState] = useState("idle");
    const detailRequestId = useRef(0);
    const lastSuggestion = useRef(null);
    const [searchAttempt, setSearchAttempt] = useState(0);

    useEffect(() => {
        loadPlayerSearchManifest().catch((error) => {
            console.warn("Player search manifest preload failed", error);
        });
    }, []);

    useEffect(() => {
        const timeoutId = window.setTimeout(() => {
            setDebouncedNickname(nickname);
            if (nickname !== nicknameParam) setNicknameParam(nickname);
        }, 250);
        return () => window.clearTimeout(timeoutId);
    }, [nickname, nicknameParam, setNicknameParam]);

    useEffect(() => {
        let cancelled = false;
        const query = getPlayerSearchQuery(debouncedNickname);

        if (!query.key || selectedUid) {
            setSuggestions([]);
            setActiveIndex(-1);
            setSearchState("idle");
            return () => {
                cancelled = true;
            };
        }

        setSearchState("loading");
        setSearchError("");

        loadPlayerNicknameShard(getNicknameShardForQuery(query))
            .then((records) => {
                if (cancelled) return;
                const nextSuggestions = filterPlayerSearchRecords(
                    Array.isArray(records) ? records : [],
                    query,
                    SEARCH_LIMIT,
                );
                setSuggestions(nextSuggestions);
                setActiveIndex(nextSuggestions.length ? 0 : -1);
                setSearchState("success");
            })
            .catch((error) => {
                console.error("Player nickname search failed", error);
                if (!cancelled) {
                    setSuggestions([]);
                    setActiveIndex(-1);
                    setSearchState("error");
                    setSearchError(t("playerDetail.searchIndexError"));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [debouncedNickname, selectedUid, searchAttempt, t]);

    const selectSuggestion = useCallback((suggestion) => {
        lastSuggestion.current = suggestion;
        const uid = String(suggestion.u);
        const requestId = detailRequestId.current + 1;
        detailRequestId.current = requestId;

        setNickname(suggestion.n);
        setDebouncedNickname(suggestion.n);
        setNicknameParam(suggestion.n);
        setSelectedUid(uid);
        setSuggestions([]);
        setActiveIndex(-1);
        setDetail(null);
        setDetailState("loading");

        loadPlayerUidShard(getPlayerSearchShard(uid))
            .then((records) => {
                if (detailRequestId.current !== requestId) return;
                const nextDetail = records?.[uid] ?? null;
                setDetail(nextDetail);
                setDetailState(nextDetail ? "success" : "not-found");
            })
            .catch((error) => {
                console.error("Player detail load failed", error);
                if (detailRequestId.current === requestId) {
                    setDetail(null);
                    setDetailState("error");
                }
            });
    }, [setNicknameParam]);

    const handleInputChange = useCallback((event) => {
        detailRequestId.current += 1;
        setNickname(event.target.value);
        setSelectedUid(null);
        setDetail(null);
        setDetailState("idle");
    }, []);

    const handleKeyDown = useCallback((event) => {
        if (!suggestions.length) return;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((index) => (index + 1) % suggestions.length);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => index <= 0 ? suggestions.length - 1 : index - 1);
        } else if (event.key === "Enter") {
            event.preventDefault();
            const suggestion = suggestions[Math.max(activeIndex, 0)];
            if (suggestion) selectSuggestion(suggestion);
        } else if (event.key === "Escape") {
            setSuggestions([]);
            setActiveIndex(-1);
        }
    }, [activeIndex, selectSuggestion, suggestions]);

    const player = detail?.player ?? null;
    const nicknameHistory = useMemo(
        () => [...(detail?.nicknameHistory ?? [])].reverse(),
        [detail],
    );
    const movementHistory = useMemo(
        () => [...(detail?.movementHistory ?? [])].reverse(),
        [detail],
    );
    const countryCode = getCountryCode(player?.countryFlag);
    const seoTitle = t("playerDetail.seoTitle");
    const seoDescription = t("playerDetail.seoDescription");
    const structuredData = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebApplication",
                name: t("playerDetail.appName"),
                url: canonicalUrl,
                description: seoDescription,
                applicationCategory: "GameApplication",
                operatingSystem: "Any",
                isAccessibleForFree: true,
                potentialAction: {
                    "@type": "SearchAction",
                    target: {
                        "@type": "EntryPoint",
                        urlTemplate: `${canonicalUrl}?nickname={nickname}`,
                    },
                    "query-input": "required name=nickname",
                },
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Topwar Helper", item: new URL("/", canonicalUrl).href },
                    { "@type": "ListItem", position: 2, name: t("playerDetail.breadcrumbData"), item: new URL("../", canonicalUrl).href },
                    { "@type": "ListItem", position: 3, name: t("playerDetail.title"), item: canonicalUrl },
                ],
            },
        ],
    };

    return (
        <article className="topwar-player-detail">
            <Helmet>
                <title>{seoTitle}</title>
                <meta name="description" content={seoDescription} />
                <meta name="robots" content="noindex,follow" />
                <meta name="keywords" content={t("playerDetail.keywords")} />
                <link rel="canonical" href={canonicalUrl} />
                <meta property="og:type" content="website" />
                <meta property="og:site_name" content="Topwar Helper" />
                <meta property="og:title" content={seoTitle} />
                <meta property="og:description" content={seoDescription} />
                <meta property="og:url" content={canonicalUrl} />
                <meta property="og:locale" content={{ ko: "ko_KR", ja: "ja_JP" }[i18n.resolvedLanguage] ?? "en_US"} />
                <meta name="twitter:card" content="summary" />
                <meta name="twitter:title" content={seoTitle} />
                <meta name="twitter:description" content={seoDescription} />
                <script type="application/ld+json">{JSON.stringify(structuredData)}</script>
            </Helmet>

            <header className="player-detail-hero">
                <span><FaMagnifyingGlass /> PLAYER LOOKUP</span>
                <h1>{t("playerDetail.title")}</h1>
                <p>{t("playerDetail.description")}</p>
            </header>

            <section className="player-detail-search" aria-labelledby="player-detail-search-title">
                <div className="player-detail-search-heading">
                    <div>
                        <span>SEARCH</span>
                        <h2 id="player-detail-search-title">{t("playerDetail.searchTitle")}</h2>
                    </div>
                    <small>{t("playerDetail.searchHint")}</small>
                </div>

                <div className="player-detail-combobox">
                    <FaMagnifyingGlass aria-hidden="true" />
                    <input
                        type="search"
                        value={nickname}
                        placeholder={t("playerDetail.searchPlaceholder")}
                        autoComplete="off"
                        role="combobox"
                        aria-label={t("playerDetail.searchLabel")}
                        aria-autocomplete="list"
                        aria-expanded={suggestions.length > 0}
                        aria-controls="player-detail-suggestions"
                        aria-activedescendant={activeIndex >= 0 ? `player-detail-suggestion-${activeIndex}` : undefined}
                        onChange={handleInputChange}
                        onKeyDown={handleKeyDown}
                    />
                    {searchState === "loading" && <span className="player-detail-searching">{t("playerDetail.searching")}</span>}
                </div>

                {suggestions.length > 0 && (
                    <div id="player-detail-suggestions" className="player-detail-suggestions" role="listbox">
                        {suggestions.map((suggestion, index) => (
                            <button
                                id={`player-detail-suggestion-${index}`}
                                key={suggestion.u}
                                type="button"
                                role="option"
                                aria-selected={index === activeIndex}
                                className={index === activeIndex ? "active" : ""}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => selectSuggestion(suggestion)}
                            >
                                <span className="player-detail-suggestion-avatar"><FaUser /></span>
                                <span className="player-detail-suggestion-main">
                                    <strong>{suggestion.n}</strong>
                                    {suggestion.x && suggestion.m && <em>{t("playerDetail.previousNameMatch", { name: suggestion.m })}</em>}
                                </span>
                                <span className="player-detail-suggestion-meta">
                                    <strong>S{suggestion.s ?? "-"}</strong>
                                    <small>{t("playerDetail.powerValue", { value: formatCompactPower(suggestion.p) })}</small>
                                    <small>{suggestion.t ? `[${suggestion.t}] ` : ""}{suggestion.a || t("playerDetail.noAlliance")}</small>
                                </span>
                            </button>
                        ))}
                    </div>
                )}

                {searchState === "success" && debouncedNickname && suggestions.length === 0 && !selectedUid && (
                    <p className="player-detail-message">{t("playerDetail.noMatch")}</p>
                )}
                {searchError && <DataLoadError className="mt-2" message={searchError} onRetry={() => setSearchAttempt(value => value + 1)} />}
            </section>

            {detailState === "loading" && <div className="player-detail-loading">{t("playerDetail.loading")}</div>}
            {detailState === "error" && (
                <DataLoadError message={t("playerDetail.loadError")} onRetry={lastSuggestion.current ? () => selectSuggestion(lastSuggestion.current) : undefined} />
            )}
            {detailState === "not-found" && (
                <div className="player-detail-loading is-error">{t("playerDetail.loadError")}</div>
            )}

            {player && (
                <div className="player-detail-results">
                    <section className="player-detail-profile">
                        <div className="player-detail-profile-avatar">
                            {countryCode ? <span className={`fi fi-${countryCode}`} /> : <FaUser />}
                        </div>
                        <div className="player-detail-profile-main">
                            <h2>{player.nickname || t("playerDetail.noName")}</h2>
                            <p>{player.allianceTag ? `[${player.allianceTag}] ` : ""}{player.allianceName || t("playerDetail.noAlliance")}</p>
                        </div>
                        <div className={`player-detail-online ${player.online || player.isOnline ? "is-online" : ""}`}>
                            <FaSignal /> {player.online || player.isOnline ? t("playerDetail.online") : t("playerDetail.offline")}
                        </div>
                    </section>

                    <section className="player-detail-summary-grid">
                        <LanguageRouterLink
                            className="player-detail-server-link"
                            to={`/information/data?server=${encodeURIComponent(player.server ?? "")}`}
                            aria-label={t("playerDetail.rosterLabel", { server: player.server ?? "-" })}
                        >
                            <InfoItem label={t("playerDetail.serverRoster")} value={`S${player.server ?? "-"}`} accent />
                        </LanguageRouterLink>
                        <InfoItem label={t("playerDetail.level")} value={player.level} />
                        <InfoItem label={t("playerDetail.power")} value={formatCompactPower(player.cp ?? player.score)} />
                        <InfoItem label={t("playerDetail.lastLogin")} value={formatRelativeTime(player.lastLogin, i18n.resolvedLanguage)} />
                        <InfoItem label={t("playerDetail.language")} value={player.lang} />
                    </section>

                    <footer className="player-detail-footnote">
                        <FaClockRotateLeft /> {t("playerDetail.footnote")}
                    </footer>

                    <div className="player-detail-history-grid">
                        <section className="player-detail-panel">
                            <header><FaUserPen /><div><span>NAME HISTORY</span><h3>{t("playerDetail.nameHistory")}</h3></div><strong>{nicknameHistory.length}</strong></header>
                            {nicknameHistory.length ? (
                                <div className="player-detail-timeline">
                                    {nicknameHistory.map((event, index) => (
                                        <div key={`${event.at}-${index}`} className="player-detail-timeline-row">
                                            <time>{formatDate(event.at)}</time>
                                            <div><strong>{event.from || "-"}</strong><FaArrowRightArrowLeft /><strong>{event.to || "-"}</strong></div>
                                            <small>S{event.server ?? "-"}</small>
                                        </div>
                                    ))}
                                </div>
                            ) : <p className="player-detail-empty">{t("playerDetail.noNameHistory")}</p>}
                        </section>

                        <section className="player-detail-panel">
                            <header><FaServer /><div><span>SERVER HISTORY</span><h3>{t("playerDetail.serverHistory")}</h3></div><strong>{movementHistory.length}</strong></header>
                            {movementHistory.length ? (
                                <div className="player-detail-timeline">
                                    {movementHistory.map((event, index) => (
                                        <div key={`${event.at}-${index}`} className="player-detail-timeline-row">
                                            <time>{formatDate(event.at)}</time>
                                            <div><strong>S{event.fromServer ?? "-"}</strong><FaArrowRightArrowLeft /><strong>S{event.toServer ?? "-"}</strong></div>
                                            <small>{event.nickname || "-"}</small>
                                        </div>
                                    ))}
                                </div>
                            ) : <p className="player-detail-empty">{t("playerDetail.noServerHistory")}</p>}
                        </section>
                    </div>

                </div>
            )}

            {!player && detailState === "idle" && (
                <section className="player-detail-placeholder">
                    <FaShieldHalved />
                    <h2>{t("playerDetail.emptyTitle")}</h2>
                    <p>{t("playerDetail.emptyDescription")}</p>
                </section>
            )}
        </article>
    );
}
