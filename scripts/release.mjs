// Makes the folders to publish: dist/production/<site>, with the pages.dev addresses, or
// with --local, dist/local/<site>, with the local ones, to try the same headers here.
// Visitors need no key when config/sites.json has the proxy's address, or here with
// --local --proxy. It publishes nothing.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { headersFile, runtimeStyleHashes } from "./headers.mjs";
import { LLM_ORIGINS, PROXY, SITES, TOOLKIT, paidRouter, releaseFolder, siteFolder } from "./sites.mjs";

const target = process.argv.includes("--local") ? "local" : "production";
const proxy = target === "production" ? PROXY.production : process.argv.includes("--proxy") ? PROXY.local : "";
const LOCAL_ADDRESS = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])/;

/** The site's own text files. The runtime is an unchanged official copy, so it is left out. */
async function ownTextFiles(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(html|m?js|json|hocon|css|svg)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => !path.relative(folder, file).startsWith(`runtime${path.sep}`));
}

function build(name, folder) {
  const run = spawnSync(process.execPath, [
    path.join(TOOLKIT, "scripts/build_network.mjs"),
    path.join(folder, `${SITES[name].network}.hocon`),
    "--manifest", path.join(folder, "agent-manifest.json"),
  ], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`${name}: the official build failed.\n${run.stdout}${run.stderr}`);
}

async function release(name) {
  const folder = releaseFolder(target, name);
  await rm(folder, { recursive: true, force: true });
  await cp(siteFolder(name), folder, { recursive: true });

  if (target === "production") {
    for (const file of await ownTextFiles(folder)) {
      const text = await readFile(file, "utf8");
      const moved = Object.values(SITES).reduce((all, site) => all.replaceAll(site.local, site.production), text);
      if (moved !== text) await writeFile(file, moved);
    }
  }
  if (proxy) {
    const file = path.join(folder, "agent-manifest.json");
    const manifest = JSON.parse(await readFile(file, "utf8"));
    manifest.llm_router = paidRouter(manifest.llm_router, proxy);
    await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  build(name, folder);
  if (target === "production") {
    for (const file of await ownTextFiles(folder)) {
      if (LOCAL_ADDRESS.test(await readFile(file, "utf8"))) throw new Error(`A local address is left in ${file}`);
    }
  }

  const manifest = JSON.parse(await readFile(path.join(folder, "agent-manifest.json"), "utf8"));
  const wellKnown = (await readdir(path.join(folder, ".well-known"))).map((file) => `.well-known/${file}`);
  const model = existsSync(path.join(folder, "assets/caravan.glb"));
  const offers = (await readdir(folder)).filter((file) => file === "offers.json");
  await writeFile(path.join(folder, "_headers"), headersFile({
    publicFiles: ["agent-manifest.json", `${SITES[name].network}.network.json`, "links.json", "agent-mcp.json", ...wellKnown, ...offers],
    page: { llmOrigins: proxy ? [...LLM_ORIGINS, proxy] : LLM_ORIGINS, partners: manifest.allowed_peers ?? [], styles: await runtimeStyleHashes(folder), model },
  }));
  console.log(`OK: ${path.relative(process.cwd(), folder)}`);
}

await Promise.all(Object.keys(SITES).map(release));
