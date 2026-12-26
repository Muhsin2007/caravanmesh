// Checks the folders that get published: the addresses in them and their headers.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { headersFor, parseHeaders } from "../scripts/preview.mjs";
import { LLM_ORIGINS, PROXY, ROOT, SITES, releaseFolder } from "../scripts/sites.mjs";

const PARTNERS = ["airlink", "staylocal", "movearound", "experiences"];
const ORIGINS = PARTNERS.map((name) => SITES[name].production);
const run = spawnSync(process.execPath, [path.join(ROOT, "scripts/release.mjs")], { encoding: "utf8" });
const read = (site, file) => readFile(path.join(releaseFolder("production", site), file), "utf8");
const headers = async (site, url) => headersFor(parseHeaders(await read(site, "_headers")), url);
const policy = async (site, url) => Object.fromEntries((await headers(site, url))["content-security-policy"]
  .split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]));

test("the release builds with production addresses only", async () => {
  assert.equal(run.status, 0, run.stderr);
  const manifest = JSON.parse(await read("planner", "agent-manifest.json"));
  assert.deepEqual(manifest.allowed_peers, ORIGINS);
  const providers = await read("planner", "js/providers.js");
  for (const origin of ORIGINS) assert.ok(providers.includes(`"${origin}/"`), origin);
  for (const [name, { network }] of Object.entries(SITES)) {
    for (const file of ["agent-manifest.json", `${network}.network.json`, `${network}.hocon`]) {
      assert.doesNotMatch(await read(name, file), /localhost|127\.0\.0\.1/, `${name}/${file}`);
    }
  }
});

test("a shared link shows a picture from the published address", async () => {
  const page = await read("planner", "index.html");
  const tag = (name) => page.match(new RegExp(`<meta property="${name}" content="([^"]*)">`))?.[1];
  assert.equal(tag("og:url"), `${SITES.planner.production}/`);
  assert.equal(tag("og:image"), `${SITES.planner.production}/assets/link-card.jpg`);
  const picture = await readFile(path.join(releaseFolder("production", "planner"), "assets/link-card.jpg"));
  assert.ok(picture.length <= 200 * 1024);
});

test("visitors need a key until the proxy is published, and their own key never goes to it", async () => {
  for (const name of Object.keys(SITES)) {
    const { llm_router: router } = JSON.parse(await read(name, "agent-manifest.json"));
    assert.equal(router.publisher_funded === true, PROXY.production !== "", name);
    assert.equal(router.base_url, PROXY.production ? `${PROXY.production}/v1` : router.byok_router, name);
    assert.ok(!PROXY.production || !router.byok_router.startsWith(PROXY.production), name);
  }
});

test("the page policy names the AI providers and the partners, and nothing looser", async () => {
  const planner = await policy("planner", "/");
  assert.deepEqual(planner["connect-src"], ["'self'", ...LLM_ORIGINS, ...(PROXY.production ? [PROXY.production] : []), ...ORIGINS]);
  assert.deepEqual(planner["frame-src"], ORIGINS);
  for (const name of PARTNERS) assert.deepEqual((await policy(name, "/"))["frame-src"], ["'none'"]);
  for (const name of Object.keys(SITES)) {
    const page = await policy(name, "/");
    assert.deepEqual(page["default-src"], ["'none'"]);
    assert.deepEqual(page["script-src"], ["'self'"]);
    assert.deepEqual(page["frame-ancestors"], ["'none'"]);
    assert.doesNotMatch(Object.values(page).flat().join(" "), /unsafe-inline|unsafe-eval|\*/);
  }
});

test("partners can frame the bridge and read the public files", async () => {
  for (const [name, { network }] of Object.entries(SITES)) {
    const bridge = await headers(name, "/bridge/action-bridge");
    assert.doesNotMatch(bridge["content-security-policy"], /frame-ancestors/);
    assert.equal(bridge["x-frame-options"], undefined);
    assert.equal((await headers(name, "/runtime/sandbox-worker.js"))["content-security-policy"],
      "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'");
    const file = await read(name, "_headers");
    for (const url of ["/agent-manifest.json", `/${network}.network.json`, "/links.json", "/agent-mcp.json"]) {
      assert.ok(file.includes(`\n${url}\n  Access-Control-Allow-Origin: *\n`), `${name}${url}`);
    }
  }
  for (const name of PARTNERS) {
    assert.ok((await read(name, "_headers")).includes("\n/offers.json\n  Access-Control-Allow-Origin: *\n"), name);
  }
});

test("each path gets one policy, within Cloudflare's limits", async () => {
  for (const name of Object.keys(SITES)) {
    const text = await read(name, "_headers");
    const rules = parseHeaders(text);
    assert.ok(rules.length <= 100);
    assert.ok(text.split("\n").every((line) => line.length <= 2000));
    for (const url of ["/", "/bridge/action-bridge", "/runtime/sandbox-worker.js"]) {
      assert.doesNotMatch(headersFor(rules, url)["content-security-policy"], /, default-src/);
    }
  }
});
