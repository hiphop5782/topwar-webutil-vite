export const width = 1664, height = 2380;
// 시설과 유적이 차지하는 칸 수. 한 변의 칸 수이며 둘 다 짝수라 중심은 항상 격자 교차점에 놓인다.
export const cells = { fort: 10, ps: 6, ruin: 10, smallRuin: 8 };
// 지도에 인쇄된 10x10칸 유적의 위치에서 구한 격자. 한 칸은 가로 tileX * 2, 세로 tileY * 2 px 마름모이고 originU/V는 교차점의 위상이다.
export const tileX = 8.706 / 4, tileY = 6.312 / 4, originU = 0.4041, originV = 0.0815;

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function snap(x, y) {
    // 반올림은 최대 반 칸 움직이므로 그만큼 안쪽으로 제한하면 중심이 지도를 벗어나지 않는다.
    const px = clamp(x * width, tileX, width - tileX) / tileX, py = clamp(y * height, tileY, height - tileY) / tileY;
    const u = Math.round((px + py) / 2 - originU) + originU, v = Math.round((px - py) / 2 - originV) + originV;
    return { x: (u + v) * tileX / width, y: (u - v) * tileY / height };
}

// 영역끼리는 겹쳐도 되지만 한 시설의 중심이 다른 시설의 영역 안에 들어가면 안 된다. 중심이 영역 경계선에 놓이는 것은 허용한다.
// 아래 거리는 칸 거리의 2배라 큰 쪽의 한 변 칸 수보다 작으면 중심이 영역 안이다. 1을 빼는 것은 소수 오차 여유다.
function centerBlocked(a, b) {
    return Math.abs(a.x - b.x) * width / tileX + Math.abs(a.y - b.y) * height / tileY < Math.max(cells[a.type], cells[b.type]) - 1;
}

const toPoint = (u, v) => ({ x: (u + originU + v + originV) * tileX / width, y: (u + originU - v - originV) * tileY / height });

function toTile({ x, y }) {
    const px = x * width / tileX, py = y * height / tileY;
    return [Math.round((px + py) / 2 - originU), Math.round((px - py) / 2 - originV)];
}

// 지도에 빨간 테두리로 인쇄된 유적의 중심 칸 좌표(u, v). 이미지에서 테두리를 찾아 구했으므로 지도 이미지를 바꾸면 다시 구해야 한다.
const ruins = [
    [99, 24], [166, -111], [174, 3], [195, 49], [210, 128], [240, -17], [245, 55], [257, -169], [262, 3], [266, -27], [270, 181], [286, -157],
    [288, -218], [289, 30], [303, 46], [317, -24], [321, -164], [328, 148], [329, 192], [332, -204], [336, -49], [336, 79], [355, 28], [365, 108],
    [370, -243], [378, 265], [381, -72], [384, -327], [384, -1], [389, 130], [392, 212], [393, -236], [405, 148], [406, -215], [410, 117], [411, 70],
    [419, -291], [433, -391], [434, 49], [438, -207], [454, 1], [463, -85], [464, -307], [481, -290], [482, -355], [488, -403], [492, -148], [502, -184],
    [511, -238], [512, -386], [519, 194], [524, -362], [524, -118], [537, -488], [539, -348], [539, 101], [547, 62], [553, 126], [555, -324], [559, -433],
    [565, -247], [566, -120], [572, -188], [584, 57], [592, -53], [598, -23], [607, -481], [607, 99], [611, -449], [620, -276], [621, -8], [622, -529],
    [626, 14], [627, -122], [628, -589], [630, -183], [648, 31], [652, -246], [669, -29], [673, -98], [682, -302], [692, -79], [701, -398], [709, -170],
    [710, 2], [720, -433], [731, -156], [737, -498], [745, -104], [747, -455], [748, -138], [751, -530], [767, -594], [768, -385], [774, -668], [774, -133],
    [780, -319], [784, -63], [785, -496], [803, -421], [805, -476], [817, -177], [818, -335], [820, -137], [821, -460], [827, -585], [828, -523], [836, -224],
    [841, -361], [849, -432], [861, -221], [870, -155], [873, -410], [881, -354], [892, -391], [892, -208], [906, -561], [911, -449], [916, -365], [948, -521],
    [968, -439], [980, -267], [981, -371], [1045, -413],
].map(([u, v]) => ({ type: "ruin", ...toPoint(u, v) })).concat([
    [237, -77], [458, 148], [685, -529], [910, -304],
].map(([u, v]) => ({ type: "smallRuin", ...toPoint(u, v) })));

export function isBlocked(points, spot) {
    return ruins.some(ruin => centerBlocked(ruin, spot)) || points.some(p => centerBlocked(p, spot));
}

const nudges = [-2, -1, 0, 1, 2].flatMap(u => [-2, -1, 0, 1, 2].map(v => [u, v])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

// 칸 단위가 아니던 예전 계획은 가장 가까운 칸에 맞추고, 중심이 다른 시설이나 유적의 영역 안에 있으면 2칸 안의 빈자리로 옮긴다. 빈자리가 없으면 그대로 둔다.
export function alignPoints(points) {
    return points.reduce((placed, point) => {
        const base = snap(point.x, point.y);
        const spots = nudges.map(([u, v]) => ({ ...point, ...snap(base.x + (u + v) * tileX / width, base.y + (u - v) * tileY / height) }));
        placed.push(spots.find(spot => !isBlocked(placed, spot)) ?? spots[0]);
        return placed;
    }, []);
}

const minU = -2, maxU = 1140, minV = -760, maxV = 390, rowSize = maxV - minV + 1;
const indexOf = (u, v) => (u - minU) * rowSize + v - minV;
const tileAt = index => ({ u: Math.floor(index / rowSize) + minU, v: index % rowSize + minV });
const distance = (a, b) => Math.max(Math.abs(a.u - b.u), Math.abs(a.v - b.v));
const reach = (a, b) => (a.size + b.size) / 2;
// 끌어서 이을 때 새 시설의 영역이 다른 영역과 겹쳐도 되는 칸 수.
const overlapLimit = 1;

// 두 영역이 겹치거나 변을 1칸 이상 맞대면 이어진 것으로 본다. 꼭짓점만 닿은 것은 이어진 것이 아니다.
function linked(a, b) {
    const du = Math.abs(a.u - b.u), dv = Math.abs(a.v - b.v);
    return Math.max(du, dv) <= reach(a, b) && Math.min(du, dv) < reach(a, b);
}

// 중심이 지도 밖인 칸은 1. 지도가 바뀌지 않으므로 한 번만 만든다.
let outside;
function getOutside() {
    if (outside) return outside;
    outside = new Uint8Array((maxU - minU + 1) * rowSize);
    for (let u = minU; u <= maxU; u++) for (let v = minV; v <= maxV; v++) {
        const px = (u + originU + v + originV) * tileX, py = (u + originU - v - originV) * tileY;
        if (px < 0 || px > width || py < 0 || py > height) outside[indexOf(u, v)] = 1;
    }
    return outside;
}

// 연맹을 구분하는 이니셜. 보루는 같은 글자에 번호가 붙으므로(A, A2, A3) 뒤의 숫자를 뺀다. 글자가 없는 보루는 지도에 보이는 대로 F이고, 글자가 없는 발전소와 유적은 이니셜이 없다("").
function initialOf({ type, label }) {
    const text = (label?.trim() || (type === "fort" ? "F" : "PS")).toUpperCase(), initial = text.replace(/[\d\s_-]+$/, "") || "#";
    return type === "fort" || (type === "ps" && initial !== "PS") ? initial : "";
}

// 끌기 시작점에서 끝점까지 영역이 맞닿도록 가장 적은 시설로 잇는 함수를 만든다. 끄는 동안 바뀌지 않는 시작점은 미리 받아 계산을 재사용한다.
// 기존 시설이나 유적에서 시작하거나 끝나면 거기에 붙이고, 이미 놓은 시설은 새로 짓지 않고 거쳐 갈 수 있다. 빈 곳에서 끝나면 마지막 시설이 그 지점을 덮는다.
// 이니셜이 다른 시설은 연결 상대로 보지 않고 피해 가기만 한다. 이니셜이 없는 발전소는 어느 쪽과도 이어지며, 끌기를 시작한 시설이 있으면 그 이니셜을 따른다.
// 결과는 새로 지을 시설의 위치 목록이고, 이을 수 없으면 null이다.
export function createConnector(points, type, label, from) {
    const size = cells[type];
    const toArea = p => {
        const [u, v] = toTile(p);
        return { u, v, size: cells[p.type], initial: initialOf(p) };
    };
    const built = points.map(toArea), obstacles = [...ruins.map(toArea), ...built];
    let initial = initialOf({ type, label });
    const friendly = area => !initial || !area.initial || area.initial === initial;
    const start = findEnd(from);
    // 이니셜이 다른 시설의 영역 안에서 시작하면 클릭으로 놓을 때와 똑같이 지을 수 없다.
    if (start.fresh && isBlocked(points, { type, ...from })) return () => null;
    initial ||= start.initial ?? "";
    const owned = built.filter(friendly);

    // counts는 칸마다 그 자리에 시설을 지어 시작점과 이으려면 필요한 새 시설 수(그 시설 포함, 0은 아직 모름), roots는 그 줄이 뻗어 나온 기존 영역이다.
    const closed = getOutside().slice(), counts = new Uint16Array(closed.length), roots = new Int16Array(closed.length);
    (start.fresh ? [...obstacles, start] : obstacles).forEach(p => {
        const radius = reach(p, { size }) - overlapLimit - 1;
        for (let u = Math.max(minU, p.u - radius); u <= Math.min(maxU, p.u + radius); u++) for (let v = Math.max(minV, p.v - radius); v <= Math.min(maxV, p.v + radius); v++) closed[indexOf(u, v)] = 1;
    });

    // 한 영역에 맞닿게 새 시설을 놓을 수 있는 상대 위치.
    const rings = new Map();
    function ringOf(area) {
        if (rings.has(area.size)) return rings.get(area.size);
        const far = reach(area, { size }), ring = [];
        for (let u = -far; u <= far; u++) for (let v = -far; v <= far; v++) {
            const long = Math.max(Math.abs(u), Math.abs(v)), short = Math.min(Math.abs(u), Math.abs(v));
            if (long >= far - overlapLimit && short < far) ring.push([u, v]);
        }
        rings.set(area.size, ring);
        return ring;
    }

    function around(area) {
        const spots = [];
        for (const [du, dv] of ringOf(area)) {
            const u = area.u + du, v = area.v + dv;
            if (u >= minU && u <= maxU && v >= minV && v <= maxV && !closed[indexOf(u, v)]) spots.push(indexOf(u, v));
        }
        return spots;
    }

    // 시작점에서 이어진 기존 영역들. cost는 거기까지 새로 지은 수, via는 바로 앞의 새 시설 칸이다(기존 영역에서 곧장 이어졌으면 그 영역의 via를 물려받는다).
    const anchors = [{ area: start, cost: 0, via: null }];
    let pending = owned.filter(p => p !== start), frontier = [], depth = 0;
    function absorb(first) {
        for (let i = first; i < anchors.length; i++) {
            const { area, via } = anchors[i];
            pending = pending.filter(p => !linked(area, p) || !anchors.push({ area: p, cost: depth, via }));
        }
    }
    absorb(0);

    // 새 시설을 하나 더 지어 닿을 수 있는 칸들로 넓힌다. 더 넓힐 곳이 없으면 false를 돌려준다.
    let expanded = 0;
    function expand() {
        const next = [], first = anchors.length;
        depth++;
        for (; expanded < first; expanded++) for (const spot of around(anchors[expanded].area)) if (!counts[spot]) {
            counts[spot] = depth;
            roots[spot] = expanded;
            next.push(spot);
        }
        const ring = ringOf({ size }), shifts = Int32Array.from(ring, ([u, v]) => u * rowSize + v);
        for (const index of frontier) {
            const { u, v } = tileAt(index), inside = u - size >= minU && u + size <= maxU && v - size >= minV && v + size <= maxV;
            const root = roots[index];
            for (const spot of inside ? shifts : around({ u, v, size })) {
                const target = inside ? index + spot : spot;
                if (counts[target] || closed[target]) continue;
                counts[target] = depth;
                roots[target] = root;
                next.push(target);
            }
        }
        frontier = next;
        pending = pending.filter(p => {
            const spots = around(p).filter(spot => counts[spot] === depth);
            if (!spots.length) return true;
            const gap = spot => Math.hypot(tileAt(spot).u - start.u, tileAt(spot).v - start.v);
            anchors.push({ area: p, cost: depth, via: spots.reduce((best, spot) => gap(spot) < gap(best) ? spot : best) });
            return false;
        });
        absorb(first);
        return next.length > 0 || anchors.length > first;
    }

    function findEnd(point) {
        const [u, v] = toTile(point), spot = { u, v, size, fresh: true };
        return obstacles.filter(p => friendly(p) && distance(p, spot) < reach(p, spot) - overlapLimit).sort((a, b) => distance(a, spot) - distance(b, spot))[0] ?? spot;
    }

    // 마지막 시설부터 거꾸로 짚어 가며 곧은 줄에 가장 가까운 배치를 고른다. 새 시설끼리도 1칸 넘게 겹치면 다른 후보로 바꾼다.
    function trace(last, budget, tries) {
        const path = [];
        const fits = tile => path.every(p => distance(p, tile) >= size - overlapLimit);
        function visit(index, left, line) {
            if (tries.left-- <= 0) return false;
            const tile = { ...tileAt(index), size };
            if (!fits(tile)) return false;
            path.push(tile);
            for (const anchor of anchors) {
                if (anchor.cost >= left || !linked(anchor.area, tile)) continue;
                if (anchor.via === null || visit(anchor.via, anchor.cost, lineTo(anchor.via, anchor.cost))) return true;
            }
            if (left > 1) {
                const share = (line.first + size * (left - 1 - line.cost - 1)) / line.length;
                const idealU = line.u + line.du * share, idealV = line.v + line.dv * share;
                const spots = around(tile).filter(spot => counts[spot] && counts[spot] < left).map(spot => {
                    const { u, v } = tileAt(spot);
                    return [spot, (u - idealU) ** 2 + (v - idealV) ** 2];
                }).sort((a, b) => a[1] - b[1]);
                for (const [spot] of spots) if (visit(spot, left - 1, line)) return true;
            }
            path.pop();
            return false;
        }
        function lineTo(index, count) {
            const { area, cost } = anchors[roots[index]], { u, v } = tileAt(index), first = reach(area, { size });
            return { u: area.u, v: area.v, du: u - area.u, dv: v - area.v, cost, first, length: Math.max(1, first + size * (count - cost - 1)) };
        }
        return visit(last, budget, lineTo(last, budget)) ? path.reverse() : null;
    }

    function connect(to) {
        const end = findEnd(to), added = start.fresh ? [start] : [];
        if (start === end || (end.fresh && start.fresh && distance(start, end) < size / 2)) return added;
        const goals = [];
        if (end.fresh) for (let u = Math.max(minU, end.u - size / 2 + 1); u < Math.min(maxU, end.u + size / 2); u++) for (let v = Math.max(minV, end.v - size / 2 + 1); v < Math.min(maxV, end.v + size / 2); v++) {
            if (!closed[indexOf(u, v)]) goals.push(indexOf(u, v));
        }
        else if (linked(start, end)) return added;
        else goals.push(...around(end));
        if (!goals.length && !owned.includes(end)) return null;
        const joined = () => anchors.some(anchor => anchor.area === end && anchor.cost <= depth);
        while (!joined() && !goals.some(goal => counts[goal])) if (!expand()) return null;
        const anchor = anchors.find(item => item.area === end);
        if (anchor && anchor.via === null) return added;
        const least = anchor?.cost ?? goals.reduce((min, goal) => counts[goal] ? Math.min(min, counts[goal]) : min, Infinity);
        // 끝이 기존 영역이면 시작점 쪽을 바라보는 자리, 빈 곳이면 마우스에 가장 가까운 자리를 먼저 쓴다.
        const base = goals.find(goal => counts[goal] === least) ?? anchor.via, root = anchors[roots[base]].area;
        const ratio = end.fresh ? 0 : reach(end, { size }) / Math.max(1, distance(root, end));
        const aimU = end.u + (root.u - end.u) * ratio, aimV = end.v + (root.v - end.v) * ratio;
        const gap = goal => Math.hypot(tileAt(goal).u - aimU, tileAt(goal).v - aimV);
        for (let budget = least; budget < least + 3; budget++) {
            while (depth < budget && expand());
            const candidates = goals.filter(goal => counts[goal] && counts[goal] <= budget).sort((a, b) => gap(a) - gap(b));
            if (anchor) candidates.push(anchor.via);
            const tries = { left: 3000 };
            for (const goal of candidates) {
                const path = trace(goal, budget, tries);
                if (path) return [...added, ...path];
            }
        }
        return null;
    }

    return to => connect(to)?.map(({ u, v }) => toPoint(u, v)) ?? null;
}
