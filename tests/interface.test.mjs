// What the planner's page shows: states of the travel sites, the log, the picture's data,
// the checks, the offer list, the trip form and the words. No browser is needed.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { SITES, siteFolder } from "../scripts/sites.mjs";
import { pagePolicy } from "../scripts/headers.mjs";
import { importFrom, readJson } from "./helpers.mjs";

const PARTNERS = ["airlink", "staylocal", "movearound", "experiences"];
const [{ AgentActivity }, { sceneFor }, { checksFor, CHECKED_TYPES }, { arrangeOffers, SORTS }, { Trip }, { readFields, requestFor }, { describe }, { t }] = await Promise.all(
  ["agent-activity", "scene-model", "checks", "offer-list", "trip", "trip-form", "route-view", "text"].map((name) => importFrom("planner", `js/${name}.js`)));
const catalogs = Object.fromEntries(await Promise.all(PARTNERS.map(async (name) => [name, await readJson(name, "offers.json")])));
const host = (name) => new URL(SITES[name].local).host;
const folder = siteFolder("planner");
const sources = async () => Object.fromEntries(await Promise.all(["site.js", ...(await readdir(path.join(folder, "js"))).map((name) => `js/${name}`)].map(async (name) => [name, await readFile(path.join(folder, name), "utf8")])));

const MAIN = { cities: [{ city: "Tashkent" }, { city: "Samarkand" }, { city: "Bukhara" }], start_date: "2027-03-15", days: 5, travellers: 2, budget: 1200, currency: "USD", level: "mid-range", interests: ["history", "food"] };
const OFFERS = ["SL-TAS-QUINCE-DBL", "SL-SAM-SAFFRON-DBL", "SL-SAM-LEDGER-DLX", "SL-BUK-HERON-DBL", "MA-TAS-SAM-0730-ECO", "MA-SAM-BUK-0950-ECO", "AL-BUK-TAS-PM-ECO", "LE-TAS-OLDCITY", "LE-SAM-REGISTAN"];

class Store {
  data = new Map();
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, value); }
  removeItem(key) { this.data.delete(key); }
}
async function planned({ storage = new Store(), ids = OFFERS, input = MAIN } = {}) {
  const requests = [];
  const fetcher = async (url) => { requests.push(url); return new Response(JSON.stringify(catalogs[PARTNERS.find((id) => new URL(url).origin === SITES[id].local)])); };
  const trip = new Trip({ storage, fetcher, now: () => new Date(2026, 11, 24, 12) });
  for (const name of PARTNERS) trip.recordConsent(host(name), "allow");
  assert.deepEqual(trip.setBrief(input).ok, true);
  assert.equal((await trip.build(ids)).ok, true);
  return { trip, storage, requests };
}

test("a site's state follows the consent card and the runtime's events", () => {
  const activity = new AgentActivity();
  const at = host("airlink");
  const seen = [];
  activity.onChange(() => seen.push(activity.stateOf("airlink")));
  activity.waiting(at, "Flights, please.");
  activity.decided(at, "allow");
  activity.trace({ phase: "start", kind: "remote_fetch", peerOrigin: at });
  activity.trace({ phase: "end", kind: "remote_fetch", status: "ok", peerOrigin: at, network: "caravanmesh_airlink", durationMs: 90 });
  activity.trace({ phase: "start", kind: "remote_call", peerOrigin: at, requestPayload: { user_message: { text: "Flights, please." } } });
  activity.trace({ phase: "end", kind: "remote_call", status: "ok", peerOrigin: at, durationMs: 1500 });
  activity.trace({ phase: "end", kind: "run" });
  assert.deepEqual([...new Set(seen)], ["waiting", "working", "answered"]);
  assert.equal(activity.stateOf("airlink"), "answered");
  assert.deepEqual(activity.log.map(({ kind }) => kind), ["consent", "consent", "discovery", "discovery", "request", "answer"]);
  assert.ok(activity.log.every((line) => line.host === at));
  assert.equal(activity.log.at(-1).text, "Answered in 1.5 s.");
});

test("a refusal and a failure stay visible, and an unfinished wait ends with the message", () => {
  const activity = new AgentActivity();
  activity.waiting(host("staylocal"), "Hotels");
  activity.decided(host("staylocal"), "decline");
  activity.trace({ phase: "end", kind: "remote_call", status: "error", peerOrigin: host("movearound"), durationMs: 20000, error: "Bearer sk-secret" });
  activity.waiting(host("experiences"), "Tours");
  activity.trace({ phase: "end", kind: "run" });
  assert.deepEqual(PARTNERS.map((name) => activity.stateOf(name)), ["idle", "declined", "unavailable", "idle"]);
  assert.doesNotMatch(JSON.stringify(activity.log), /sk-secret/);
});

test("events of unknown sites and other kinds change nothing", () => {
  const activity = new AgentActivity();
  activity.trace({ phase: "start", kind: "remote_call", peerOrigin: "evil.example" });
  activity.trace({ phase: "start", kind: "tool", peerOrigin: host("airlink") });
  assert.deepEqual([activity.log.length, activity.stateOf("airlink")], [0, "idle"]);
});

test("the log has the check and the result once for each new set of prices", async () => {
  const { trip } = await planned();
  const activity = new AgentActivity();
  activity.followTrip(trip);
  activity.followTrip(trip);
  assert.deepEqual(activity.log.map(({ kind }) => kind), ["check", "result"]);
  assert.match(activity.log[0].text, new RegExp(`^${OFFERS.length} offers checked`));
  assert.ok(activity.log[1].text.includes(trip.plan.name));
});

test("the picture's data: roads, offers by city and one entry for each day", async () => {
  const { trip } = await planned();
  const scene = sceneFor(trip);
  assert.deepEqual(scene.route, ["Tashkent", "Samarkand", "Bukhara", "Tashkent"]);
  assert.deepEqual(Object.values(scene.roads).map(({ state }) => state), ["ok", "ok", "ok"]);
  assert.equal(scene.cities.Samarkand.offers.staylocal, 2);
  assert.equal(scene.days.length, 5);
  assert.match(describe(scene, 2), /^Day 2, .*: Tashkent to Samarkand\.$/);
  assert.match(describe(scene, 0), /Tashkent, Samarkand, Bukhara, Tashkent/);
  assert.match(describe(sceneFor({ brief: null, plan: null, pool: [] }), 0), /these three cities/);
});

test("a missing journey and a conflict mark their roads, in the picture and in words", async () => {
  const { trip } = await planned({ ids: OFFERS.filter((id) => id !== "MA-SAM-BUK-0950-ECO") });
  const gap = sceneFor(trip);
  assert.equal(gap.roads["Bukhara|Samarkand"].state, "gap");
  assert.match(describe(gap, 0), /Bukhara – Samarkand: no transport yet/);
  const issue = { kind: "conflict", type: "overlap", message: "Late.", offer_ids: ["MA-TAS-SAM-0730-ECO"] };
  const conflict = sceneFor({ brief: trip.brief, pool: trip.pool, plan: { ...trip.plan, issues: [issue] } });
  assert.equal(conflict.roads["Samarkand|Tashkent"].state, "conflict");
  assert.match(describe(conflict, 0), /Samarkand – Tashkent: the times don't work/);
  const visit = sceneFor({ brief: trip.brief, pool: trip.pool, plan: { ...trip.plan, issues: [{ ...issue, offer_ids: ["LE-TAS-OLDCITY"] }] } });
  assert.equal(visit.cities.Tashkent.state, "conflict");
  assert.match(describe(visit, 0), /Tashkent: the times don't work/);
});

test("the list of checks covers every kind of problem the composer reports", async () => {
  const code = (await sources());
  const types = new Set(["js/composer.js", "js/schedule.js", "js/budget.js"].flatMap((name) => [...code[name].matchAll(/type: "(\w+)"/g)].map(([, type]) => type)));
  for (const [, type] of ["js/composer.js", "js/schedule.js"].flatMap((name) => [...code[name].matchAll(/issue\("(?:note|gap|conflict)", "(\w+)"/g)])) types.add(type);
  assert.ok(types.size > 5, [...types].join());
  assert.deepEqual([...types].filter((type) => !CHECKED_TYPES.includes(type)), []);
});

test("a check shows its worst result, and no limit is not a pass", () => {
  const plan = { budget: { limit: null }, issues: [{ type: "stay", kind: "note", message: "a" }, { type: "luggage", kind: "gap", message: "b" }] };
  const results = Object.fromEntries(checksFor(plan).map(({ id, result, messages }) => [id, [result, messages.length]]));
  assert.deepEqual([results.stay, results.budget, results.overlap], [["gap", 2], ["skipped", 0], ["ok", 0]]);
});

test("received offers can be sorted three ways and filtered by provider", async () => {
  const { trip } = await planned();
  const by = (sort, provider = "") => arrangeOffers(trip.pool, { travellers: 2, sort, provider });
  const prices = by("price").map(({ total }) => total.amount);
  assert.deepEqual(prices, prices.toSorted((a, b) => a - b));
  const times = by("time").map(({ time }) => time);
  assert.deepEqual(times, times.toSorted());
  assert.deepEqual([...new Set(by("provider", "staylocal").map(({ offer }) => offer.provider))], ["staylocal"]);
  assert.ok(SORTS.every((sort) => by(sort).length === OFFERS.length));
});

test("a saved plan opens again without a request, undo leaves it, and delete removes it", async () => {
  const { trip, storage, requests } = await planned();
  const asked = requests.length;
  const total = trip.plan.budget.total;
  assert.equal(trip.savePlan().ok, true);
  assert.equal(trip.swap("SL-SAM-SAFFRON-DBL", "SL-SAM-LEDGER-DLX").ok || trip.swap("SL-SAM-LEDGER-DLX", "SL-SAM-SAFFRON-DBL").ok, true);
  const changed = trip.plan.budget.total;
  assert.notEqual(changed, total);
  assert.equal(trip.openPlan().ok, true);
  assert.equal(trip.plan.budget.total, total);
  trip.undo();
  assert.equal(trip.plan.budget.total, changed);
  assert.equal(requests.length, asked);
  trip.clear();
  assert.deepEqual([trip.savedPlan, storage.data.size], [null, 0]);
  assert.equal(trip.openPlan().ok, false);
});

test("a damaged saved plan is ignored, and a browser that stores nothing is reported", async () => {
  const storage = new Store();
  storage.setItem("caravanmesh.saved.v1", "{broken");
  const { trip } = await planned({ storage });
  assert.equal(trip.savedPlan, null);
  storage.setItem = () => { throw new Error("full"); };
  assert.equal(trip.savePlan().ok, false);
});

test("the form's fields make a valid trip and a request with no personal data", () => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ city0: "Tashkent", nights0: "1", city1: "Samarkand", nights1: "2", city2: "", nights2: "1", start_date: "2027-03-15", travellers: "2", budget: "900", level: "mid-range", return_to_start: "yes" })) data.append(name, value);
  data.append("interests", "food");
  const trip = new Trip({ storage: new Store(), now: () => new Date(2026, 11, 24, 12) });
  assert.equal(trip.setBrief(readFields(data)).ok, true);
  assert.deepEqual([trip.brief.cities.length, trip.brief.days, trip.brief.budget, trip.brief.return_to_start], [2, 4, 900, true]);
  assert.equal(requestFor(trip.brief), "Plan my trip: Tashkent 1 night, Samarkand 2 nights, from Mon, 15 Mar 2027, 4 days, 2 people, mid-range comfort, interests: food, budget USD 900.");
  data.set("budget", ""); data.set("level", ""); data.delete("return_to_start");
  assert.equal(trip.setBrief(readFields(data)).ok, true);
  assert.deepEqual([trip.brief.budget ?? null, trip.brief.level ?? null, trip.brief.return_to_start], [null, null, false]);
});

test("the markup and the code use only texts that exist, and the markup says the same words", async () => {
  const words = await readJson("planner", "i18n/en.json");
  const find = (key) => key.split(".").reduce((part, name) => part?.[name], words);
  const html = await readFile(path.join(folder, "index.html"), "utf8");
  const marked = [...html.matchAll(/data-text="([\w.]+)"[^>]*>([^<]*)</g)];
  assert.ok(marked.length > 20);
  for (const [, key, text] of marked) assert.equal(find(key), text, key);
  const code = Object.values(await sources()).join("\n");
  for (const [, key] of code.matchAll(/\bt\("([\w.]+)"/g)) assert.equal(typeof find(key), "string", key);
  for (const [, key] of code.matchAll(/\bplural\("([\w.]+)"/g)) assert.deepEqual(Object.keys(find(key)), ["one", "other"], key);
  assert.throws(() => t("no.such.text"), /No text/);
  assert.throws(() => t("days.day"), /needs a value/);
});

test("the page has no second message field, and its fonts come from the site", async () => {
  const code = Object.values(await sources()).join("\n");
  const html = await readFile(path.join(folder, "index.html"), "utf8");
  assert.doesNotMatch(html + code, /<textarea|"textarea"|contenteditable|type: "text"|type="text"|innerHTML/i);
  const css = await readFile(path.join(folder, "styles.css"), "utf8");
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) assert.ok((await readFile(path.join(folder, url))).length > (url.endsWith(".svg") ? 100 : 1000), url);
  assert.doesNotMatch(css, /https?:/);
  assert.match(pagePolicy({ llmOrigins: [], partners: [], styles: { sheet: "", attributes: [] } }), /font-src 'self'/);
});

test("every view of the page loads", async () => {
  for (const [name, view] of Object.entries({ "trip-view": "TripView", "offers-view": "OffersView", "budget-view": "BudgetView", "agents-view": "AgentsView", girih: "girihBand", "route-map": "RouteMap", picture: "Picture", scene: "loadScene" })) {
    assert.equal(typeof (await importFrom("planner", `js/${name}.js`))[view], "function", name);
  }
});
