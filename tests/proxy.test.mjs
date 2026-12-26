// The Worker that pays for visitors' model calls: who may call it, what it sends to the
// provider, its limits and its refusals. The provider here is a stand-in.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Allowance, visitorOf } from "../proxy/allowance.js";
import { MAX_BODY, MAX_TOKENS } from "../proxy/request.js";
import worker from "../proxy/worker.js";
import { ROOT, SITES, paidRouter } from "../scripts/sites.mjs";
import { importFrom, readJson } from "./helpers.mjs";

const { LlmClient, isMockResponse } = await importFrom("planner", "runtime/llm.js");
const { isPublisherFundedRouter, selectTopRouter } = await importFrom("planner", "runtime/engine.js");

const MODEL = "alibaba/qwen3.8-flash";
const SITE = SITES.planner.production;
const ENDPOINT = "https://proxy.test/v1/chat/completions";
const TOOL = { type: "function", function: { name: "f", description: "d", parameters: { type: "object", properties: {} } } };
const chat = (extra = {}) => ({ model: MODEL, messages: [{ role: "user", content: "Hi" }], stream: true, ...extra });
const STREAM = `data: {"model":"${MODEL}","choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`;
const stream = () => new Response(STREAM, { headers: { "Content-Type": "text/event-stream", "X-Account": "acct-1" } });

/** The synchronous part of Durable Object storage, which the counter uses. */
function storage() {
  const map = new Map();
  return { map, kv: { get: (key) => map.get(key), put: (key, value) => map.set(key, value), delete: (key) => map.delete(key), list: () => map.entries() } };
}

function world(t, { provider = stream, vars = {}, now = () => new Date("2027-01-12T10:00:00Z") } = {}) {
  const sent = [];
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body), init });
    return provider();
  });
  const env = { ADDRESSES: "production", PROVIDER_URL: "https://provider.test/chat", MODEL, PROVIDER_KEY: "not-a-real-key", VISITOR_CALLS: "3", ALL_CALLS: "5", ...vars };
  const store = storage();
  const counter = new Allowance({ storage: store }, env, now);
  env.ALLOWANCE = { idFromName: (name) => name, get: () => ({ fetch: (url, init) => counter.fetch(new Request(url, init)) }) };
  const call = (body = chat(), { origin = SITE, address = "203.0.113.7", method = "POST", headers = {}, url = ENDPOINT } = {}) => worker.fetch(new Request(url, {
    method,
    headers: { ...(origin && { Origin: origin }), "Content-Type": "application/json", "CF-Connecting-IP": address, ...headers },
    ...(method === "POST" && { body: typeof body === "string" ? body : JSON.stringify(body) }),
  }), env);
  return { call, sent, store, env };
}

const refused = async (reply, status, words) => {
  assert.equal(reply.status, status);
  assert.match(reply.headers.get("Content-Type"), /^text\/plain/);
  assert.match(await reply.text(), words);
};

test("a call from each of the five sites reaches the provider with the proxy's key, and the reply comes back unchanged", async (t) => {
  const { call, sent } = world(t, { vars: { VISITOR_CALLS: "9", ALL_CALLS: "9" } });
  for (const { production } of Object.values(SITES)) {
    const reply = await call(chat(), { origin: production, headers: { Authorization: "Bearer from-the-browser", Cookie: "a=b" } });
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("Access-Control-Allow-Origin"), production);
    assert.equal(reply.headers.get("X-Account"), null);
    assert.equal(await reply.text(), STREAM);
  }
  assert.equal(sent.length, 5);
  assert.deepEqual(sent[0].headers, { "Content-Type": "application/json", Authorization: "Bearer not-a-real-key" });
  assert.equal(sent[0].init.redirect, "manual");
});

test("other sites, local pages and callers with no origin are refused before anything is counted or sent", async (t) => {
  const { call, sent, store } = world(t);
  for (const origin of ["https://evil.test", "null", "http://localhost:8081", `${SITE}.evil.test`, null]) {
    const reply = await call(chat(), { origin });
    assert.equal(reply.headers.get("Access-Control-Allow-Origin"), null);
    await refused(reply, 403, /CaravanMesh sites only/);
  }
  assert.equal(sent.length + store.map.size, 0);
});

test("the browser's preflight is answered for the five sites only", async (t) => {
  const { call } = world(t);
  const reply = await call(null, { method: "OPTIONS" });
  assert.equal(reply.status, 204);
  assert.equal(reply.headers.get("Access-Control-Allow-Methods"), "POST");
  assert.equal(reply.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  assert.equal((await call(null, { method: "OPTIONS", origin: "https://evil.test" })).status, 403);
  await refused(await call(null, { method: "GET" }), 405, /POST/);
  await refused(await call(chat(), { url: "https://proxy.test/v1/models" }), 404, /Not found/);
});

test("the proxy sets the length of the answer, and drops every field it does not know", async (t) => {
  const { call, sent } = world(t);
  await call(chat({ tools: [{ ...TOOL, extra: 1 }], max_tokens: 100000, n: 8, web_search: true, messages: [{ role: "user", content: "Hi", cache: 1 }] }));
  assert.deepEqual(sent[0].body, {
    model: MODEL, messages: [{ role: "user", content: "Hi" }], stream: true, max_tokens: MAX_TOKENS, tools: [TOOL], tool_choice: "auto",
  });
});

test("another model, a request that is too large and a broken request are refused and not counted", async (t) => {
  const { call, sent, store } = world(t);
  await refused(await call(chat({ model: "other/expensive" })), 400, /one model only/);
  await refused(await call(chat({ messages: [{ role: "user", content: "я".repeat(MAX_BODY / 2 + 1) }] })), 413, /too long.*New chat/);
  await refused(await call("{"), 400, /not JSON/);
  for (const messages of [[], undefined, [{ role: "user", content: [{ type: "image_url" }] }], [{ role: "developer", content: "x" }], [{ role: "tool", content: "x" }], [null]]) {
    await refused(await call(chat({ messages })), 400, /could not read/);
  }
  await refused(await call(chat({ tools: [{ type: "web_search" }] })), 400, /not a function/);
  await refused(await call("a=1", { headers: { "Content-Type": "text/plain" } }), 415, /JSON/);
  assert.equal(sent.length + store.map.size, 0);
});

test("a visitor who used up the day's calls gets a clear 429, others go on, and the next day starts again", async (t) => {
  let now = new Date("2027-01-12T23:59:00Z");
  const { call, sent, store } = world(t, { now: () => now });
  for (let i = 0; i < 3; i++) assert.equal((await call()).status, 200);
  const reply = await call();
  assert.equal(reply.headers.get("Access-Control-Allow-Origin"), SITE);
  await refused(reply, 429, /used today's free messages.*add your own key/);
  assert.equal((await call(chat(), { address: "203.0.113.8" })).status, 200);
  assert.equal(sent.length, 4);
  assert.doesNotMatch(JSON.stringify([...store.map]), /203\.0\.113/, "no address is stored");
  now = new Date("2027-01-13T00:00:01Z");
  assert.equal((await call()).status, 200);
  assert.equal(store.map.size, 3, "yesterday's counts are deleted");
});

test("both limits hold when many calls come at once", async (t) => {
  const many = world(t);
  const replies = await Promise.all(Array.from({ length: 12 }, (_, i) => many.call(chat(), { address: `203.0.113.${i}` })));
  assert.deepEqual(replies.map(({ status }) => status).sort(), [...Array(5).fill(200), ...Array(7).fill(429)]);
  assert.equal(many.sent.length, 5);
  await refused(await many.call(chat(), { address: "203.0.113.99" }), 429, /on this site are used up/);
  t.mock.restoreAll();
  const one = world(t);
  await Promise.all(Array.from({ length: 12 }, () => one.call()));
  assert.equal(one.sent.length, 3);
});

test("one IPv6 network is one visitor", () => {
  assert.equal(visitorOf("2001:DB8:1:2:aaaa:bbbb:cccc:dddd"), "2001:db8:1:2");
  assert.equal(visitorOf("2001:db8:0001:2::1"), "2001:db8:1:2");
  assert.equal(visitorOf("2001:db8::1"), "2001:db8:0:0");
  assert.equal(visitorOf("::1"), "0:0:0:0");
  assert.equal(visitorOf("203.0.113.7"), "203.0.113.7");
  assert.equal(visitorOf(""), "unknown");
});

test("the provider's own words never reach the visitor", async (t) => {
  const cases = [
    [401, 503, /isn't available/], [402, 429, /^The free messages on this site are used up\. To/], [429, 429, /busy/], [500, 503, /isn't available/], [302, 503, /isn't available/],
  ];
  for (const [status, shown, words] of cases) {
    const { call } = world(t, { provider: () => new Response("account acct-1 has no credit", { status, headers: { Location: "https://elsewhere.test" } }) });
    const reply = await call();
    assert.doesNotMatch(await reply.clone().text(), /acct-1/);
    await refused(reply, shown, words);
    t.mock.restoreAll();
  }
  const { call } = world(t, { provider: () => { throw new TypeError("not-a-real-key"); } });
  await refused(await call(), 503, /isn't available/);
});

test("with no key, or with a counter that fails, nothing is sent", async (t) => {
  const { call, sent, env } = world(t);
  env.ALLOWANCE = { idFromName: () => "all", get: () => ({ fetch: async () => new Response("no", { status: 500 }) }) };
  await refused(await call(), 503, /isn't available/);
  env.PROVIDER_KEY = "";
  await refused(await call(), 503, /isn't available/);
  assert.equal(sent.length, 0);
});

test("the runtime's own client works through the proxy without a key, and shows a refusal as written", async (t) => {
  const { call } = world(t);
  const provider = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, init) => {
    if (String(url) !== ENDPOINT) return provider(url, init);
    assert.equal(new Headers(init.headers).get("Authorization"), null);
    return call(init.body, { headers: init.headers });
  });
  const client = new LlmClient({ baseUrl: "https://proxy.test/v1", apiKey: "a-visitors-key", publisherFunded: true });
  const messages = [
    { role: "system", content: "s" }, { role: "user", content: "Hi" },
    { role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name: "f", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "1", name: "f", content: "r" },
  ];
  const ask = () => client.chat({ model: MODEL, messages, tools: [TOOL] });
  for (let i = 0; i < 3; i++) assert.equal((await ask()).content, "Hello");
  await assert.rejects(ask(), /You've used today's free messages/);
});

test("with the proxy a visitor needs no key, and a visitor's own key never goes to it", async () => {
  const manifest = await readJson("planner", "agent-manifest.json");
  assert.equal(manifest.llm_router.publisher_funded, undefined);
  manifest.llm_router = paidRouter(manifest.llm_router, "https://proxy.test");
  assert.ok(isPublisherFundedRouter(manifest, "https://proxy.test/v1"));
  const free = selectTopRouter(manifest, "", "");
  assert.equal(free.baseUrl, "https://proxy.test/v1");
  assert.equal(free.publisherFunded, true);
  const own = selectTopRouter(manifest, "", "a-visitors-key");
  assert.equal(own.baseUrl, manifest.llm_router.byok_router);
  assert.equal(own.publisherFunded, false);
  assert.throws(() => paidRouter({}, "https://proxy.test/v1"), /without a path/);
  assert.throws(() => paidRouter({}, "http://proxy.test"), /HTTPS/);
});

test("the settings hold the networks' model and no key", async () => {
  const text = await readFile(path.join(ROOT, "proxy/wrangler.jsonc"), "utf8");
  const settings = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  assert.equal(settings.vars.PROVIDER_KEY, undefined);
  assert.equal(settings.vars.ADDRESSES, "production");
  for (const [name, { network }] of Object.entries(SITES)) {
    const source = await readFile(path.join(ROOT, "sites", name, `${network}.hocon`), "utf8");
    const models = new Set([...source.matchAll(/"?model_name"?\s*[=:]\s*"([^"]+)"/g)].map((match) => match[1]));
    assert.deepEqual([...models], [settings.vars.MODEL], name);
  }
  for (const file of await readdir(path.join(ROOT, "proxy"))) assert.doesNotMatch(file, /^\.(dev\.vars|env)/);
});

test("while the account cannot pay, a script answers, and the runtime does not take it for a real model", async (t) => {
  for (const [status, key] of [[402, "k"], [401, "k"], [403, "k"], [200, ""]]) {
    const { call, sent } = world(t, { vars: { DEMO_REPLIES: "on", PROVIDER_KEY: key }, provider: () => (status === 200 ? stream() : new Response("acct-1 is empty", { status })) });
    const reply = await call();
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("Access-Control-Allow-Origin"), SITE);
    const text = await reply.text();
    assert.match(text, /can only read|can't help/);
    assert.doesNotMatch(text, /acct-1/);
    assert.equal(isMockResponse(false, null, JSON.parse(text.slice(6, text.indexOf("\n"))).model), true);
    assert.equal(sent.length, key ? 1 : 0);
    t.mock.restoreAll();
  }
});

test("the script stays silent when a paid model answers, when the provider is only busy, and when it is off", async (t) => {
  const paid = world(t, { vars: { DEMO_REPLIES: "on" } });
  assert.equal(await (await paid.call()).text(), STREAM);
  t.mock.restoreAll();
  const busy = world(t, { vars: { DEMO_REPLIES: "on" }, provider: () => new Response("", { status: 429 }) });
  await refused(await busy.call(), 429, /busy/);
  t.mock.restoreAll();
  const off = world(t, { vars: { DEMO_REPLIES: "off" }, provider: () => new Response("", { status: 402 }) });
  await refused(await off.call(), 429, /free messages on this site are used up/);
});
