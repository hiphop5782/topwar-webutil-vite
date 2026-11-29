// Public gateway for the chatbot. Ollama has no authentication, so only this Worker may reach it.
const DEFAULT_ORIGINS = "https://www.progamer.info,https://sysout.co.kr,https://topwar.sysout.co.kr,https://www.sysout.co.kr,http://localhost:5656";
const MAX_BODY_BYTES = 96 * 1024;
const MAX_MESSAGES = 40;
const MAX_CONTENT = 12000;
const MAX_PREDICT = 512;
const ROLES = new Set(["system", "user", "assistant"]);

function reply(body, status, origin, extra = {}) {
    const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff", ...extra });
    if (origin) {
        headers.set("Access-Control-Allow-Origin", origin);
        headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type");
    }
    return new Response(body, { status, headers });
}

const json = (value, status, origin, extra) => reply(JSON.stringify(value), status, origin, { "Content-Type": "application/json; charset=utf-8", ...extra });

// Rebuilds the request from an allowlist so callers cannot pick models, raise limits or reach other Ollama APIs.
export function sanitizeChat(input, env = {}) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const { messages, format } = input;
    if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) return null;
    if (messages.some(item => !item || !ROLES.has(item.role) || typeof item.content !== "string" || item.content.length > MAX_CONTENT)) return null;
    if (!format || typeof format !== "object" || Array.isArray(format)) return null;
    return {
        model: env.OLLAMA_MODEL || "qwen3:8b", stream: false, think: false, format,
        options: { temperature: 0, num_ctx: 8192, num_predict: MAX_PREDICT },
        messages: messages.map(({ role, content }) => ({ role, content })),
    };
}

function upstreamHeaders(env) {
    const headers = { "Content-Type": "application/json" };
    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
        headers["CF-Access-Client-Id"] = env.CF_ACCESS_CLIENT_ID;
        headers["CF-Access-Client-Secret"] = env.CF_ACCESS_CLIENT_SECRET;
    }
    if (env.UPSTREAM_SECRET) headers["X-Proxy-Secret"] = env.UPSTREAM_SECRET;
    return headers;
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get("Origin");
        const allowed = new Set(String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map(value => value.trim()).filter(Boolean));
        const url = new URL(request.url);
        if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "topwar-ai" }, 200, allowed.has(origin) ? origin : null);
        if (!origin || !allowed.has(origin)) return reply("Forbidden", 403);
        // Suffix match lets the Worker sit on a route prefix such as api.progamer.info/ai/*.
        if (!url.pathname.endsWith("/api/chat")) return reply("Not found", 404, origin);
        if (request.method === "OPTIONS") {
            const headers = (request.headers.get("Access-Control-Request-Headers") || "").toLowerCase().split(",").map(value => value.trim()).filter(Boolean);
            if (request.headers.get("Access-Control-Request-Method") !== "POST" || headers.some(header => header !== "content-type")) return reply("Forbidden", 403, origin);
            return reply(null, 204, origin, { "Access-Control-Max-Age": "3600" });
        }
        if (request.method !== "POST") return reply("Method not allowed", 405, origin, { Allow: "POST, OPTIONS" });
        if (!env.OLLAMA_ORIGIN) return json({ error: "server_configuration" }, 503, origin);
        if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) return json({ error: "unsupported_media_type" }, 415, origin);
        if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413, origin);

        if (env.AI_RATE_LIMITER) {
            const { success } = await env.AI_RATE_LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
            if (!success) return json({ error: "rate_limited" }, 429, origin, { "Retry-After": "60" });
        }

        const text = await request.text();
        if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413, origin);
        let body;
        try { body = sanitizeChat(JSON.parse(text), env); } catch { body = null; }
        if (!body) return json({ error: "invalid_request" }, 400, origin);

        try {
            const response = await fetch(`${String(env.OLLAMA_ORIGIN).replace(/\/+$/, "")}/api/chat`, { method: "POST", headers: upstreamHeaders(env), body: JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(55000) });
            if (!response.ok) {
                console.error("Ollama upstream failed:", response.status);
                return json({ error: "upstream_failed", upstreamStatus: response.status }, 502, origin);
            }
            const result = await response.json();
            if (typeof result?.message?.content !== "string") return json({ error: "invalid_upstream" }, 502, origin);
            // Forward only what the chatbot reads; Ollama metadata stays private.
            return json({ message: { role: "assistant", content: result.message.content }, done: true }, 200, origin);
        } catch (error) {
            const timeout = error?.name === "TimeoutError";
            console.error("Ollama upstream error:", timeout ? "timeout" : error?.name || "unknown");
            return json({ error: timeout ? "upstream_timeout" : "upstream_unreachable" }, timeout ? 504 : 502, origin);
        }
    }
};
