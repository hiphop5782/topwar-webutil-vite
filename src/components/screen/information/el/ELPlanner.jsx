import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import mapUrl from "@src/assets/images/el-map.jpg";

const width = 1664, height = 2380, limit = 2000;
const colors = { fort: "#1745ae", ps: "#ac3900" };
// Expedition HQ spans about 176 × 128 px on the original map, rendered at 1/4 scale.
// Estimated from the EL-4369 map: PS spans ~24 px across vs ~36 px for a fort.
const areaScale = { fort: 1, ps: 2 / 3 };

function overlaps(a, b) {
    return Math.abs(a.x - b.x) * width / 22 + Math.abs(a.y - b.y) * height / 16 < areaScale[a.type] + areaScale[b.type] - 1e-8;
}

function parsePlan(data) {
    if (data.format !== "el-plan-v1" || !Array.isArray(data.points) || data.points.length > limit) throw new Error();
    return data.points.map(({ type, x, y }) => {
        if (!["fort", "ps"].includes(type) || ![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) throw new Error();
        return { type, x, y };
    });
}

function download(blob, extension) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "EL-plan." + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function draw(ctx, points, selected = -1) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    points.forEach(({ type, x, y }, index) => {
        const cx = x * width, cy = y * height;
        const scale = areaScale[type];
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(22, 0);
        ctx.lineTo(0, 16);
        ctx.lineTo(-22, 0);
        ctx.closePath();
        ctx.fillStyle = colors[type] + "dc";
        ctx.fill();
        ctx.strokeStyle = selected === index ? "#ffed00" : "white";
        ctx.lineWidth = selected === index ? 3 : 1.5;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.fillStyle = "white";
        ctx.font = type === "fort" ? "bold 18px sans-serif" : "bold 15px sans-serif";
        ctx.fillText(type === "fort" ? "F" : "PS", 0, 1);
        ctx.restore();
    });
}

export default function ELPlanner() {
    const { t } = useTranslation("viewer", { keyPrefix: "elPlanner" });
    const map = useRef(null), overlay = useRef(null), input = useRef(null);
    const [status, setStatus] = useState("loading");
    const [history, setHistory] = useState([[]]);
    const [mode, setMode] = useState("fort");
    const [selected, setSelected] = useState(-1);
    const [zoom, setZoom] = useState(1);
    const [error, setError] = useState("");
    const points = history.at(-1);
    const forts = points.filter(p => p.type === "fort").length;

    useEffect(() => {
        const ctx = overlay.current.getContext("2d");
        ctx.clearRect(0, 0, width, height);
        draw(ctx, points, selected);
    }, [points, selected]);

    function resetSelection() {
        setSelected(-1);
        setError("");
    }

    function commit(next) {
        setHistory(previous => [...previous.slice(-50), next]);
        resetSelection();
    }

    function place(event) {
        if (status !== "ready") return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
        const distance = p => Math.hypot((p.x - x) * width, (p.y - y) * height);
        const nearest = points.reduce((best, p, i) => distance(p) < (best < 0 ? Math.max(36, 14 * width / rect.width) : distance(points[best])) ? i : best, -1);
        if (mode === "erase") {
            if (nearest >= 0) commit(points.filter((_, i) => i !== nearest));
            return;
        }
        if (mode === "move" && selected < 0) return setSelected(nearest);
        const candidate = { type: selected >= 0 ? points[selected].type : mode, x, y };
        if (points.some((p, i) => i !== selected && overlaps(p, candidate))) return;
        if (selected >= 0) commit(points.map((p, i) => i === selected ? { ...p, x, y } : p));
        else if (points.length >= limit) setError("limit");
        else commit([...points, candidate]);
    }

    async function load(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        try {
            if (file.size > 1000000) throw new Error();
            commit(parsePlan(JSON.parse(await file.text())));
        } catch {
            setError("invalid");
        }
    }

    function exportPng() {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height + 76;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#101e35";
        ctx.fillRect(0, 0, width, 76);
        ctx.fillStyle = "white";
        ctx.font = "bold 32px sans-serif";
        ctx.fillText(`EL   /   ${t("title")}      F · ${t("fort")}  ${forts}      PS · ${t("ps")}  ${points.length - forts}`, 32, 49);
        ctx.translate(0, 76);
        ctx.drawImage(map.current, 0, 0, width, height);
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
        draw(ctx, points);
        canvas.toBlob(blob => blob && download(blob, "png"));
    }

    return (
        <section aria-label={t("title")}>
            <div className="d-flex flex-wrap gap-2 mb-2">
                {["fort", "ps", "move", "erase"].map(tool => (
                    <button key={tool} className={mode === tool ? "btn btn-dark" : "btn btn-outline-secondary"} aria-pressed={mode === tool} onClick={() => { resetSelection(); setMode(tool); }}>
                        {colors[tool] && <span className="badge me-1" style={{ background: colors[tool] }}>{tool === "fort" ? "F" : "PS"}</span>}
                        {t(tool)} {tool === "fort" ? forts : tool === "ps" ? points.length - forts : ""}
                    </button>
                ))}
                <button className="btn btn-outline-secondary" disabled={history.length === 1} onClick={() => { resetSelection(); setHistory(history.slice(0, -1)); }}>{t("undo")}</button>
                <button className="btn btn-outline-danger" disabled={!points.length} onClick={() => commit([])}>{t("clear")}</button>
                <select className="form-select w-auto" aria-label={t("zoom")} value={zoom} onChange={e => setZoom(Number(e.target.value))}>
                    {[1, 1.5, 2, 3, 4].map(n => <option key={n} value={n}>{n * 100}%</option>)}
                </select>
            </div>
            <div className="d-flex flex-wrap gap-2 mb-2">
                <input hidden ref={input} type="file" accept=".json,application/json" onChange={load} />
                <button className="btn btn-outline-primary" onClick={() => input.current.click()}>{t("load")}</button>
                <button className="btn btn-outline-primary" onClick={() => download(new Blob([JSON.stringify({ format: "el-plan-v1", points })], { type: "application/json" }), "json")}>{t("json")}</button>
                <button className="btn btn-primary" disabled={status !== "ready"} onClick={exportPng}>{t("png")}</button>
            </div>
            <p className="small mb-2" role="status">{t(selected < 0 ? "help" : "destination")}</p>
            {(error || status === "failed") && <p role="alert" className="text-danger">{t(error || "failed")}</p>}
            <div className="overflow-auto rounded" style={{ maxHeight: "70vh" }}>
                <div className="position-relative" style={{ width: zoom * 100 + "%", aspectRatio: width / height }}>
                    <img ref={map} className="w-100 d-block" src={mapUrl} alt="EL" draggable={false} onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />
                    <canvas ref={overlay} className="position-absolute top-0 start-0 w-100" width={width} height={height} onClick={place} style={{ cursor: "crosshair" }} />
                </div>
            </div>
        </section>
    );
}
