// What every provider must do in the same way: its catalog, its network and its bridge.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { ROOT, SITES } from "../scripts/sites.mjs";
import { contextFor, importFrom, loadSite, readJson } from "./helpers.mjs";
import { schemaProblems } from "./schema.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const schema = JSON.parse(await readFile(path.join(ROOT, "schemas/offer.schema.json"), "utf8"));
const PROVIDERS = {
  airlink: {
    reads: ["search_flights", "get_flight_details"],
    query: { passengers: 2, legs: [{ from: "Bukhara", to: "Tashkent", date: "2027-03-19" }] },
  },
  staylocal: {
    reads: ["search_stays", "get_stay_policy"],
    query: { guests: 2, stops: [{ city: "Samarkand", check_in: "2027-03-16", check_out: "2027-03-18" }] },
  },
  movearound: {
    reads: ["search_transport", "get_transport_details"],
    query: { passengers: 2, legs: [{ from: "Tashkent", to: "Samarkand", date: "2027-03-16" }] },
  },
  experiences: {
    reads: ["search_experiences", "get_experience_policy"],
    query: { guests: 2, stops: [{ city: "Samarkand", first_day: "2027-03-16", last_day: "2027-03-17" }] },
  },
};

test("every site but the planner is a provider tested here", () => {
  assert.deepEqual(Object.keys(PROVIDERS).sort(), Object.keys(SITES).filter((name) => name !== "planner").sort());
});

test("the schema check notices a broken offer", async () => {
  const data = await readJson("airlink", "offers.json");
  data.offers[0].price.currency = "dollars";
  data.offers[1].surprise = "x";
  delete data.offers[2].schedule;
  assert.equal(schemaProblems(schema, data).length, 3);
});

for (const [name, { reads, query }] of Object.entries(PROVIDERS)) {
  const data = await readJson(name, "offers.json");
  const site = await loadSite(name);

  test(`${name}: offers.json fits the schema, with unique IDs, own links and DEMO status`, () => {
    assert.deepEqual(schemaProblems(schema, data), []);
    assert.equal(new Set(data.offers.map((offer) => offer.offer_id)).size, data.offers.length);
    assert.equal(data.provider.id, name);
    assert.match(data.provider.about, /fictional/);
    for (const offer of data.offers) {
      assert.equal(offer.provider, name);
      assert.equal(offer.source_url, `./#${offer.offer_id}`);
      assert.equal(offer.data_status, "DEMO");
      assert.equal(offer.price.currency, "USD");
    }
  });

  test(`${name}: the network is valid and has its two reads and no partner`, () => {
    assert.deepEqual(site.validateNetwork(site.network).errors, []);
    const tools = reads.map((read) => `website_${read}`);
    assert.deepEqual(site.network.getAgentSpec(site.network.findFrontMan()).tools, tools);
    assert.deepEqual(site.manifest.actions.agentTools, reads);
    assert.deepEqual(site.manifest.allowed_peers, []);
  });

  test(`${name}: the bridge shares the same two reads with every site, and nothing else`, async () => {
    const shared = [];
    const { registerActions } = await importFrom(name, "bridge/bridge-actions.js");
    registerActions({ register: (action) => shared.push(action) });
    const own = [];
    (await importFrom(name, "site-actions.js")).registerActions({ register: (action) => own.push(action) });
    assert.deepEqual(own.map((action) => action.name), reads);
    assert.deepEqual(shared, own.map((action) => ({ ...action, availability: "bridge", callerOrigins: ["*"] })));
    assert.ok(shared.every((action) => action.effect === "read"));
    assert.equal((await readJson(name, "bridge/agent-manifest.json")).actions.module, "./bridge-actions.js");
  });

  test(`${name}: both reads run through the real runner`, async () => {
    const { runAgent } = await importFrom(name, "runtime/runner.js");
    const llm = new ScriptedModel([
      { tool: `website_${reads[0]}`, arguments: query }, { tool: `website_${reads[1]}`, arguments: {} }, { text: "Done." },
    ]);
    await runAgent(await contextFor(site, llm), site.network.findFrontMan(), "Test");
    const results = llm.toolResults(2);
    assert.equal(results.length, 2);
    for (const { status, result } of results) {
      assert.equal(status, "succeeded");
      assert.equal(result.ok, true, result.reason);
      assert.equal(result.data_status, "DEMO");
    }
    const [{ result }] = results;
    const { offers } = (result.legs ?? result.stops)[0];
    assert.ok(offers.length >= 1 && offers.length <= 3);
    assert.ok(offers.every((option) => data.offers.some((offer) => offer.offer_id === option.offer_id)));
  });
}
