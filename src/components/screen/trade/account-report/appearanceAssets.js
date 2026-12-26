// 외관 그림과 목록은 사이트에 묶지 않고 topwar-assets 저장소(assets.progamer.info)에서 받아 온다.
// 새 외관이 추가돼도 그 저장소만 갱신하면 계정 리포트에 바로 보인다.
const ASSET_BASE = (import.meta.env.VITE_ASSETS_URL || "https://assets.progamer.info").replace(/\/$/, "");

// 수집기 분류 key → topwar-assets의 apperance 아래 폴더
const CATEGORY_FOLDERS = { baseSkins: "castle", formationSkins: "army-line", baseEffects: "city-effect", baseAura: "castle-halo", marchEffects: "transport-effect", marchJoin: "march-enigma", guardianEffects: "castle-enigma" };

let loading = null;

async function loadFolder(folder) {
    const response = await fetch(`${ASSET_BASE}/apperance/${folder}/data.json`);
    if (!response.ok) throw new Error(`${folder} 외관 목록을 받지 못했습니다 (${response.status})`);
    const { items = [] } = await response.json();
    const byId = new Map(), byName = new Map();
    for (const item of items) {
        if (!item.image) continue;
        const url = `${ASSET_BASE}/apperance/${folder}/${item.image}`;
        byId.set(String(item.id), url);
        if (item.name && !byName.has(item.name)) byName.set(item.name, url);
    }
    return { byId, byName };
}

// 분류별 그림 주소 표. 한 번만 받아 페이지 안에서 다시 쓴다. 일부 분류가 실패해도 나머지는 보여 준다.
export function loadAppearanceImages() {
    loading ??= Promise.all(Object.entries(CATEGORY_FOLDERS).map(async ([key, folder]) => {
        try { return [key, await loadFolder(folder)]; }
        catch (error) { console.error(error); return [key, null]; }
    })).then(Object.fromEntries);
    return loading;
}

// 수집기의 id는 기지·대열 외관처럼 실제 번호인 분류도 있고 "CastleItem"처럼 이름뿐인 분류도 있어, id가 안 맞으면 이름으로 찾는다.
export function appearanceImage(images, categoryKey, item) {
    const table = images?.[categoryKey];
    if (!table || !item) return null;
    return table.byId.get(String(item.id)) || table.byName.get(item.name) || null;
}
