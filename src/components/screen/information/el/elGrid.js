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
const distance = (a, b) => Math.max(Math.abs(a.u - b.u), Math.abs(a.v - b.v));
const reach = (a, b) => (a.size + b.size) / 2;

// 두 영역이 겹치거나 변을 1칸 이상 맞대면 이어진 것으로 본다. 꼭짓점만 닿은 것은 이어진 것이 아니다.
function linked(a, b) {
    const du = Math.abs(a.u - b.u), dv = Math.abs(a.v - b.v);
    return Math.max(du, dv) <= reach(a, b) && Math.min(du, dv) < reach(a, b);
}

// 끌기 시작점과 끝점을 가장 적은 시설로 잇는 함수를 만든다. 끄는 동안 바뀌지 않는 시작점은 미리 받아 계산을 재사용한다. 이미 놓은 시설은 새로 짓지 않고 거쳐 갈 수 있다. 기존 시설이나 유적에서 시작하거나 끝나면 거기에 붙이고, 빈 곳이면 그 자리에도 시설을 놓는다.
// 결과는 새로 지을 시설의 위치 목록이고, 이을 수 없으면 null이다.
export function createConnector(points, type, from) {
    const size = cells[type];
    const toArea = p => {
        const [u, v] = toTile(p);
        return { u, v, size: cells[p.type] };
    };
    const owned = points.map(toArea), obstacles = [...ruins.map(toArea), ...owned];
    const closed = new Uint8Array((maxU - minU + 1) * rowSize);
    const inMap = (u, v) => {
        const { x, y } = toPoint(u, v);
        return x >= 0 && x <= 1 && y >= 0 && y <= 1;
    };
    obstacles.forEach(p => {
        const radius = Math.max(p.size, size) / 2 - 1;
        for (let u = Math.max(minU, p.u - radius); u <= Math.min(maxU, p.u + radius); u++) for (let v = Math.max(minV, p.v - radius); v <= Math.min(maxV, p.v + radius); v++) closed[(u - minU) * rowSize + v - minV] = 1;
    });

    function findEnd(point) {
        const [u, v] = toTile(point);
        const near = obstacles.filter(p => distance(p, { u, v }) < Math.max(p.size, size) / 2).sort((a, b) => distance(a, { u, v }) - distance(b, { u, v }))[0];
        return near ?? { u, v, size, fresh: true };
    }

    // 시설을 count번 건너뛰어 잇는 배치를 찾는다. 직선 위의 이상적인 위치마다 주변 radius칸을 후보로 두고, 직선에서 가장 덜 벗어나는 조합을 고른다.
    function search(start, end, count, radius) {
        const first = reach(start, { size }), last = reach(end, { size }), total = first + last + size * (count - 2);
        let layer = [{ ...start, cost: 0 }];
        for (let i = 1; i < count; i++) {
            const done = first + size * (i - 1), left = total - done;
            const idealU = start.u + (end.u - start.u) * done / total, idealV = start.v + (end.v - start.v) * done / total;
            const next = [];
            for (let u = Math.max(minU, Math.round(idealU) - radius); u <= Math.min(maxU, Math.round(idealU) + radius); u++) for (let v = Math.max(minV, Math.round(idealV) - radius); v <= Math.min(maxV, Math.round(idealV) + radius); v++) {
                if (closed[(u - minU) * rowSize + v - minV] || Math.max(Math.abs(u - end.u), Math.abs(v - end.v)) > left || !inMap(u, v)) continue;
                const node = { u, v, size, cost: Infinity };
                for (const previous of layer) if (previous.cost < node.cost && linked(previous, node) && distance(previous, node) >= Math.max(previous.size, size) / 2) Object.assign(node, { cost: previous.cost, previous });
                if (!node.previous) continue;
                node.cost += (u - idealU) ** 2 + (v - idealV) ** 2;
                next.push(node);
            }
            if (!next.length) return null;
            layer = next;
        }
        const tail = layer.filter(node => linked(node, end) && distance(node, end) >= Math.max(end.size, size) / 2).sort((a, b) => a.cost - b.cost)[0];
        if (!tail) return null;
        const path = [];
        for (let node = tail; node.previous; node = node.previous) path.unshift(node);
        return isApart([start, ...path, end].filter(p => p.fresh || path.includes(p))) ? path : null;
    }

    // 새로 지을 시설끼리 중심이 서로의 영역 안에 들어가지 않는지 확인한다.
    function isApart(path) {
        return path.every((a, i) => path.every((b, j) => j <= i || distance(a, b) >= size / 2));
    }

    // 두 지점 사이에 새로 지어야 하는 이론상 최소 개수. 막힌 곳이 있으면 실제로는 더 필요할 수 있다.
    function countGap(a, b) {
        if (linked(a, b)) return 0;
        const ends = reach(a, { size }) + reach(b, { size }), sum = Math.abs(a.u - b.u) + Math.abs(a.v - b.v);
        return Math.max(1, 1 + Math.ceil((distance(a, b) - ends) / size), 1 + Math.ceil((sum - (2 * ends - 2)) / (2 * size - 1)));
    }

    // 두 지점을 직접 잇는 새 시설 목록. 최소 개수부터 시도하되 막혀 있으면 후보 범위를 넓히고, 그래도 안 되면 하나씩 늘린다.
    const bridges = new Map();
    function bridge(a, b) {
        if (!bridges.has(a)) bridges.set(a, new Map());
        const known = bridges.get(a);
        if (!known.has(b)) known.set(b, findBridge(a, b));
        return known.get(b);
    }

    function findBridge(a, b) {
        const least = countGap(a, b);
        if (!least) return [];
        for (let count = least; count < least + 4; count++) for (const radius of [1, 3, 6, 12]) {
            const path = search(a, b, count + 1, radius);
            if (path) return path;
        }
        return null;
    }

    // 새로 지을 개수가 가장 적은 경유 순서를 구한다. 이미 이어 본 구간은 실제 개수, 나머지는 이론상 최소 개수로 계산한다.
    function findRoute(start, end) {
        const waiting = [end, ...owned.filter(p => p !== start && p !== end)].map(place => ({ place, cost: Infinity, previous: null }));
        let current = { place: start, cost: 0, previous: null };
        while (current.place !== end) {
            const known = bridges.get(current.place);
            let nearest = 0;
            for (let i = 0; i < waiting.length; i++) {
                const route = waiting[i], tried = known?.get(route.place);
                const cost = current.cost + (tried === undefined ? countGap(current.place, route.place) : tried?.length ?? Infinity);
                if (cost < route.cost) Object.assign(route, { cost, previous: current });
                if (route.cost < waiting[nearest].cost) nearest = i;
            }
            current = waiting[nearest];
            if (current.cost === Infinity) return null;
            waiting[nearest] = waiting.at(-1);
            waiting.pop();
        }
        const stops = [];
        for (let route = current; route; route = route.previous) stops.unshift(route.place);
        return { stops, cost: current.cost };
    }

    function connect(start, to) {
        const end = findEnd(to);
        if (start === end) return [];
        if (start.fresh && end.fresh && distance(start, end) < size / 2) return [start];
        const close = path => path && [start, ...path, end].filter(p => p.fresh || path.includes(p));
        const fresh = [start, end].filter(p => p.fresh).length;
        let best = close(bridge(start, end));
        // 막힌 구간이 드러나면 실제 개수를 반영해 경로를 다시 구한다. 예상과 실제가 같아지면 그것이 최소다.
        for (let i = 0; i < 40; i++) {
            const route = findRoute(start, end);
            if (!route || (best && fresh + route.cost >= best.length)) break;
            const parts = route.stops.slice(1).map((stop, k) => bridge(route.stops[k], stop));
            if (parts.includes(null)) continue;
            const path = close(parts.flat());
            if (isApart(path) && (!best || path.length < best.length)) best = path;
            if (path.length === fresh + route.cost) break;
        }
        return best;
    }

    const start = findEnd(from);
    return to => connect(start, to)?.map(({ u, v }) => toPoint(u, v)) ?? null;
}
