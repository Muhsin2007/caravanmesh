import assert from "node:assert/strict";
import test from "node:test";
import { SITES } from "../scripts/sites.mjs";
import { contextFor, importFrom, loadSite } from "./helpers.mjs";
import { ScriptedModel } from "./scripted_model.mjs";

const PARTNERS = ["airlink", "staylocal", "movearound", "experiences"];
const ADDRESSES = PARTNERS.map((name) => `${SITES[name].local}/${SITES[name].network}`);
const site = await loadSite("planner");
const { runAgent } = await importFrom("planner", "runtime/runner.js");
const { PROVIDERS } = await importFrom("planner", "js/providers.js");

test("every partner address equals config/sites.json", () => {
  assert.deepEqual(site.manifest.allowed_peers, PARTNERS.map((name) => SITES[name].local));
  assert.equal(site.manifest.peer_policy.mode, "closed");
  assert.deepEqual(Object.keys(site.config.link_labels), ADDRESSES);
  assert.deepEqual(PROVIDERS.map(({ id, link, tool }) => ({ id, link, tool })),
    PARTNERS.map((id) => ({ id, link: `${SITES[id].local}/`, tool: SITES[id].network })));
});

test("the network is valid and the front agent has its five actions and four partners", () => {
  assert.deepEqual(site.validateNetwork(site.network).errors, []);
  assert.equal(site.network.findFrontMan(), "trip_orchestrator");
  const own = ["get_trip_state", "set_trip_brief", "build_itinerary", "swap_offer", "clear_trip"];
  assert.deepEqual(site.manifest.actions.agentTools, own);
  assert.deepEqual(site.network.getAgentSpec("trip_orchestrator").tools, [...own.map((name) => `website_${name}`), ...ADDRESSES]);
});

test("get_trip_state runs through the real runner and gives each partner's link", async () => {
  const llm = new ScriptedModel([{ tool: "website_get_trip_state" }, { text: "Done." }]);
  await runAgent(await contextFor(site, llm), "trip_orchestrator", "What can you do?");
  const [{ status, result }] = llm.toolResults(1);
  assert.equal(status, "succeeded");
  assert.match(result.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(result.partners.map(({ link, tool }) => ({ link, tool })), PROVIDERS.map(({ link, tool }) => ({ link, tool })));
  assert.equal(result.trip, null);
  // No confirmation dialog in this context, so the irreversible action is not offered.
  assert.ok(llm.toolNames(0).includes("website_build_itinerary"));
  assert.ok(!llm.toolNames(0).includes("website_clear_trip"));
});
