const HEATMAP_DATA_URL =
    "https://raw.githubusercontent.com/hiphop5782/topwar-thief/refs/heads/main/data/heatmap.json";

const MAP_BOUNDS = Object.freeze({
    maxX: 815,
    maxY: 950,
});

// Landings almost never repeat an exact coordinate (2,913 landings on 2,908 coordinates when this was written),
// so counts are compared per 100×100 zone instead of per coordinate.
const ZONE_SIZE = 100;
const COLUMNS = Math.ceil((MAP_BOUNDS.maxX + 1) / ZONE_SIZE);
const ROWS = Math.ceil((MAP_BOUNDS.maxY + 1) / ZONE_SIZE);
// Below this many landings per zone the comparison with a random spread is too noisy to state a conclusion.
const MIN_MEAN_PER_ZONE = 5;


self.onmessage = async event => {
    if (event.data?.type !== "load") return;

    try {
        const response = await fetch(HEATMAP_DATA_URL, {
            method: "GET",
            cache: "default",
            headers: {
                Accept: "application/json",
            },
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        if (!Array.isArray(data?.locations)) {
            throw new Error("Invalid heatmap payload");
        }

        const zones = new Array(COLUMNS * ROWS).fill(0);
        let landings = 0;
        let coordinateCount = 0;

        for (const location of data.locations) {
            const x = Number(location?.x);
            const y = Number(location?.y);
            const count = Number(location?.count);

            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(count) || x < 0 || x > MAP_BOUNDS.maxX || y < 0 || y > MAP_BOUNDS.maxY || count <= 0) continue;

            zones[Math.floor(y / ZONE_SIZE) * COLUMNS + Math.floor(x / ZONE_SIZE)] += count;
            landings += count;
            coordinateCount += 1;
        }

        self.postMessage({
            type: "loaded",
            zoneSize: ZONE_SIZE,
            columns: COLUMNS,
            rows: ROWS,
            bounds: MAP_BOUNDS,
            zones,
            ...assessSpread(zones),
            totalEvents: toNonNegativeInteger(data.totalEvents) || landings,
            coordinateCount,
            updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
        });
    } catch {
        self.postMessage({ type: "error" });
    }
};


/*
 * Compares the interior zones with a purely random spread.
 * Edge zones are left out: they lie partly outside the map or on its rim, so they are low for reasons of shape.
 * For random (Poisson) landings the variance-to-mean ratio of zone counts is about 1, with a standard error of
 * about sqrt(2 / (zones - 1)); a ratio more than three standard errors above 1 means some zones really draw more.
 */
export function assessSpread(zones, columns = COLUMNS, rows = ROWS) {
    const interior = [];
    for (let row = 1; row < rows - 1; row++) {
        for (let column = 1; column < columns - 1; column++) interior.push(row * columns + column);
    }

    const counts = interior.map(index => zones[index]);
    const mean = counts.reduce((sum, value) => sum + value, 0) / counts.length;
    if (!(mean >= MIN_MEAN_PER_ZONE)) return { verdict: "insufficient", mean, dispersion: null, highZones: [], lowZones: [] };

    const variance = counts.reduce((sum, value) => sum + (value - mean) ** 2, 0) / counts.length;
    const dispersion = variance / mean;
    const randomLimit = 1 + 3 * Math.sqrt(2 / (counts.length - 1));
    // A zone stands out when it is more than about two random standard deviations (sqrt(mean)) from the mean.
    const deviation = 2 * Math.sqrt(mean);
    const highZones = interior.filter(index => zones[index] > mean + deviation);
    const lowZones = interior.filter(index => zones[index] < mean - deviation);

    return { verdict: dispersion > randomLimit ? "clustered" : "random", mean, dispersion, randomLimit, highZones, lowZones };
}


function toNonNegativeInteger(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0
        ? Math.round(number)
        : 0;
}
