// Builds the runtime objects a browser would build for one site, from its real files.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { SITES, siteFolder } from "../scripts/sites.mjs";

const folder = (site) => pathToFileURL(siteFolder(site) + path.sep);
export const importFrom = (site, file) => import(new URL(file, folder(site)).href);
export const readJson = async (site, file) => JSON.parse(await readFile(new URL(file, folder(site)), "utf8"));

// The sites' modules read their own JSON files with fetch, which Node lacks for file: URLs.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => String(url).startsWith("file:")
  ? new Response(await readFile(new URL(url)), { status: 200 })
  : realFetch(url, options);

export async function loadSite(name) {
  const { network: networkName, local } = SITES[name];
  const { ActionRegistry } = await importFrom(name, "runtime/actions.js");
  const { AgentNetwork, validateNetwork } = await importFrom(name, "runtime/kernel.js");
  const config = await readJson(name, `${networkName}.network.json`);
  const manifest = await readJson(name, "agent-manifest.json");
  const registry = new ActionRegistry();
  const { registerActions } = await importFrom(name, "site-actions.js");
  await registerActions({ register: registry.register.bind(registry, { base: local, network: networkName }) });
  return { name, networkName, base: local, config, manifest, registry, validateNetwork, network: new AgentNetwork(config, networkName) };
}

/** The context the engine would pass to runAgent, with a scripted model. */
export async function contextFor(site, llm) {
  const { TraceBus } = await importFrom(site.name, "runtime/trace.js");
  return {
    network: site.network,
    manifest: site.manifest,
    actions: site.registry,
    baseOrigin: site.base,
    displayOrigin: new URL(site.base).host,
    trace: new TraceBus(),
    isTop: true,
    frontMan: site.network.findFrontMan(),
    history: [],
    llm,
  };
}
