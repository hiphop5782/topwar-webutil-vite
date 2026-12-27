import { handleCharacterFile } from './character-files.js';

const API = "https://api.github.com/repos/hiphop5782/topwar-json";
const ROOTS = new Set(["power", "realpower", "overall", "cross-pvp", "generated", "servers", "liondance", "kartz", "allianceDefense", "chunks"]);
const HISTORY_PATH = "_history/servers-7d.json";
const SHA = /^[a-f0-9]{40}$/;

function failure(code, stage, status) {
    return Object.assign(new Error(code), { diagnosticCode: code, stage, upstreamStatus: status });
}

function permittedPath(path) {
    const segments = path.split("/");
    if (segments.some(segment => !segment || segment.startsWith(".") || !/^[a-zA-Z0-9_.-]+$/.test(segment))) return false;
    const dataFile = /\.(json|part|txt|chunk)(?:[.-]?\d+)?$/.test(segments.at(-1));
    return path === "index.json" || path === "servers.json" || path === HISTORY_PATH || (segments.length > 1 && ROOTS.has(segments[0]) && dataFile);
}

function reply(body, status, origin, extra = {}) {
    const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff", ...extra });
    if (origin) {
        headers.set("Access-Control-Allow-Origin", origin);
        headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Accept, Content-Type");
    }
    return new Response(body, { status, headers });
}

async function github(path, env, raw = false, repo = "topwar-json") {
    const stage = raw ? "file" : path.startsWith("commits?") ? "history" : "head";
    let response;
    let target = new URL(`${API.replace(/topwar-json$/, repo)}/${path}`);
    const signal = AbortSignal.timeout(15000);
    try {
        for (let redirects = 0; ; redirects++) {
            response = await fetch(target.href, {
                headers: {
                    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
                    Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
                    "User-Agent": "topwar-json-worker"
                },
                redirect: "manual",
                signal
            });
            if (![301, 302, 303, 307, 308].includes(response.status)) break;
            const location = response.headers.get("Location");
            await response.body?.cancel();
            if (!location || redirects >= 3) throw failure("github_redirect_error", stage);
            target = new URL(location, target);
            if (target.origin !== "https://api.github.com" || target.username || target.password) throw failure("github_redirect_blocked", stage);
        }
    } catch (error) {
        if (error.diagnosticCode) throw error;
        throw failure(error?.name === "TimeoutError" ? "github_timeout" : "github_network_error", stage);
    }
    if (!response.ok) {
        const limited = response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0";
        await response.body?.cancel();
        const code = limited ? "github_rate_limited" : ({ 401: "github_unauthorized", 403: "github_forbidden", 404: "github_not_found", 422: "github_invalid_ref" }[response.status] || "github_upstream_error");
        throw failure(code, stage, response.status);
    }
    return response;
}

function file(path, ref, env, repo = "topwar-json") {
    return github(`contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`, env, true, repo);
}

function resolveSource(path) {
    const aliases = { "api/servers": "servers/servers-object-compact.json", "api/servers/compact": "servers/servers-object-compact.json", "api/servers/popular": "servers/servers-object-popular.json" };
    if (aliases[path]) return { repo: "topwar-json", path: aliases[path] };
    const power = /^api\/realpower\/([1-9][0-9]{0,5})$/.exec(path);
    if (power) return { repo: "topwar-json", path: `realpower/${power[1]}.json` };
    const dynamic = /^data\/(topwar-json|topwar-thief|topwar-reward-finder)\/(.+)$/.exec(path);
    return dynamic ? { repo: dynamic[1], path: dynamic[2] } : { repo: "topwar-json", path };
}

function permittedSource(repo, path) {
    if (repo === "topwar-json") return permittedPath(path);
    return path.startsWith("data/") && path.endsWith(".json") && path.split("/").every(segment => /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(segment));
}

// Cache keys exclude caller-supplied timestamps and never contain the GitHub token.
async function cached(cache, key, ttl, ctx, produce) {
    let hit;
    try { hit = await cache.match(key); } catch { throw failure("cache_read_error", "cache"); }
    if (hit) return hit;
    const response = await produce();
    const stored = new Response(response.body, { headers: { "Content-Type": response.headers.get("Content-Type") || "text/plain; charset=utf-8", "Cache-Control": `public, max-age=${ttl}` } });
    ctx.waitUntil(cache.put(key, stored.clone()).catch(() => console.error("TopWar cache write failed")));
    return stored;
}

async function serve(path, revision, url, env, ctx) {
    const cache = caches.default;
    const key = suffix => new Request(`${url.origin}/__topwar_cache_v1/${suffix}`);
    if (path === HISTORY_PATH) {
        return cached(cache, key("history-7d"), 3600, ctx, async () => {
            const until = new Date(Date.now() - 7 * 86400000).toISOString();
            const commits = await (await github(`commits?sha=main&path=servers%2Fservers-object.json&until=${encodeURIComponent(until)}&per_page=1`, env)).json();
            if (!Array.isArray(commits)) throw failure("invalid_history", "history");
            if (commits.length === 0) return Response.json(null);
            const sha = commits[0]?.sha;
            if (!SHA.test(sha || "")) throw failure("invalid_history_sha", "history");
            return file("servers/servers-object.json", sha, env);
        });
    }

    let ref = revision.startsWith("git:") ? revision.slice(4) : null;
    if (ref !== null && !SHA.test(ref)) return null;
    if (!ref) {
        const response = await cached(cache, key("head-main"), 60, ctx, async () => {
            const commit = await (await github("commits/main", env)).json();
            if (!SHA.test(commit?.sha || "")) throw failure("invalid_head_sha", "head");
            return Response.json({ sha: commit.sha });
        });
        ref = (await response.json()).sha;
    }

    return cached(cache, key(`${ref}/${path}`), 86400, ctx, async () => {
        const response = await file(path, ref, env);
        if (path !== "index.json") return response;
        const index = await response.json();
        if (!index || typeof index !== "object" || !index.datasets) throw failure("invalid_data_index", "index");
        // Existing FE passes revision to every dataset and chunk request.
        return Response.json({ ...index, sourceRevision: index.revision, revision: `git:${ref}` });
    });
}


// Asset requests are isolated from the existing JSON routes.
const ASSET_REPO = "topwar-assets";
const ASSET_GROUPS = new Map(Object.entries({
    castle:"기지 외관", "army-line":"대열 외관", "city-effect":"기지 효과",
    "castle-halo":"기지 오라", "transport-effect":"이동 효과",
    "march-enigma":"행군 참여", "castle-enigma":"수호 효과"
}));
const assetError = (status, message) => Object.assign(new Error(message), {assetStatus:status});
const assetJSON = (value, status=200) => reply(JSON.stringify(value),status,null,{"Content-Type":"application/json"});

async function assetWrite(env, path, payload, method="POST") {
    const stage=path.split("/")[0];
    for (let attempt=0; attempt<2; attempt++) {
        let res;
        try {
            // Compatible with Workers predating fetch_redirect_error. Never follow a write redirect.
            res = await fetch("https://api.github.com/repos/hiphop5782/topwar-assets/git/"+path,{
                method, redirect:"manual", signal:AbortSignal.timeout(20000),
                headers:{"Authorization":"Bearer "+env.GITHUB_TOKEN, "Content-Type":"application/json","User-Agent":"topwar-assets"},
                body:JSON.stringify(payload)
            });
        } catch (error) {
            throw assetError(502,"GitHub "+stage+" request "+(error.name==="TimeoutError"?"timeout":"failed"));
        }
        if (res.ok) {
            try { return await res.json(); }
            catch { throw assetError(502,"GitHub "+stage+" invalid JSON"); }
        }
        await res.body?.cancel();
        if (!attempt && res.status>=500 && (stage==="blobs" || stage==="trees")) continue;
        const limited=res.status===429 || res.headers.get("x-ratelimit-remaining")==="0";
        throw assetError(limited?429:[409,422].includes(res.status)?409:502,
            "GitHub "+stage+" HTTP "+res.status+(limited?" rate limited":""));
    }
}

function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value==="object")
        return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
    return value;
}

async function assetUpload(request,env,inspect) {
    const encode = value=>new TextEncoder().encode(value);
    if (request.headers.get("Content-Type")?.split(";")[0]!=="application/json") return assetJSON({error:"JSON required"},415);
    const size=Number(request.headers.get("Content-Length"));
    if (!size || size>4000000) return assetJSON({error:"Invalid size"},413);
    const body=await request.json().catch(()=>null);
    if (!body || !ASSET_GROUPS.has(body.category) || (!inspect && (!Array.isArray(body.items) ||
        !body.items.length || body.items.length>16 || !Number.isFinite(Date.parse(body.generatedAt)) ||
        Date.parse(body.generatedAt)>Date.now()+300000))) return assetJSON({error:"Invalid batch"},400);
    const category=body.category, stamp=inspect?null:new Date(body.generatedAt).toISOString();
    const base="apperance/"+category+"/";
    let head;
    try { head=await (await github("commits/main",env,false,ASSET_REPO)).json(); }
    catch(error) {
        if (error.upstreamStatus!==409) throw error;
        if (inspect) return assetJSON({items:[],hashes:{},revision:null});
        const init=await fetch("https://api.github.com/repos/hiphop5782/topwar-assets/contents/apperance/index.json",{
            method:"PUT",redirect:"manual",signal:AbortSignal.timeout(15000),
            headers:{Authorization:"Bearer "+env.GITHUB_TOKEN,"User-Agent":"topwar-assets","Content-Type":"application/json"},
            body:JSON.stringify({message:"Initialize appearance catalog",content:btoa('{"version":1,"categories":{},"total":0}')})
        });
        if(!init.ok) throw assetError(409,"Cannot initialize repository");
        head=await (await github("commits/main",env,false,ASSET_REPO)).json();
    }
    const treeSha=head.commit.tree.sha;
    const listing=await (await github("git/trees/"+treeSha+"?recursive=1",env,false,ASSET_REPO)).json();
    if (listing.truncated) throw assetError(502,"Incomplete catalog");
    const paths=new Map(listing.tree.map(row=>[row.path,row.sha]));
    const read=async(path,initial)=>paths.has(path)?(await file(path,head.sha,env,ASSET_REPO)).json():initial;
    const index=await read("apperance/index.json",{version:1,categories:{}});
    const data=await read(base+"data.json",{category,name:ASSET_GROUPS.get(category),items:[]});
    if (inspect) {
        const hashes=Object.fromEntries(listing.tree.filter(e=>e.path.startsWith(base+"images/"))
            .map(e=>[e.path.slice(base.length),e.sha]));
        return assetJSON({items:data.items,hashes,generatedAt:data.generatedAt,revision:head.sha});
    }
    const rows=new Map(data.items.map(item=>[String(item.id),item]));
    const changes=[], skipped=[], seen=new Set();
    const times=new Map(data.items.map(r=>[String(r.id),r.surveyedAt || data.generatedAt]));
    const duplicate=new Set(body.items.filter((r,i)=>body.items.some((q,j)=>i!==j && String(q?.record?.id)===String(r?.record?.id))).map(r=>String(r?.record?.id)));
    let accepted=0;
    for (const input of body.items) {
        const row=input?.record, id=String(row?.id), png=input?.png;
        if (!/^\d{1,15}$/.test(id) || seen.has(id) || duplicate.has(id) || !row.name || row.metadataError ||
            row.image!=="images/"+id+".png" || typeof png!=="string" || png.length>600000 ||
            !png.startsWith("iVBORw0KGgo") || input.ok!==true ||
            [row.ownBuff,row.equipBuff].some(list=>list!=null && (!Array.isArray(list)||list.some(b=>b?.resolved===false)))) {
            skipped.push(id); continue;
        }
        let bytes;
        try { const raw=atob(png); bytes=new Uint8Array(raw.length); for(let j=0;j<raw.length;j++) bytes[j]=raw.charCodeAt(j); } catch { skipped.push(id); continue; }
        if (bytes.length<57 || ![73,69,78,68,174,66,96,130].every((v,i)=>bytes[bytes.length-8+i]===v)) {
            skipped.push(id); continue;
        }
        seen.add(id);
        const old=rows.get(id), next={...old,...row};
        if (["transport-effect","march-enigma","castle-enigma"].includes(category))
            for(const field of ["ownBuff","equipBuff"]) if(old?.[field]) next[field]=old[field];
        const path=base+row.image;
        const current=paths.get(path) || null;
        if(input.previous!==current || (old && Date.parse(times.get(id))>Date.parse(stamp))) {
            skipped.push(id); continue;
        }
        delete next.surveyedAt;
        const header=encode("blob "+bytes.length+"\0");
        const blob=new Uint8Array(header.length+bytes.length);
        blob.set(header); blob.set(bytes,header.length);
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",blob)),b=>b.toString(16).padStart(2,"0")).join("");
        if (paths.get(path)!==hash) {
            const uploaded=await assetWrite(env,"blobs",{content:png,encoding:"base64"});
            if(uploaded.sha!==hash) throw assetError(502,"Image verification failed");
            changes.push({path,mode:"100644",type:"blob",sha:hash});
        } else {
            const prior={...old};
            delete prior.surveyedAt;
            if(JSON.stringify(canonical(prior))===JSON.stringify(canonical(next))) continue;
        }
        next.surveyedAt=stamp;
        rows.set(id,next);
        accepted++;
    }
    if (!accepted) return assetJSON({accepted,skipped,commit:null});
    data.items=[...rows.values()].map(row=>row.surveyedAt || !data.generatedAt ? row : {...row,surveyedAt:data.generatedAt});
    data.count=rows.size;
    data.generatedAt=Date.parse(data.generatedAt)>Date.parse(stamp)?data.generatedAt:stamp;
    index.categories[category]={name:data.name,data:category+"/data.json",count:data.count};
    index.total=Object.values(index.categories).reduce((n,row)=>n+row.count,0);
    index.generatedAt=Date.parse(index.generatedAt)>Date.parse(stamp)?index.generatedAt:stamp;
    for(const [path,value] of [[base+"data.json",data],["apperance/index.json",index]])
        changes.push({path,mode:"100644",type:"blob",content:JSON.stringify(value,null,2)});
    const tree=await assetWrite(env,"trees",{base_tree:treeSha,tree:changes});
    const commit=await assetWrite(env,"commits",{message:"Update "+category+" ("+accepted+")",tree:tree.sha,parents:[head.sha]});
    await assetWrite(env,"refs/heads/main",{sha:commit.sha,force:false},"PATCH");
    return assetJSON({accepted,skipped,commit:commit.sha});
}

const ASSET_HOST="assets.progamer.info";

async function assetPost(request,url,env) {
    const origin=request.headers.get("Origin");
    if(url.hostname!==ASSET_HOST || !/^https:\/\/[a-z0-9-]+\.(topwargame\.com|topwarapp\.com)$/.test(origin || ""))
        return reply(null,403);
    const headers={"Access-Control-Allow-Origin":origin,"Vary":"Origin","Cache-Control":"no-store",
        "Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type",
        "Content-Type":"application/json","X-Content-Type-Options":"nosniff"};
    const out=(status,value)=>new Response(value?JSON.stringify(value):null,{status,headers});
    if(request.method==="OPTIONS") return out(204);
    if(request.method!=="POST") return out(405);
    if(!env.GITHUB_TOKEN) return out(503,{error:"Upload not configured"});
    try {
        const response=await assetUpload(request,env,url.pathname==="/assets/inspect");
        return new Response(response.body,{status:response.status,headers});
    } catch(error) {
        const reason=error.assetStatus?error.message:error.diagnosticCode?
            [error.diagnosticCode,error.stage,error.upstreamStatus].filter(Boolean).join(" "):"Asset processing failed";
        console.error("Asset sync:",reason);
        return out(error.assetStatus || 502,{error:reason});
    }
}

async function assetRoute(request,url,env,ctx,allowed) {
    try {
        if(url.pathname==="/assets/upload" || url.pathname==="/assets/inspect")
            return assetPost(request,url,env);
        const origin=request.headers.get("Origin");
        if(origin && !allowed.has(origin)) return reply(null,403);
        const path=url.pathname.slice("/assets/".length);
        const match=/^apperance\/([a-z-]+)\/(data\.json|images\/\d{1,15}\.png)$/.exec(path);
        if(path!=="apperance/index.json" && !(match && ASSET_GROUPS.has(match[1]))) return reply(null,404,origin);
        if(request.method==="OPTIONS") return reply(null,204,origin);
        if(!["GET","HEAD"].includes(request.method)) return reply(null,405,origin);
        if(!env.GITHUB_TOKEN) return reply(null,503,origin);
        const png=path.endsWith(".png");
        const type=png?"image/png":"application/json; charset=utf-8";
        const key=new Request(url.origin+"/__tw_assets_v1/"+path);
        const result=await cached(caches.default,key,png?300:60,ctx,async()=>{
            const raw=await file(path,"main",env,ASSET_REPO);
            return new Response(raw.body,{headers:{"Content-Type":type}});
        });
        return reply(request.method==="HEAD"?null:result.body,200,origin,{"Content-Type":type,"Cache-Control":"public, max-age=60"});
    } catch(err) {
        const status=err.assetStatus || (err.upstreamStatus===404?404:502);
        return assetJSON({error:err.assetStatus?err.message:"Asset request failed"},status);
    }
}

export default {
    async fetch(request, env, ctx) {
        if (new URL(request.url).pathname.startsWith('/character-files/')) return handleCharacterFile(request, env);
        const origin = request.headers.get("Origin");
        const allowed = new Set(String(env.ALLOWED_ORIGINS || "https://www.progamer.info,https://datahub.progamer.info,https://sysout.co.kr,https://topwar.sysout.co.kr,https://www.sysout.co.kr,http://localhost:5656").split(",").map(value => value.trim()));
        const url = new URL(request.url);
        if (url.hostname===ASSET_HOST) {
            if (url.pathname==="/my-ip" && request.method==="GET") return assetJSON({ip:request.headers.get("CF-Connecting-IP")});
            if (!url.pathname.startsWith("/assets/") && url.pathname!=="/health") return reply(null,404);
        }
        if (url.pathname.startsWith("/assets/")) return assetRoute(request,url,env,ctx,allowed);
        if (url.pathname === "/health" && request.method === "GET") return reply(JSON.stringify({ ok: true, service: "topwar-api" }), 200, allowed.has(origin) ? origin : null, { "Content-Type": "application/json" });
        if (!origin || !allowed.has(origin)) return reply("Forbidden", 403);
        if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) return reply("Method not allowed", 405, origin, { Allow: "GET, HEAD, OPTIONS" });

        let path;
        try { path = decodeURIComponent(url.pathname.slice(1)); } catch { return reply("Invalid path", 400, origin); }
        const source = resolveSource(path);
        path = source.path;
        if (!permittedSource(source.repo, path)) return reply("Not found", 404, origin);
        if (request.method === "OPTIONS") {
            const method = request.headers.get("Access-Control-Request-Method");
            const headers = (request.headers.get("Access-Control-Request-Headers") || "").toLowerCase().split(",").map(value => value.trim()).filter(Boolean);
            if (!["GET", "HEAD"].includes(method) || headers.some(header => !["accept", "content-type"].includes(header))) return reply("Forbidden", 403, origin);
            return reply(null, 204, origin, { "Access-Control-Max-Age": "3600" });
        }
        if (!env.GITHUB_TOKEN) return reply("Server configuration error", 503, origin);
        try {
            // Optional binding: enable only after measuring normal bulk requests/shared IPs.
            if (env.DATA_RATE_LIMITER) {
                const { success } = await env.DATA_RATE_LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
                if (!success) return reply("Too many requests", 429, origin, { "Retry-After": "60" });
            }
            const response = source.repo === "topwar-json"
                ? await serve(path, url.searchParams.get("revision") || "", url, env, ctx)
                : await cached(caches.default, new Request(`${url.origin}/__topwar_cache_v1/${source.repo}/${path}`), 120, ctx, () => file(path, "main", env, source.repo));
            if (!response) return reply("Invalid revision", 400, origin);
            if (request.method === "HEAD") {
                // A cached response is a tee; waiting for cancellation can block until its sibling is consumed.
                response.body?.cancel().catch(() => {});
                return reply(null, 200, origin);
            }
            // A file read at a commit SHA never changes (new data arrives under a new SHA from the uncached index.json),
            // so the browser may keep it: return visits skip re-downloading e.g. the ~11MB overall snapshot.
            const revision = url.searchParams.get("revision") || "";
            const pinned = source.repo === "topwar-json" && path !== "index.json" && path !== HISTORY_PATH && revision.startsWith("git:") && SHA.test(revision.slice(4));
            return reply(response.body, 200, origin, { "Content-Type": path.endsWith(".json") ? "application/json; charset=utf-8" : "text/plain; charset=utf-8", ...(pinned && { "Cache-Control": "public, max-age=31536000, immutable" }) });
        } catch (error) {
            const diagnostic = { error: error.diagnosticCode || (error instanceof SyntaxError ? "invalid_upstream_json" : "worker_processing_error"), stage: error.stage || "worker" };
            if (error.upstreamStatus) diagnostic.upstreamStatus = error.upstreamStatus;
            console.error("TopWar upstream failed:", JSON.stringify(diagnostic));
            return reply(JSON.stringify(diagnostic), 502, origin, { "Content-Type": "application/json; charset=utf-8" });
        }
    }
};