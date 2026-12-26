// Reads config/sites.json, the one place that holds the sites' addresses.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const config = JSON.parse(readFileSync(path.join(ROOT, "config/sites.json"), "utf8"));

export const SITES = config.sites;

/** The AI providers a page may call. Any other provider URL is blocked by the page policy. */
export const LLM_ORIGINS = config.llm_origins;

/**
 * The Worker in proxy/ that pays for visitors' model calls. While its production address is
 * empty, the published sites ask each visitor for a key.
 */
export const PROXY = config.proxy;

/** A site's llm_router when the proxy at `address` pays. A visitor's own key still goes to byok_router. */
export function paidRouter(router, address) {
  const { origin, protocol, hostname } = new URL(address);
  if (origin !== address) throw new Error(`The proxy address must be an origin, without a path: ${address}`);
  if (protocol !== "https:" && hostname !== "localhost") throw new Error(`The proxy address must use HTTPS: ${address}`);
  return { ...router, base_url: `${origin}/v1`, publisher_funded: true, mock: false };
}

/** The official agentify-website skill. AGENTIFY_SKILL_DIR overrides the config. */
export const TOOLKIT = path.resolve(ROOT, process.env.AGENTIFY_SKILL_DIR || config.toolkit);

export function siteFolder(name) {
  return path.join(ROOT, "sites", name);
}

/** A ready-to-publish copy, made by scripts/release.mjs. The target is "production" or "local". */
export function releaseFolder(target, name) {
  return path.join(ROOT, "dist", target, name);
}
