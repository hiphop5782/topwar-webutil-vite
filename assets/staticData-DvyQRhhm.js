async function o(a){const t=await fetch(`/data/${a}`);if(!t.ok)throw new Error(`Static data request failed (${t.status}): ${a}`);return t.json()}export{o as l};
