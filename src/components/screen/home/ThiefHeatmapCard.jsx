import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import ServerMapImage from "@src/assets/images/map/servermap-realview.png";
import "./ThiefHeatmapCard.css";


/*
 * Thief landings fall almost evenly over the map, so a point heatmap only ever looked "spread everywhere".
 * This card states what the data shows instead: landings are counted per 100×100 zone and compared with a
 * purely random spread (see thiefHeatmap.worker.js). Only zones far from the random expectation are tinted.
 */
export default function ThiefHeatmapCard() {
    const { t, i18n } = useTranslation("viewer");
    const closeButtonRef = useRef(null);
    const previousFocusedElementRef = useRef(null);
    const [status, setStatus] = useState("loading");
    const [spread, setSpread] = useState(null);
    const [isExpanded, setIsExpanded] = useState(false);

    const locale = { ko: "ko-KR", ja: "ja-JP", en: "en-US" }[i18n.resolvedLanguage] ?? "en-US";
    const formatNumber = useCallback((value, digits = 0) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value), [locale]);

    useEffect(() => {
        if (typeof Worker === "undefined") {
            setStatus("error");
            return undefined;
        }

        const worker = new Worker(new URL("../../../workers/thiefHeatmap.worker.js", import.meta.url), { type: "module" });

        worker.onmessage = event => {
            const message = event.data;

            if (message?.type === "loaded") {
                setSpread(message);
                setStatus("success");
                return;
            }

            if (message?.type === "error") setStatus("error");
        };

        worker.onerror = () => setStatus("error");
        worker.postMessage({ type: "load" });

        return () => worker.terminate();
    }, []);

    useEffect(() => {
        if (!isExpanded) return undefined;

        const previousOverflow = document.body.style.overflow;
        const focusFrame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
        const handleKeyDown = event => {
            if (event.key === "Escape") setIsExpanded(false);
        };

        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.cancelAnimationFrame(focusFrame);
            window.removeEventListener("keydown", handleKeyDown);
            document.body.style.overflow = previousOverflow;
            previousFocusedElementRef.current?.focus?.();
        };
    }, [isExpanded]);

    const openExpandedMap = useCallback(() => {
        previousFocusedElementRef.current = document.activeElement;
        setIsExpanded(true);
    }, []);

    const closeExpandedMap = useCallback(() => setIsExpanded(false), []);

    const formattedEvents = formatNumber(spread?.totalEvents ?? 0);
    const updatedDate = spread?.updatedAt ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(spread.updatedAt)) : null;
    const view = { t, status, spread, formatNumber, formattedEvents, updatedDate };

    return (
        <>
            <aside className="home-thief-map-card" aria-labelledby="home-thief-map-title">
                <MapHeader id="home-thief-map-title" {...view} />
                <Verdict {...view} />
                <ZoneStage {...view} expandLabel={t("home.thiefMap.expand")} onOpen={openExpandedMap} />
                <MapFooter {...view} />
            </aside>

            {isExpanded && typeof document !== "undefined" && createPortal(
                <div className="home-thief-map-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeExpandedMap(); }}>
                    <section className="home-thief-map-modal" role="dialog" aria-modal="true" aria-labelledby="home-thief-map-modal-title">
                        <MapHeader id="home-thief-map-modal-title" {...view}>
                            <button ref={closeButtonRef} type="button" className="home-thief-map-modal-close" onClick={closeExpandedMap} aria-label={t("home.thiefMap.close")}>
                                <span aria-hidden="true">×</span>
                            </button>
                        </MapHeader>
                        <Verdict {...view} detailed />
                        <ZoneStage {...view} showCounts />
                        <MapFooter {...view} />
                    </section>
                </div>,
                document.body
            )}
        </>
    );
}


function MapHeader({ id, t, status, formattedEvents, children }) {
    return (
        <header className="home-thief-map-header">
            <div>
                <span>{t("home.thiefMap.eyebrow")}</span>
                <h2 id={id}>{t("home.thiefMap.title")}</h2>
            </div>

            <div className="home-thief-map-header-actions">
                {status === "success" && <strong title={t("home.thiefMap.events", { count: formattedEvents })}>{formattedEvents}</strong>}
                {children}
            </div>
        </header>
    );
}


function Verdict({ t, status, spread, formatNumber, detailed = false }) {
    if (status !== "success") return null;

    const { verdict, dispersion, randomLimit, highZones } = spread;

    return (
        <div className={`home-thief-map-verdict is-${verdict}`}>
            <strong>{t(`home.thiefMap.verdict.${verdict}.title`, { count: highZones.length })}</strong>
            <p>{t(`home.thiefMap.verdict.${verdict}.detail`)}</p>
            {detailed && dispersion !== null && <p className="home-thief-map-verdict-stat">{t("home.thiefMap.statLine", { index: formatNumber(dispersion, 2), limit: formatNumber(randomLimit, 2) })}</p>}
        </div>
    );
}


function ZoneStage({ t, status, spread, formatNumber, showCounts = false, expandLabel, onOpen }) {
    const Stage = onOpen ? "button" : "div";
    const high = new Set(spread?.highZones ?? []);
    const low = new Set(spread?.lowZones ?? []);

    return (
        <Stage
            className={`home-thief-map-stage${onOpen ? " home-thief-map-stage-trigger" : ""}`}
            {...(onOpen ? { type: "button", onClick: onOpen, title: expandLabel, "aria-label": expandLabel, "aria-haspopup": "dialog" } : {})}
        >
            <img src={ServerMapImage} alt={t("home.thiefMap.mapAlt")} draggable={false} />

            {status === "success" && (
                <div className="home-thief-map-zones" aria-hidden="true">
                    {spread.zones.map((count, index) => {
                        const column = index % spread.columns;
                        const row = Math.floor(index / spread.columns);
                        const { maxX, maxY } = spread.bounds;
                        const left = column * spread.zoneSize;
                        const top = row * spread.zoneSize;
                        // Zones are drawn in the same coordinate scale the map image uses (0..maxX, 0..maxY).
                        const style = { left: `${left / maxX * 100}%`, top: `${top / maxY * 100}%`, width: `${Math.min(spread.zoneSize, maxX - left) / maxX * 100}%`, height: `${Math.min(spread.zoneSize, maxY - top) / maxY * 100}%` };
                        const tone = high.has(index) ? " is-high" : low.has(index) ? " is-low" : "";
                        return <span key={index} className={`home-thief-map-zone${tone}`} style={style}>{showCounts && count > 0 ? formatNumber(count) : null}</span>;
                    })}
                </div>
            )}

            {status !== "success" && <span className="home-thief-map-status" role="status">{t(`home.thiefMap.${status}`)}</span>}

            {onOpen && (
                <span className="home-thief-map-expand-hint" aria-hidden="true">
                    <b>⛶</b>
                    {expandLabel}
                </span>
            )}
        </Stage>
    );
}


function MapFooter({ t, status, formattedEvents, updatedDate }) {
    if (status !== "success") return null;

    return (
        <footer className="home-thief-map-footer">
            <span className="home-thief-map-legend">
                <i className="is-high" aria-hidden="true" />{t("home.thiefMap.legendHigh")}
                <i className="is-low" aria-hidden="true" />{t("home.thiefMap.legendLow")}
            </span>
            <span>{updatedDate ? t("home.thiefMap.basis", { count: formattedEvents, date: updatedDate }) : t("home.thiefMap.events", { count: formattedEvents })}</span>
        </footer>
    );
}
