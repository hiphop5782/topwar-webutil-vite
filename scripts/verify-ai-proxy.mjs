import assert from "node:assert/strict";
import worker from "../workers/ai-proxy/worker.js";
import { requestChat } from "../src/ai/chatClient.js";

const origin = "https://topwar.sysout.co.kr";
const endpoint = "https://proxy.example/api/chat";
const env = { OLLAMA_ORIGIN: "https://ollama.example", OLLAMA_MODEL: "qwen3:8b", CF_ACCESS_CLIENT_ID: "id", CF_ACCESS_CLIENT_SECRET: "secret" };
const upstream = [];
const realFetch = globalThis.fetch;
let upstreamReply = () => Response.json({ model: "qwen3:8b", message: { role: "assistant", content: JSON.stringify({ type: "reply", reply: "안녕하세요.", path: "", query: [], plan: null }) }, total_duration: 1 });

const call = (init = {}, path = "/api/chat", from = origin) => worker.fetch(new Request(`https://proxy.example${path}`, { method: "POST", ...init, headers: { "Content-Type": "application/json", ...(from ? { Origin: from } : {}), ...init.headers } }), env);
const validBody = { model: "llama-huge", stream: true, options: { num_predict: 99999, num_ctx: 131072 }, format: { type: "object" }, messages: [{ role: "user", content: "hi", images: ["x"] }] };

// The real chatbot request (long system prompt, examples, full 8-turn history) must fit the proxy limits.
globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.origin === "https://ollama.example") {
        upstream.push({ headers: options.headers, body: JSON.parse(options.body) });
        return upstreamReply();
    }
    assert.equal(url.pathname, "/api/chat");
    return worker.fetch(new Request(endpoint, { ...options, headers: { ...options.headers, Origin: origin } }), env);
};
const history = Array.from({ length: 8 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", text: "가".repeat(2000) }));
assert.deepEqual(await requestChat({ message: "안녕".repeat(500), language: "ko", history }), { type: "reply", reply: "안녕하세요." });
assert.equal(upstream.length, 1);

// Direct checks against the Worker.
let response = await call({ body: JSON.stringify(validBody) });
assert.equal(response.status, 200);
assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
assert.deepEqual(await response.json(), { message: { role: "assistant", content: JSON.stringify({ type: "reply", reply: "안녕하세요.", path: "", query: [], plan: null }) }, done: true });
const sent = upstream.at(-1);
assert.equal(sent.body.model, "qwen3:8b", "caller cannot pick the model");
assert.equal(sent.body.stream, false);
assert.equal(sent.body.options.num_predict, 512, "caller cannot raise output length");
assert.equal(sent.body.options.num_ctx, 8192);
assert.deepEqual(sent.body.messages, [{ role: "user", content: "hi" }], "extra fields such as images are dropped");
assert.equal(sent.headers["CF-Access-Client-Id"], "id");
assert.equal(sent.headers["CF-Access-Client-Secret"], "secret");

for (const path of ["/api/tags", "/api/pull", "/api/delete", "/api/generate", "/api/chat/x"]) assert.equal((await call({ body: JSON.stringify(validBody) }, path)).status, 404, path);
assert.equal((await call({ body: JSON.stringify(validBody) }, "/api/chat", null)).status, 403, "no Origin");
assert.equal((await call({ body: JSON.stringify(validBody) }, "/api/chat", "https://evil.example")).status, 403, "foreign Origin");
assert.equal((await call({ method: "GET", body: undefined })).status, 405);
assert.equal((await call({ body: "not json" })).status, 400);
assert.equal((await call({ body: JSON.stringify({ ...validBody, format: undefined }) })).status, 400, "format is required");
assert.equal((await call({ body: JSON.stringify({ ...validBody, messages: [] }) })).status, 400);
assert.equal((await call({ body: JSON.stringify({ ...validBody, messages: [{ role: "tool", content: "x" }] }) })).status, 400);
assert.equal((await call({ body: JSON.stringify({ ...validBody, messages: Array.from({ length: 41 }, () => ({ role: "user", content: "x" })) }) })).status, 400);
assert.equal((await call({ body: JSON.stringify({ ...validBody, messages: [{ role: "user", content: "x".repeat(97 * 1024) }] }) })).status, 413);
assert.equal((await call({ headers: { "Content-Type": "text/plain" }, body: JSON.stringify(validBody) })).status, 415);
assert.equal((await call({ body: JSON.stringify(validBody) }, "/ai/api/chat")).status, 200, "route prefix");

const preflight = (method, headers) => worker.fetch(new Request("https://proxy.example/api/chat", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers } }), env);
assert.equal((await preflight("POST", "content-type")).status, 204);
assert.equal((await preflight("DELETE", "content-type")).status, 403);
assert.equal((await preflight("POST", "authorization")).status, 403);

let limited = 0;
const limitedEnv = { ...env, AI_RATE_LIMITER: { limit: async () => ({ success: limited++ < 1 }) } };
const limitedCall = () => worker.fetch(new Request("https://proxy.example/api/chat", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(validBody) }), limitedEnv);
assert.equal((await limitedCall()).status, 200);
assert.equal((await limitedCall()).status, 429);

upstreamReply = () => new Response("ollama internal detail", { status: 500 });
response = await call({ body: JSON.stringify(validBody) });
assert.equal(response.status, 502);
assert.doesNotMatch(await response.text(), /internal detail/, "upstream errors are not echoed");
upstreamReply = () => { throw new TypeError("connect failed"); };
assert.equal((await call({ body: JSON.stringify(validBody) })).status, 502);
assert.equal((await worker.fetch(new Request("https://proxy.example/api/chat", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}" }), {})).status, 503, "missing OLLAMA_ORIGIN");

globalThis.fetch = realFetch;
console.log("AI proxy verification passed");
