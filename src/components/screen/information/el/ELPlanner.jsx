import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import mapUrl from "@src/assets/images/el-map.jpg";
import SEO from "@src/components/template/SEO";
import { alignPoints, cells, clamp, createConnector, height, isBlocked, snap, tileX, tileY, width } from "./elGrid";

const limit = 2000;
const touchOnly = typeof window !== "undefined" && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
// 100배면 한 칸이 화면의 약 1/4을 차지한다. 그 이상은 브라우저가 요소를 정상적으로 그리지 못할 수 있어 막는다.
const maxZoom = 100;
const colors = { fort: "#1745ae", ps: "#ac3900" };
const presets = [colors.fort, colors.ps, "#c2185b", "#7b1fa2", "#00838f", "#2e7d32", "#f9a825", "#eeeeee", "#212121"];

// 밝은 색을 고르면 흰 글자가 안 보이므로 어두운 글자로 바꾼다.
function textColor(color) {
    const [red, green, blue] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return red * 0.299 + green * 0.587 + blue * 0.114 > 150 ? "#111111" : "#ffffff";
}
// 게임에서 같은 글자의 보루는 2개까지만 지을 수 있다. 글자가 비어 있으면 지도에 보이는 대로 F로 센다.
const sameFortLimit = 2;
const fortLabel = label => label.trim() || "F";

// 앞으로 지을 보루 amount개의 글자를 정한다. 입력한 글자가 다 찼으면 뒤의 번호를 올린다(A, A, A2, A2, A3 …). 입력이 없으면 F1부터 시작한다.
function nextFortLabels(points, label, amount) {
    const used = new Map();
    const add = name => used.set(name, (used.get(name) ?? 0) + 1);
    points.forEach(p => { if (p.type === "fort") add(fortLabel(p.label)); });
    let name = label.trim() || "F1";
    const [, base, digits] = name.match(/^(.*?)(\d*)$/);
    let number = Number(digits || 1);
    return Array.from({ length: amount }, () => {
        while ((used.get(name) ?? 0) >= sameFortLimit) {
            number = number % 99999999 + 1;
            name = base.slice(0, 8 - String(number).length) + number;
        }
        add(name);
        return name;
    });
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
    const { t: seo } = useTranslation("seo", { keyPrefix: "information.el.planner" });
    const map = useRef(null), overlay = useRef(null), input = useRef(null);
    const ghost = useRef(null), editor = useRef(null), viewport = useRef(null);
    const sheet = useRef(null), zoomRef = useRef(1), drag = useRef(null), plan = useRef(null), redraw = useRef(null), touches = useRef(new Map());
    const [label, setLabel] = useState("");
    const [memo, setMemo] = useState("");
    const [palette, setPalette] = useState(colors);
    const [status, setStatus] = useState("loading");
    const [history, setHistory] = useState([[]]);
    const [mode, setMode] = useState("fort");
    const [selected, setSelected] = useState(-1);
    const [zoom, setZoom] = useState(1);
    const [planned, setPlanned] = useState(null);
    const [error, setError] = useState("");
    const points = history.at(-1);
    const forts = points.filter(p => p.type === "fort").length;
    const nextLabels = amount => mode === "fort" ? nextFortLabels(points, label, amount) : Array(amount).fill(label);

    useEffect(() => {
        // 크게 확대해도 선명하도록 지도 전체가 아니라 화면에 보이는 부분만 화면 해상도로 그린다.
        const box = viewport.current, canvas = overlay.current;
        function render() {
            const ratio = window.devicePixelRatio, scale = sheet.current.getBoundingClientRect().width / width * ratio;
            const w = Math.round(box.clientWidth * ratio), h = Math.round(box.clientHeight * ratio);
            if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
            Object.assign(canvas.style, { left: box.scrollLeft + "px", top: box.scrollTop + "px", width: w / ratio + "px", height: h / ratio + "px" });
            const ctx = canvas.getContext("2d");
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, w, h);
            ctx.setTransform(scale, 0, 0, scale, -box.scrollLeft * ratio, -box.scrollTop * ratio);
            draw(ctx, points, selected);
            if (plan.current?.length) draw(ctx, plan.current, -1, false, true);
        }
        redraw.current = render;
        render();
        const observer = new ResizeObserver(render);
        observer.observe(box);
        observer.observe(sheet.current);
        box.addEventListener("scroll", render);
        return () => {
            observer.disconnect();
            box.removeEventListener("scroll", render);
        };
    }, [points, selected]);

    const zoomBy = useCallback((factor, clientX, clientY) => {
        // 기준점(휠은 마우스 위치, 버튼은 화면 가운데)에 있던 지도 위치가 배율이 바뀐 뒤에도 그 자리에 있게 스크롤을 맞춘다.
        const box = viewport.current, before = sheet.current.getBoundingClientRect();
        const x = (clientX - before.left) / before.width, y = (clientY - before.top) / before.height;
        zoomRef.current = clamp(zoomRef.current * factor, 1, maxZoom);
        ghost.current.hidden = true;
        flushSync(() => setZoom(zoomRef.current));
        const after = sheet.current.getBoundingClientRect();
        box.scrollLeft += after.left + x * after.width - clientX;
        box.scrollTop += after.top + y * after.height - clientY;
    }, []);

    useEffect(() => {
        const box = viewport.current;
        function handleWheel(event) {
            // 휠은 확대·축소에만 쓴다. 더 확대·축소할 수 없을 때나 가로 휠에도 지도와 페이지가 움직이지 않게 막는다.
            event.preventDefault();
            if (drag.current?.active && !drag.current.connect) return;
            const delta = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
            zoomBy(Math.exp(-clamp(delta, -300, 300) * 0.002), event.clientX, event.clientY);
        }
        // React의 onWheel은 passive라 기본 스크롤을 막을 수 없다.
        box.addEventListener("wheel", handleWheel, { passive: false });
        return () => box.removeEventListener("wheel", handleWheel);
    }, [zoomBy]);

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

    function locate(event) {
        // 이동 이벤트는 소수 좌표, 클릭 이벤트는 내림한 정수 좌표를 주므로 맞춰야 미리보기와 배치가 같은 칸이 된다.
        const rect = sheet.current.getBoundingClientRect();
        return { x: (Math.floor(event.clientX) - rect.left) / rect.width, y: (Math.floor(event.clientY) - rect.top) / rect.height };
    }

    function handleMap(event, preview) {
        const canvas = ghost.current;
        canvas.hidden = true;
        if (status !== "ready" || (preview && event.pointerType === "touch")) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const { x, y } = locate(event);
        if (colors[mode] || (mode === "move" && selected >= 0)) {
            const spot = snap(x, y);
            const candidate = selected >= 0 ? { ...points[selected], ...spot } : { type: mode, ...spot, label: nextLabels(1)[0], memo, color: palette[mode] };
            const full = selected < 0 && points.length >= limit;
            const blocked = full || isBlocked(points.filter((_, i) => i !== selected), candidate);
            if (preview) {
                const ctx = canvas.getContext("2d");
                // 칸 선이 뭉개지지 않도록 화면에 보이는 크기 그대로의 해상도로 그린다.
                const ratio = clamp(rect.width / width * window.devicePixelRatio, 1, 40);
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

    function zoomCenter(factor) {
        const rect = viewport.current.getBoundingClientRect();
        zoomBy(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
    }

    // 배치 도구에서 왼쪽 버튼으로 끌면 시설을 잇고, 그 밖의 끌기(오른쪽 버튼, 다른 도구의 왼쪽 버튼)는 지도를 움직인다.
    // 터치도 한 손가락은 왼쪽 버튼처럼 다루고, 두 손가락은 지도 이동과 확대·축소에 쓴다. 조금만 움직였으면 클릭으로 본다.
    function startDrag(event) {
        const box = viewport.current, touch = event.pointerType === "touch", { x, y } = locate(event);
        if (touch) {
            if (event.isPrimary) touches.current.clear();
            touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (touches.current.size > 1) {
                clearPlan();
                drag.current = { active: false, moved: true, touch, pinch: startPinch() };
                return;
            }
        }
        const connect = event.button === 0 && status === "ready" && colors[mode] && createConnector(points, mode, label, snap(x, y));
        drag.current = { active: [0, 2].includes(event.button), moved: false, touch, connect, x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    }

    // 두 손가락의 가운데 위치와 간격.
    function measurePinch() {
        const [a, b] = [...touches.current.values()];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    // 손가락은 하나씩 따로 움직인 것으로 전달되므로 조금씩 더하면 어긋난다. 시작할 때 잡은 지도 지점과 배율을 기준으로 매번 다시 맞춘다.
    function startPinch() {
        const pinch = measurePinch(), rect = sheet.current.getBoundingClientRect();
        return { gap: pinch.gap, zoom: zoomRef.current, x: (pinch.x - rect.left) / rect.width, y: (pinch.y - rect.top) / rect.height };
    }

    function movePinch() {
        const start = drag.current.pinch, now = measurePinch(), box = viewport.current;
        zoomBy(start.zoom * now.gap / start.gap / zoomRef.current, now.x, now.y);
        const rect = sheet.current.getBoundingClientRect();
        box.scrollLeft += rect.left + start.x * rect.width - now.x;
        box.scrollTop += rect.top + start.y * rect.height - now.y;
    }

    function clearPlan() {
        plan.current = null;
        setPlanned(null);
        redraw.current();
    }

    function moveMap(event) {
        const start = drag.current;
        if (touches.current.has(event.pointerId)) touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (start?.pinch) {
            if (touches.current.size > 1) movePinch();
            return;
        }
        if (!start?.active) return handleMap(event, true);
        const dx = event.clientX - start.x, dy = event.clientY - start.y;
        if (!start.moved) {
            if (Math.hypot(dx, dy) < (start.touch ? 10 : 5)) return;
            start.moved = true;
            ghost.current.hidden = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            if (!start.connect) event.currentTarget.style.cursor = "grabbing";
        }
        const box = viewport.current;
        if (!start.connect) {
            box.scrollLeft = start.left - dx;
            box.scrollTop = start.top - dy;
            return;
        }
        // 화면 가장자리로 끌면 지도를 넘겨 먼 곳까지 이을 수 있게 한다.
        const rect = box.getBoundingClientRect(), edge = 30;
        box.scrollLeft += Math.min(0, event.clientX - rect.left - edge) + Math.max(0, event.clientX - rect.right + edge);
        box.scrollTop += Math.min(0, event.clientY - rect.top - edge) + Math.max(0, event.clientY - rect.bottom + edge);
        const { x, y } = locate(event), to = snap(x, y);
        if (start.to?.x === to.x && start.to?.y === to.y) return;
        start.to = to;
        const spots = start.connect(to);
        const labels = nextLabels(spots?.length ?? 0);
        plan.current = spots?.map((spot, i) => ({ type: mode, ...spot, label: labels[i], memo, color: palette[mode] })) ?? [];
        setPlanned(spots ? spots.length : -1);
        redraw.current();
    }

    function endDrag(event) {
        touches.current.delete(event.pointerId);
        const start = drag.current, added = plan.current;
        // 두 손가락 조작 뒤 남은 한 손가락으로는 아무것도 하지 않는다.
        if (start?.pinch) return;
        if (start) start.active = false;
        event.currentTarget.style.cursor = "crosshair";
        clearPlan();
        if (event.type !== "pointerup" || !start?.moved || !added?.length) return;
        if (points.length + added.length > limit) return setError("limit");
        commit([...points, ...added]);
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
            <SEO title={seo("title")} description={seo("description")} />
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
                <label>{t("label")}<input className="form-control" maxLength={8} placeholder={mode === "fort" ? nextLabels(1)[0] : "PS"} value={label} onChange={e => setLabel(e.target.value)} /></label>
                <label className="flex-grow-1">{t("memo")}<textarea className="form-control" rows={1} maxLength={500} value={memo} onChange={e => setMemo(e.target.value)} /></label>
            </div>}
            <dialog ref={editor} className="rounded border-0 shadow" onClose={resetSelection}>
                {mode === "edit" && selected >= 0 && <form method="dialog" onSubmit={e => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget), field = e.currentTarget.elements.label, name = fortLabel(data.get("label"));
                    // 글자를 바꾸지 않았으면 예전 파일에서 이미 넘친 보루라도 색상과 메모는 고칠 수 있게 둔다.
                    if (points[selected].type === "fort" && name !== fortLabel(points[selected].label) && points.filter(p => p.type === "fort" && fortLabel(p.label) === name).length >= sameFortLimit) {
                        field.setCustomValidity(t("labelLimit", { name }));
                        field.reportValidity();
                        return;
                    }
                    editor.current.close();
                    commit(points.map((p, i) => i === selected ? { ...p, label: data.get("label"), memo: data.get("memo"), color: data.get("color") } : p));
                }}>
                    <h5>{t(points[selected].type)}</h5>
                    <label className="d-block mb-2">{t("label")}<input className="form-control" name="label" maxLength={8} defaultValue={points[selected].label} onInput={e => e.currentTarget.setCustomValidity("")} /></label>
                    <label className="d-block mb-2">{t("color")}<input className="form-control form-control-color" type="color" list="el-planner-colors" name="color" defaultValue={points[selected].color} /></label>
                    <label className="d-block mb-3">{t("memo")}<textarea className="form-control" name="memo" rows={5} cols={36} maxLength={500} defaultValue={points[selected].memo} /></label>
                    <button type="button" className="btn btn-outline-secondary me-2" onClick={() => editor.current.close()}>{t("cancel")}</button>
                    <button className="btn btn-primary">{t("save")}</button>
                </form>}
            </dialog>
            <p className="small mb-2" role="status">{t(mode === "move" && selected >= 0 ? "destination" : { edit: "editHelp", move: "moveHelp", erase: "eraseHelp" }[mode] ?? (touchOnly ? "helpTouch" : "help"))}</p>
            {(error || status === "failed") && <p role="alert" className="text-danger">{t(error || "failed")}</p>}
            <div className="position-relative">
                <div ref={viewport} className="overflow-auto rounded" style={{ maxHeight: "70vh" }}>
                    <div ref={sheet} className="position-relative overflow-hidden user-select-none" style={{ width: zoom * 100 + "%", aspectRatio: width / height, cursor: "crosshair", touchAction: "none", WebkitTouchCallout: "none" }} onClick={e => { if (!drag.current?.moved) handleMap(e, false); }} onPointerDown={startDrag} onPointerMove={moveMap} onPointerUp={endDrag} onPointerCancel={endDrag} onContextMenu={e => { if (drag.current?.moved || drag.current?.touch) e.preventDefault(); }} onPointerLeave={() => { ghost.current.hidden = true; if (!drag.current?.moved && drag.current) drag.current.active = false; }}>
                        <img ref={map} className="w-100 d-block" src={mapUrl} alt="EL" draggable={false} onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />
                        <canvas ref={overlay} className="position-absolute" style={{ pointerEvents: "none" }} />
                        <canvas hidden aria-hidden="true" ref={ghost} width={48} height={36} className="position-absolute" style={{ width: 4800 / width + "%", aspectRatio: "4 / 3", transform: "translate(-50%, -50%)", pointerEvents: "none", opacity: 0.8 }} />
                    </div>
                </div>
                {planned !== null && <div className="position-absolute top-0 start-0 m-2 badge text-bg-dark fs-6" role="status" style={{ pointerEvents: "none" }}>{t(planned < 0 ? "noRoute" : planned ? "connect" : "connected", { name: t(mode), amount: planned })}</div>}
                <div className="btn-group-vertical position-absolute top-0 end-0 mt-2 me-4 shadow" role="group" aria-label={t("zoom")}>
                    <button type="button" className="btn btn-light border fs-5 fw-bold lh-1 py-2" aria-label={t("zoomIn")} title={t("zoomIn")} disabled={zoom >= maxZoom} onClick={() => zoomCenter(1.5)}>+</button>
                    <span className="bg-light border-start border-end small text-center py-1 px-2" aria-live="polite">{Math.round(zoom * 100)}%</span>
                    <button type="button" className="btn btn-light border fs-5 fw-bold lh-1 py-2" aria-label={t("zoomOut")} title={t("zoomOut")} disabled={zoom <= 1} onClick={() => zoomCenter(1 / 1.5)}>−</button>
                </div>
            </div>
        </section>
    );
}
