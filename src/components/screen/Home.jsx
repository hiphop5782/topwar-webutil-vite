import { useTranslation } from "react-i18next";
import { useEffect, useLayoutEffect, useState } from "react";

import ResearchHub from './post/ResearchHub';
import { loadHomeStatistics, loadInvestigatedHomeStatistics } from "@src/services/topwarDataRepository";

import "./Home.css";
import SEO from "../template/SEO";
import LanguageRouterLink from "../template/LanguageRouterLink";
import ThiefHeatmapCard from "./home/ThiefHeatmapCard";
import EggMoneyDiscountBanner from "@src/components/shopping/EggMoneyDiscountBanner";

const SHOW_EGG_MONEY_DISCOUNT = false;

const EMPTY_STATISTICS = Object.freeze({
    generatedAt: null,
    snapshotAt: null,
    server: {},
    player: {},
    power: {},
    changes: {},
    realPower: {},
    kartz: null,
});

function Home() {

    const { t, i18n } = useTranslation("viewer");
    const [statistics, setStatistics] = useState(EMPTY_STATISTICS);
    const [statisticsState, setStatisticsState] = useState("loading");
    const [playerCountState, setPlayerCountState] = useState("loading");

    useLayoutEffect(() => {
        document.documentElement.dataset.homeStatisticsReady = "false";

        return () => {
            delete document.documentElement.dataset.homeStatisticsReady;
        };
    }, []);

    useEffect(() => {
        let mounted = true;
        const building = window.__PRERENDER_INJECTED?.building === true;
        const timeout = setTimeout(() => {
            if (!mounted) return;
            setStatisticsState(state => state === "loading" ? "error" : state);
            // A slow request can still succeed. Only unmounting discards its result.
            setPlayerCountState(state => state === "loading" ? "delayed" : state);
        }, 15000);

        loadHomeStatistics()
            .then(async (baseStatistics) => {
                if (!baseStatistics || typeof baseStatistics !== "object") {
                    throw new Error("Invalid home statistics");
                }
                if (!mounted) return;
                setStatistics(baseStatistics);
                setStatisticsState("success");

                // Full-server aggregation is interactive enrichment, not a build prerequisite.
                if (building) {
                    setPlayerCountState("deferred");
                    return;
                }

                try {
                    // topwar-json precomputes this (generated/homeStatistics.json "investigated"); summing every
                    // season server's realpower file here (500+ requests, 13MB) is only the fallback until it is present.
                    const data = baseStatistics.investigated ?? await loadInvestigatedHomeStatistics();
                    if (!mounted) return;
                    setStatistics({
                        ...baseStatistics,
                        snapshotAt: data.snapshotAt || baseStatistics.snapshotAt,
                        player: data.player,
                        power: data.power,
                        realPower: data.realPower,
                    });
                    setPlayerCountState("success");
                } catch (error) {
                    console.error("Failed to load investigated home statistics", error);
                    if (mounted) setPlayerCountState("error");
                }
            })
            .catch((error) => {
                console.error("Failed to load home statistics", error);
                if (mounted) {
                    setStatistics(EMPTY_STATISTICS);
                    setStatisticsState("error");
                    setPlayerCountState("error");
                }
            });

        return () => {
            mounted = false;
            clearTimeout(timeout);
        };
    }, []);

    useEffect(() => {
        if (statisticsState === "loading" || playerCountState === "loading") {
            return;
        }

        const frameId = window.requestAnimationFrame(() => {
            document.documentElement.dataset.homeStatisticsReady = "true";
            document.dispatchEvent(
                new Event("home-statistics-ready")
            );
        });

        return () => {
            window.cancelAnimationFrame(frameId);
        };
    }, [statisticsState, playerCountState]);

    const {
        generatedAt,
        snapshotAt,
        server = {},
        player = {},
        power = {},
        changes = {},
        realPower = {},
        kartz = null,
    } = statistics;


    const activity =
        player.activity ?? {};

    const hasPlayerStatistics = playerCountState === "success";
    const playerStatisticsPending = playerCountState === "loading" || playerCountState === "delayed";


    const localeMap = {
        ko: "ko-KR",
        ja: "ja-JP",
        en: "en-US",
    };


    const locale =
        localeMap[i18n.resolvedLanguage]
        ?? "en-US";


    const numberFormatter =
        new Intl.NumberFormat(locale);


    const formatNumber = value => {

        if (statisticsState === "loading") {
            return "…";
        }

        if (
            value === null ||
            value === undefined
        ) {
            return "-";
        }

        return numberFormatter.format(
            Math.round(value)
        );
    };


    const formatRate = value => {

        if (statisticsState === "loading") {
            return "…";
        }

        if (
            value === null ||
            value === undefined
        ) {
            return "-";
        }

        return `${Number(value).toFixed(1)}%`;
    };


    const formatDecimal = value => {

        if (statisticsState === "loading") {
            return "…";
        }

        if (value === null || value === undefined) {
            return "-";
        }

        return new Intl.NumberFormat(
            locale,
            {
                maximumFractionDigits: 1,
            }
        ).format(Number(value));
    };


    const formatPower = value => {

        if (statisticsState === "loading") {
            return "…";
        }

        if (
            value === null ||
            value === undefined
        ) {
            return "-";
        }

        if (value >= 1_000_000_000) {
            return `${(value / 1_000_000_000).toFixed(1)}B`;
        }

        if (value >= 1_000_000) {
            return `${(value / 1_000_000).toFixed(1)}M`;
        }

        if (value >= 1_000) {
            return `${(value / 1_000).toFixed(1)}K`;
        }

        return formatNumber(value);
    };


    const formatDateTime = value => {

        if (statisticsState === "loading") {
            return "…";
        }

        if (!value) {
            return "-";
        }

        return new Intl.DateTimeFormat(
            locale,
            {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
            }
        ).format(
            new Date(value)
        );
    };


    const serverGrades = [
        {
            key: "VERY_ACTIVE",
            label: t("home.serverActivity.veryActive"),
            className: "very-active",
        },
        {
            key: "ACTIVE",
            label: t("home.serverActivity.active"),
            className: "active",
        },
        {
            key: "NORMAL",
            label: t("home.serverActivity.normal"),
            className: "normal",
        },
        {
            key: "QUIET",
            label: t("home.serverActivity.quiet"),
            className: "quiet",
        },
        {
            key: "DEAD",
            label: t("home.serverActivity.dead"),
            className: "dead",
        },
    ];

    return (<>
        <SEO title={t("seo:home.title")}/>

        <main
            className={`home-dashboard ${
                statisticsState === "loading" ? "is-loading" : ""
            } ${playerCountState === "loading" ? "is-investigated-loading" : ""}`}
            aria-busy={statisticsState === "loading" || playerCountState === "loading"}
        >

            {/* ========================================
                HERO
            ======================================== */}

            <section className="home-hero">

                <div className="home-hero-content">

                    <div className="home-hero-label">
                        {t("home.hero.eyebrow")}
                    </div>

                    <h1>
                        {t("home.hero.title")}
                    </h1>

                    <p>
                        {t("home.hero.description")}
                    </p>


                    <div className="d-flex flex-wrap gap-2 mb-4">
                        <LanguageRouterLink to="/information/data/overall" className="btn btn-light">{t("TopwarDataViewer.btn-overall")}</LanguageRouterLink>
                        <LanguageRouterLink to="/information/data/servers" className="btn btn-outline-light">{t("serverDirectory.title")}</LanguageRouterLink>
                        <LanguageRouterLink to="/about" className="btn btn-outline-light">{t("home.research.method")}</LanguageRouterLink>
                    </div>


                </div>

            </section>

            {SHOW_EGG_MONEY_DISCOUNT && i18n.resolvedLanguage === "ko" && <EggMoneyDiscountBanner />}


            <div className="home-intro-grid">
                <section className="home-data-shortcuts" aria-labelledby="home-data-shortcuts-title">
                    <h2 id="home-data-shortcuts-title">{t("menu:info.sub.data")}</h2>
                    <div className="home-data-shortcuts__links">
                        {[['overall', 'TopwarDataViewer.btn-overall'], ['servers', 'serverDirectory.title'], ['troops', 'TopwarDataViewer.btn-troops'], ['realpower', 'TopwarDataViewer.btn-realpower']].map(([path, label]) => <LanguageRouterLink key={path} to={`/information/data/${path}`}><span>{t(label)}</span><span aria-hidden="true">↗</span></LanguageRouterLink>)}
                    </div>
                </section>
                <ThiefHeatmapCard />
            </div>

            {statisticsState === "error" && <p role="status" className="alert alert-warning">{t("home.research.unavailable")}</p>}
            {statisticsState === "success" && <>
            <p className="small text-secondary">{t("home.hero.dataAsOf")} {formatDateTime(snapshotAt)}</p>
            {!hasPlayerStatistics && (
                <div className="alert alert-info home-statistics-status" role="status">
                    <p className="mb-2">{t(`home.research.statistics${
                        playerCountState === "deferred" ? "Deferred"
                            : playerCountState === "error" ? "Unavailable"
                                : playerCountState === "delayed" ? "Delayed" : "Loading"
                    }`)}</p>
                    {!playerStatisticsPending && <LanguageRouterLink to="/information/data/overall?minLevel=80">
                        {t("home.research.viewPlayerData")}
                    </LanguageRouterLink>}
                </div>
            )}
            {/* ========================================
                KPI
            ======================================== */}

            <section className="dashboard-section">

                <div className="dashboard-kpi-grid">

                    <KpiCard
                        to="/information/data/servers"
                        title={t("home.kpi.server.title")}
                        value={formatNumber(server.count)}
                        description={
                            t(
                                "home.kpi.server.change7d",
                                {
                                    count:
                                        formatSignedNumber(
                                            server.change7d
                                        ),
                                }
                            )
                        }
                    />


                    {hasPlayerStatistics && <>
                    <KpiCard
                        to="/information/data/overall?minLevel=80"
                        title={t("home.kpi.player.title")}
                        value={formatNumber(player.tracked)}
                        description={
                            t("home.kpi.player.description")
                        }
                    />


                    <KpiCard
                        to="/information/data"
                        title={t("home.kpi.active24h.title")}
                        value={
                            formatNumber(
                                activity.within1d
                            )
                        }
                        description={
                            formatRate(
                                activity.within1dRate
                            )
                        }
                        accent="success"
                    />


                    <KpiCard
                        to="/information/data"
                        title={t("home.kpi.online.title")}
                        value={formatNumber(player.online)}
                        description={
                            formatRate(
                                player.onlineRate
                            )
                        }
                        accent="primary"
                    />
                    </>}

                </div>

            </section>



            {/* ========================================
                PLAYER ACTIVITY / SERVER ACTIVITY
            ======================================== */}

            {hasPlayerStatistics && <>
            <section className="dashboard-section">

                <div className="row g-4">

                    <div className="col-lg-7">

                        <DashboardPanel
                            to="/information/data"
                            title={t("home.activity.title")}
                            description={
                                t("home.activity.description")
                            }
                        >

                            <ActivityProgress
                                label={t("home.activity.within1d")}
                                value={activity.within1d}
                                rate={activity.within1dRate}
                                formatNumber={formatNumber}
                                formatRate={formatRate}
                            />

                            <ActivityProgress
                                label={t("home.activity.within3d")}
                                value={activity.within3d}
                                rate={activity.within3dRate}
                                formatNumber={formatNumber}
                                formatRate={formatRate}
                            />

                            <ActivityProgress
                                label={t("home.activity.within7d")}
                                value={activity.within7d}
                                rate={activity.within7dRate}
                                formatNumber={formatNumber}
                                formatRate={formatRate}
                            />

                            <ActivityProgress
                                label={t("home.activity.within14d")}
                                value={activity.within14d}
                                rate={activity.within14dRate}
                                formatNumber={formatNumber}
                                formatRate={formatRate}
                            />

                            <ActivityProgress
                                label={t("home.activity.within30d")}
                                value={activity.within30d}
                                rate={activity.within30dRate}
                                formatNumber={formatNumber}
                                formatRate={formatRate}
                            />

                        </DashboardPanel>

                    </div>


                    <div className="col-lg-5">

                        <DashboardPanel
                            to="/information/data/realpower"
                            title={t(
                                "home.serverActivity.title"
                            )}
                            description={
                                t(
                                    "home.serverActivity.description",
                                    {
                                        count:
                                            formatNumber(
                                                realPower
                                                    .analyzedServers
                                            ),
                                    }
                                )
                            }
                        >

                            <div className="server-grade-list">

                                {serverGrades.map(item => {

                                    const count =
                                        realPower
                                            .activityGrades
                                            ?.[item.key]
                                        ?? 0;


                                    const rate =
                                        realPower
                                            .analyzedServers
                                        ? (
                                            count /
                                            realPower
                                                .analyzedServers
                                            * 100
                                        )
                                        : 0;


                                    return (
                                        <ServerGrade
                                            key={item.key}
                                            label={item.label}
                                            count={count}
                                            rate={rate}
                                            className={
                                                item.className
                                            }
                                            formatNumber={
                                                formatNumber
                                            }
                                        />
                                    );

                                })}

                            </div>

                        </DashboardPanel>

                    </div>

                </div>

            </section>



            {/* ========================================
                POWER / PLAYER DATA
            ======================================== */}

            <section className="dashboard-section">

                <div className="row g-4">

                    <div className="col-lg-8">

                        <DashboardPanel
                            to="/information/data"
                            title={t("home.power.title")}
                            description={
                                t("home.power.description")
                            }
                        >

                            <div className="power-grid">

                                <PowerCard
                                    label={t("home.power.average")}
                                    value={
                                        formatPower(
                                            power.average
                                        )
                                    }
                                />

                                <PowerCard
                                    label={t("home.power.median")}
                                    value={
                                        formatPower(
                                            power.median
                                        )
                                    }
                                />

                                <PowerCard
                                    label={t("home.power.top10")}
                                    value={
                                        formatPower(
                                            power
                                                .top10Threshold
                                        )
                                    }
                                />

                                <PowerCard
                                    label={t("home.power.top5")}
                                    value={
                                        formatPower(
                                            power
                                                .top5Threshold
                                        )
                                    }
                                />

                                <PowerCard
                                    label={t("home.power.top1")}
                                    value={
                                        formatPower(
                                            power
                                                .top1Threshold
                                        )
                                    }
                                    highlight
                                />

                                <PowerCard
                                    label={t("home.power.max")}
                                    value={
                                        formatPower(
                                            power.max
                                        )
                                    }
                                    highlight
                                />

                            </div>

                        </DashboardPanel>

                    </div>


                    <div className="col-lg-4">

                        <DashboardPanel
                            to="/information/data"
                            title={
                                t(
                                    "home.playerComposition.title"
                                )
                            }
                            description={t("home.playerComposition.description")}
                        >

                            <MetricRow
                                label={
                                    t(
                                        "home.playerComposition.level100"
                                    )
                                }
                                value={
                                    formatNumber(
                                        player.level100
                                    )
                                }
                                detail={
                                    formatRate(
                                        player.level100Rate
                                    )
                                }
                            />

                            <MetricRow
                                label={
                                    t(
                                        "home.playerComposition.allianceJoined"
                                    )
                                }
                                value={
                                    formatNumber(
                                        player.allianceJoined
                                    )
                                }
                                detail={
                                    formatRate(
                                        player
                                            .allianceJoinedRate
                                    )
                                }
                            />

                            <MetricRow
                                label={
                                    t(
                                        "home.playerComposition.uniqueUid"
                                    )
                                }
                                value={
                                    formatNumber(
                                        player.unique
                                    )
                                }
                            />

                            <MetricRow
                                label={
                                    t(
                                        "home.playerComposition.duplicate"
                                    )
                                }
                                value={
                                    formatNumber(
                                        Math.max(
                                            0,
                                            (player.tracked ?? 0) -
                                            (player.unique ?? 0)
                                        )
                                    )
                                }
                            />

                        </DashboardPanel>

                    </div>

                </div>

            </section>



            {/* ========================================
                KARTZ
            ======================================== */}

            </>}

            {kartz && (
                <section className="dashboard-section">

                    <DashboardPanel
                        to="/information/kartz/rank"
                        title={t("home.kartz.title")}
                        description={
                            t(
                                "home.kartz.description",
                                {
                                    month: kartz.month ?? "-",
                                    date: formatDateTime(
                                        kartz.recordedAt
                                    ),
                                }
                            )
                        }
                    >

                        <div className="kartz-overview">

                            <div className="kartz-leaders">

                                <article className="kartz-leader-card is-player">
                                    <span>{t("home.kartz.topPlayer")}</span>
                                    <strong>
                                        {kartz.topPlayer?.nickname || "-"}
                                    </strong>
                                    <div>
                                        <b>S{kartz.topPlayer?.server ?? "-"}</b>
                                        <small>
                                            {t("home.kartz.round", {
                                                value:
                                                    kartz.topPlayer?.round
                                                    ?? "-",
                                            })}
                                        </small>
                                    </div>
                                </article>

                                <article className="kartz-leader-card is-alliance">
                                    <span>{t("home.kartz.topAlliance")}</span>
                                    <strong>
                                        {kartz.topAlliance?.tag
                                            ? `[${kartz.topAlliance.tag}] `
                                            : ""}
                                        {kartz.topAlliance?.name || "-"}
                                    </strong>
                                    <div>
                                        <b>S{kartz.topAlliance?.server ?? "-"}</b>
                                        <small>
                                            {t("home.kartz.score", {
                                                value: formatNumber(
                                                    kartz.topAlliance?.score
                                                ),
                                            })}
                                        </small>
                                    </div>
                                </article>

                            </div>

                            <div className="kartz-metrics">

                                <KartzMetric
                                    label={t("home.kartz.topServer")}
                                    value={`S${kartz.topServer?.server ?? "-"}`}
                                    detail={t("home.kartz.top500Players", {
                                        count: formatNumber(
                                            kartz.topServer?.playerCount
                                        ),
                                    })}
                                    wide
                                />

                                <KartzMetric
                                    label={t("home.kartz.cutoff")}
                                    value={t("home.kartz.round", {
                                        value:
                                            kartz.cutoff?.round
                                            ?? "-",
                                    })}
                                    detail={t("home.kartz.cutoffDetail", {
                                        rank: formatNumber(
                                            kartz.cutoff?.rank
                                        ),
                                        damage:
                                            kartz.cutoff?.damage
                                            ?? "-",
                                    })}
                                />

                                <KartzMetric
                                    label={t("home.kartz.averageRound")}
                                    value={formatDecimal(kartz.averageRound)}
                                />

                                <KartzMetric
                                    label={t("home.kartz.playerCount")}
                                    value={formatNumber(kartz.playerCount)}
                                />

                                <KartzMetric
                                    label={t("home.kartz.allianceCount")}
                                    value={formatNumber(kartz.allianceCount)}
                                />

                            </div>

                        </div>

                    </DashboardPanel>

                </section>
            )}



            {/* ========================================
                DETECTED CHANGES / SERVER TREND
            ======================================== */}

            <section className="dashboard-section">

                <div className="row g-4">

                    <div className="col-lg-5">

                        <DashboardPanel
                            title={t("home.changes.title")}
                            description={
                                t("home.changes.description")
                            }
                        >

                            <ChangeItem
                                to="/information/data/move"
                                title={
                                    t("home.changes.movement")
                                }
                                value={
                                    changes
                                        .movement
                                        ?.count
                                }
                                date={
                                    changes
                                        .movement
                                        ?.date
                                }
                                formatNumber={
                                    formatNumber
                                }
                            />

                            <ChangeItem
                                to="/information/data/nickname"
                                title={
                                    t("home.changes.nickname")
                                }
                                value={
                                    changes
                                        .nickname
                                        ?.count
                                }
                                date={
                                    changes
                                        .nickname
                                        ?.date
                                }
                                formatNumber={
                                    formatNumber
                                }
                            />

                        </DashboardPanel>

                    </div>


                    <div className="col-lg-7">

                        <DashboardPanel
                            to="/information/data/servers"
                            title={
                                t("home.serverTrend.title")
                            }
                            description={
                                t(
                                    "home.serverTrend.description"
                                )
                            }
                        >

                            <div className="server-change-grid">

                                <ServerChange
                                    label={
                                        t(
                                            "home.serverTrend.previousDay"
                                        )
                                    }
                                    value={
                                        server.change1d
                                    }
                                />

                                <ServerChange
                                    label={
                                        t(
                                            "home.serverTrend.sevenDays"
                                        )
                                    }
                                    value={
                                        server.change7d
                                    }
                                />

                                <ServerChange
                                    label={
                                        t(
                                            "home.serverTrend.thirtyDays"
                                        )
                                    }
                                    value={
                                        server.change30d
                                    }
                                />

                            </div>

                        </DashboardPanel>

                    </div>

                </div>

            </section>



            </>}

            {/* ========================================
                NOTICE
            ======================================== */}

            <ResearchHub compact />
            <footer className="dashboard-footer">

                <div>
                    {t("home.notice")}
                </div>

                <div>
                    {t("home.hero.generatedAt")}
                    {" "}
                    {formatDateTime(generatedAt)}
                </div>

            </footer>

        </main>
    </>);
}



function KartzMetric({
    label,
    value,
    detail,
    wide = false,
}) {

    return (
        <div className={`kartz-metric ${wide ? "is-wide" : ""}`}>
            <span>{label}</span>
            <strong>{value}</strong>
            {detail && <small>{detail}</small>}
        </div>
    );
}



function KpiCard({
    to,
    title,
    value,
    description,
    accent = "",
}) {

    const content = (
        <div
            className={
                `dashboard-kpi ${accent}`
            }
        >

            <div className="kpi-title">
                {title}
            </div>

            <div className="kpi-value">
                {value}
            </div>

            <div className="kpi-description">
                {description}
            </div>

        </div>
    );

    return to ? (
        <LanguageRouterLink className="dashboard-link dashboard-link-fill" to={to}>
            {content}
        </LanguageRouterLink>
    ) : content;
}



function DashboardPanel({
    to,
    title,
    description,
    children,
}) {

    const content = (
        <div className="dashboard-panel">

            <div className="dashboard-panel-header">

                <h2>
                    {title}
                </h2>

                {description && (
                    <p>
                        {description}
                    </p>
                )}

            </div>

            {children}

        </div>
    );

    return to ? (
        <LanguageRouterLink className="dashboard-link dashboard-link-fill" to={to}>
            {content}
        </LanguageRouterLink>
    ) : content;
}



function ActivityProgress({
    label,
    value,
    rate,
    formatNumber,
    formatRate,
}) {

    const safeRate =
        Math.min(
            100,
            Math.max(
                0,
                Number(rate ?? 0)
            )
        );


    return (
        <div className="activity-progress">

            <div className="activity-progress-header">

                <strong>
                    {label}
                </strong>

                <span>

                    {formatNumber(value)}

                    <b>
                        {formatRate(rate)}
                    </b>

                </span>

            </div>


            <div className="activity-progress-track">

                <div
                    className="activity-progress-bar"
                    style={{
                        width: `${safeRate}%`,
                    }}
                />

            </div>

        </div>
    );
}



function ServerGrade({
    label,
    count,
    rate,
    className,
    formatNumber,
}) {

    return (
        <div className="server-grade">

            <div className="server-grade-header">

                <span>

                    <i
                        className={
                            `grade-dot ${className}`
                        }
                    />

                    {label}

                </span>

                <strong>
                    {formatNumber(count)}
                </strong>

            </div>


            <div className="grade-progress">

                <div
                    className={
                        `grade-progress-bar ${className}`
                    }
                    style={{
                        width: `${rate}%`,
                    }}
                />

            </div>

        </div>
    );
}



function PowerCard({
    label,
    value,
    highlight = false,
}) {

    return (
        <div
            className={
                `power-card ${
                    highlight
                        ? "highlight"
                        : ""
                }`
            }
        >

            <div>
                {label}
            </div>

            <strong>
                {value}
            </strong>

        </div>
    );
}



function MetricRow({
    label,
    value,
    detail,
}) {

    return (
        <div className="metric-row">

            <span>
                {label}
            </span>

            <div>

                <strong>
                    {value}
                </strong>

                {detail && (
                    <small>
                        {detail}
                    </small>
                )}

            </div>

        </div>
    );
}



function ChangeItem({
    to,
    title,
    value,
    date,
    formatNumber,
}) {

    const content = (
        <div className="change-item">

            <div>

                <strong>
                    {title}
                </strong>

                {date && (
                    <small>
                        {date}
                    </small>
                )}

            </div>

            <div className="change-value">

                {formatNumber(value)}

            </div>

        </div>
    );

    return to ? (
        <LanguageRouterLink className="dashboard-link" to={to}>
            {content}
        </LanguageRouterLink>
    ) : content;
}



function ServerChange({
    label,
    value,
}) {

    const className =
        value > 0
            ? "positive"
            : value < 0
                ? "negative"
                : "";


    return (
        <div className="server-change">

            <span>
                {label}
            </span>

            <strong className={className}>
                {formatSignedNumber(value)}
            </strong>

        </div>
    );
}



function formatSignedNumber(value) {

    if (value === null || value === undefined) {
        return "-";
    }

    const number =
        Number(value);

    if (number > 0) {
        return `+${number}`;
    }

    return String(number);
}


export default Home;
