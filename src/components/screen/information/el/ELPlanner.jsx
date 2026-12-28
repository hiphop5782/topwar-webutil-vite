import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import mapUrl from "@src/assets/images/el-map.jpg";

const width = 1664, height = 2380, limit = 2000;
const zooms = [1, 1.5, 2, 3, 4];
const colors = { fort: "#1745ae", ps: "#ac3900" };
const presets = [colors.fort, colors.ps, "#c2185b", "#7b1fa2", "#00838f", "#2e7d32", "#f9a825", "#eeeeee", "#212121"];

// 밝은 색을 고르면 흰 글자가 안 보이므로 어두운 글자로 바꾼다.
function textColor(color) {
    const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? "#111111" : "#ffffff";
}
// 시설이 차지하는 칸 수. 한 변의 칸 수이며 둘 다 짝수라 중심은 항상 격자 교차점에 놓인다.
const cells = { fort: 10, ps: 6 };
// 지도에 인쇄된 10x10칸 건물 88개의 위치에서 구한 격자. 한 칸은 가로 tileX * 2, 세로 tileY * 2 px 마름모이고 originU/V는 교차점의 위상이다.
const tileX = 8.706 / 4, tileY = 6.312 / 4, originU = 0.4041, originV = 0.0815;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function snap(x, y) {
    // 반올림은 최대 반 칸 움직이므로 그만큼 안쪽으로 제한하면 중심이 지도를 벗어나지 않는다.
    const px = clamp(x * width, tileX, width - tileX) / tileX, py = clamp(y * height, tileY, height - tileY) / tileY;
    const u = Math.round((px + py) / 2 - originU) + originU, v = Math.round((px - py) / 2 - originV) + originV;
    return { x: (u + v) * tileX / width, y: (u - v) * tileY / height };
}

// 영역은 서로 겹쳐도 되고 중심이 같은 칸 위치인 경우만 막는다. 한 칸 떨어지면 이 거리는 2 이상이다.
function sameCenter(a, b) {
    return Math.abs(a.x - b.x) * width / tileX + Math.abs(a.y - b.y) * height / tileY < 1;
}

const nudges = [-2, -1, 0, 1, 2].flatMap(u => [-2, -1, 0, 1, 2].map(v => [u, v])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

// 칸 단위가 아니던 예전 계획은 가장 가까운 칸에 맞추고, 그 때문에 중심이 겹치면 2칸 안의 빈자리로 옮긴다. 빈자리가 없으면 그대로 둔다.
function alignPoints(points) {
    return points.reduce((placed, point) => {
        const base = snap(point.x, point.y);
        const spots = nudges.map(([u, v]) => ({ ...point, ...snap(base.x + (u + v) * tileX / width, base.y + (u - v) * tileY / height) }));
        placed.push(spots.find(spot => !placed.some(p => sameCenter(p, spot))) ?? spots[0]);
        return placed;
    }, []);
}

function parsePlan(data) {
    if (data.format !== "el-plan-v1" || !Array.isArray(data.points) || data.points.length > limit) throw new Error();
    return data.points.map(({ type, x, y, label = "", memo = "", color = colors[type] }) => {
        if (!["fort", "ps"].includes(type) || ![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) throw new Error();
        if (typeof label !== "string" || label.length > 8 || typeof memo !== "string" || memo.length > 500) throw new Error();
        if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error();
        return { type, x, y, label, memo, color };
    });
}

function download(blob, extension) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "EL-plan." + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function draw(ctx, points, selected = -1, blocked = false, grid = false) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    points.forEach(({ type, x, y, color }, index) => {
        const cx = x * width, cy = y * height;
        const size = cells[type], w = size * tileX, h = size * tileY;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(w, 0);
        ctx.lineTo(0, h);
        ctx.lineTo(-w, 0);
        ctx.closePath();
        ctx.fillStyle = blocked ? "#dc1010" : color + "a6";
        ctx.fill();
        ctx.strokeStyle = selected === index ? "#ffed00" : "white";
        ctx.lineWidth = selected === index ? 3 : 1.5;
        ctx.lineJoin = "round";
        ctx.stroke();
        if (grid) {
            ctx.beginPath();
            for (let i = 1; i < size; i++) {
                const shift = i / size;
                ctx.moveTo(-w * shift, h * (shift - 1));
                ctx.lineTo(w * (1 - shift), h * shift);
                ctx.moveTo(w * shift, h * (shift - 1));
                ctx.lineTo(w * (shift - 1), h * shift);
            }
            ctx.strokeStyle = (blocked ? "#ffffff" : textColor(color)) + "99";
            ctx.lineWidth = 0.5;
            ctx.stroke();
        }
        ctx.restore();
    });
    // 영역이 겹쳐도 글자가 가려지지 않도록 모든 영역을 그린 뒤에 쓴다.
    points.forEach(({ type, x, y, label, color }) => {
        ctx.save();
        ctx.translate(x * width, y * height);
        ctx.scale(cells[type] / 10, cells[type] / 10);
        ctx.fillStyle = blocked ? "white" : textColor(color);
        ctx.font = type === "fort" ? "bold 18px sans-serif" : "bold 15px sans-serif";
        ctx.fillText(blocked ? "×" : label?.trim() || (type === "fort" ? "F" : "PS"), 0, 1, 27);
        ctx.restore();
    });
}

export default function ELPlanner() {
    const { t } = useTranslation("viewer", { keyPrefix: "elPlanner" });
    const map = useRef(null), overlay = useRef(null), input = useRef(null);
    const ghost = useRef(null), editor = useRef(null), viewport = useRef(null);
    const [label, setLabel] = useState("");
    const [memo, setMemo] = useState("");
    const [palette, setPalette] = useState(colors);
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

    const resetSelection = useCallback(() => {
        ghost.current.hidden = true;
        setSelected(-1);
        setError("");
    }, []);

    const undo = useCallback(() => {
        resetSelection();
        setHistory(previous => previous.length > 1 ? previous.slice(0, -1) : previous);
    }, [resetSelection]);

    useEffect(() => {
        function handleUndo(event) {
            if (!event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.code !== "KeyZ") return;
            if (event.defaultPrevented || event.isComposing || editor.current?.open || event.target.isContentEditable || event.target.closest?.("input, textarea, select")) return;
            event.preventDefault();
            undo();
        }
        window.addEventListener("keydown", handleUndo);
        return () => window.removeEventListener("keydown", handleUndo);
    }, [undo]);

    function commit(next) {
        setHistory(previous => [...previous.slice(-50), next]);
        resetSelection();
    }

    function handleMap(event, preview) {
        const canvas = ghost.current;
        canvas.hidden = true;
        if (status !== "ready" || (preview && event.pointerType === "touch")) return;
        const rect = event.currentTarget.getBoundingClientRect();
        // 이동 이벤트는 소수 좌표, 클릭 이벤트는 내림한 정수 좌표를 주므로 맞춰야 미리보기와 배치가 같은 칸이 된다.
        const x = (Math.floor(event.clientX) - rect.left) / rect.width, y = (Math.floor(event.clientY) - rect.top) / rect.height;
        if (colors[mode] || (mode === "move" && selected >= 0)) {
            const spot = snap(x, y);
            const candidate = selected >= 0 ? { ...points[selected], ...spot } : { type: mode, ...spot, label, memo, color: palette[mode] };
            const full = selected < 0 && points.length >= limit;
            const blocked = full || points.some((p, i) => i !== selected && sameCenter(p, candidate));
            if (preview) {
                const ctx = canvas.getContext("2d");
                // 칸 선이 뭉개지지 않도록 화면에 보이는 크기 그대로의 해상도로 그린다.
                const ratio = Math.max(1, rect.width / width * window.devicePixelRatio);
                canvas.width = Math.round(48 * ratio);
                canvas.height = Math.round(36 * ratio);
                ctx.scale(canvas.width / 48, canvas.height / 36);
                draw(ctx, [{ ...candidate, x: 24 / width, y: 18 / height }], -1, blocked, true);
                canvas.style.left = spot.x * 100 + "%";
                canvas.style.top = spot.y * 100 + "%";
                canvas.hidden = false;
                return;
            }
            if (full) return setError("limit");
            if (blocked) return;
            commit(selected >= 0 ? points.map((p, i) => i === selected ? candidate : p) : [...points, candidate]);
            return;
        }
        if (preview) return;
        const distance = p => Math.hypot((p.x - x) * width, (p.y - y) * height);
        const nearest = points.reduce((best, p, i) => distance(p) < (best < 0 ? Math.max(36, 14 * width / rect.width) : distance(points[best])) ? i : best, -1);
        if (mode === "erase") {
            if (nearest >= 0) commit(points.filter((_, i) => i !== nearest));
            return;
        }
        setSelected(nearest);
        if (mode === "edit" && nearest >= 0) editor.current.showModal();
    }

    function changeZoom(step) {
        // 보고 있던 화면 가운데가 확대·축소 뒤에도 가운데에 오도록 스크롤을 맞춘다.
        const box = viewport.current;
        const x = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, y = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight;
        ghost.current.hidden = true;
        flushSync(() => setZoom(zooms[zooms.indexOf(zoom) + step]));
        box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2;
        box.scrollTop = y * box.scrollHeight - box.clientHeight / 2;
    }

    async function load(event) {
        const file = event.target.files[0];
        event.target.value = "";
        if (!file) return;
        try {
            if (file.size > 8000000) throw new Error();
            commit(alignPoints(parsePlan(JSON.parse(await file.text()))));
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
                {["fort", "ps", "edit", "move", "erase"].map(tool => (
                    <button key={tool} className={mode === tool ? "btn btn-dark" : "btn btn-outline-secondary"} aria-pressed={mode === tool} onClick={() => { resetSelection(); setMode(tool); }}>
                        {colors[tool] && <span className="badge me-1" style={{ background: palette[tool], color: textColor(palette[tool]) }}>{tool === "fort" ? "F" : "PS"}</span>}
                        {t(tool)} {tool === "fort" ? forts : tool === "ps" ? points.length - forts : ""}
                    </button>
                ))}
                <button className="btn btn-outline-secondary" disabled={history.length === 1} onClick={undo} aria-keyshortcuts="Control+Z">{t("undo")} (Ctrl+Z)</button>
                <button className="btn btn-outline-danger" disabled={!points.length} onClick={() => commit([])}>{t("clear")}</button>
            </div>
            <div className="d-flex flex-wrap gap-2 mb-2">
                <input hidden ref={input} type="file" accept=".json,application/json" onChange={load} />
                <button className="btn btn-outline-primary" onClick={() => input.current.click()}>{t("load")}</button>
                <button className="btn btn-outline-primary" onClick={() => download(new Blob([JSON.stringify({ format: "el-plan-v1", points })], { type: "application/json" }), "json")}>{t("json")}</button>
                <button className="btn btn-primary" disabled={status !== "ready"} onClick={exportPng}>{t("png")}</button>
            </div>
            <datalist id="el-planner-colors">{presets.map(color => <option key={color} value={color} />)}</datalist>
            {colors[mode] && <div className="d-flex gap-2 mb-2">
                <label>{t("color")}<input className="form-control form-control-color" type="color" list="el-planner-colors" value={palette[mode]} onChange={e => setPalette({ ...palette, [mode]: e.target.value })} /></label>
                <label>{t("label")}<input className="form-control" maxLength={8} placeholder={mode === "fort" ? "F" : "PS"} value={label} onChange={e => setLabel(e.target.value)} /></label>
                <label className="flex-grow-1">{t("memo")}<textarea className="form-control" rows={1} maxLength={500} value={memo} onChange={e => setMemo(e.target.value)} /></label>
            </div>}
            <dialog ref={editor} className="rounded border-0 shadow" onClose={resetSelection}>
                {mode === "edit" && selected >= 0 && <form method="dialog" onSubmit={e => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    editor.current.close();
                    commit(points.map((p, i) => i === selected ? { ...p, label: data.get("label"), memo: data.get("memo"), color: data.get("color") } : p));
                }}>
                    <h5>{t(points[selected].type)}</h5>
                    <label className="d-block mb-2">{t("label")}<input className="form-control" name="label" maxLength={8} defaultValue={points[selected].label} /></label>
                    <label className="d-block mb-2">{t("color")}<input className="form-control form-control-color" type="color" list="el-planner-colors" name="color" defaultValue={points[selected].color} /></label>
                    <label className="d-block mb-3">{t("memo")}<textarea className="form-control" name="memo" rows={5} cols={36} maxLength={500} defaultValue={points[selected].memo} /></label>
                    <button type="button" className="btn btn-outline-secondary me-2" onClick={() => editor.current.close()}>{t("cancel")}</button>
                    <button className="btn btn-primary">{t("save")}</button>
                </form>}
            </dialog>
            <p className="small mb-2" role="status">{t(mode === "edit" ? "editHelp" : selected < 0 ? "help" : "destination")}</p>
            {(error || status === "failed") && <p role="alert" className="text-danger">{t(error || "failed")}</p>}
            <div className="position-relative">
                <div ref={viewport} className="overflow-auto rounded" style={{ maxHeight: "70vh" }}>
                    <div className="position-relative overflow-hidden" style={{ width: zoom * 100 + "%", aspectRatio: width / height }}>
                        <img ref={map} className="w-100 d-block" src={mapUrl} alt="EL" draggable={false} onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />
                        <canvas ref={overlay} className="position-absolute top-0 start-0 w-100" width={width} height={height} onClick={e => handleMap(e, false)} onPointerMove={e => handleMap(e, true)} onPointerLeave={() => { ghost.current.hidden = true; }} style={{ cursor: "crosshair" }} />
                        <canvas hidden aria-hidden="true" ref={ghost} width={48} height={36} className="position-absolute" style={{ width: 4800 / width + "%", aspectRatio: "4 / 3", transform: "translate(-50%, -50%)", pointerEvents: "none", opacity: 0.8 }} />
                    </div>
                </div>
                <div className="btn-group-vertical position-absolute top-0 end-0 mt-2 me-4 shadow" role="group" aria-label={t("zoom")}>
                    <button type="button" className="btn btn-light border fs-5 fw-bold lh-1 py-2" aria-label={t("zoomIn")} title={t("zoomIn")} disabled={zoom === zooms.at(-1)} onClick={() => changeZoom(1)}>+</button>
                    <span className="bg-light border-start border-end small text-center py-1 px-2" aria-live="polite">{zoom * 100}%</span>
                    <button type="button" className="btn btn-light border fs-5 fw-bold lh-1 py-2" aria-label={t("zoomOut")} title={t("zoomOut")} disabled={zoom === zooms[0]} onClick={() => changeZoom(-1)}>−</button>
                </div>
            </div>
        </section>
    );
}
