// Large archived datasets live in public/data and are fetched as JSON instead of being bundled as JS modules.
export async function loadStaticJson(path) {
    const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`);
    if (!response.ok) throw new Error(`Static data request failed (${response.status}): ${path}`);
    return response.json();
}
