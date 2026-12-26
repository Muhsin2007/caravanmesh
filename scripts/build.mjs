// Builds every site's network JSON, discovery files and bridge with the official
// build script. With --check it only reports problems and stale files.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { SITES, TOOLKIT, siteFolder } from "./sites.mjs";

let failed = false;
for (const [name, site] of Object.entries(SITES)) {
  console.log(`\n=== ${name} ===`);
  const run = spawnSync(process.execPath, [
    path.join(TOOLKIT, "scripts/build_network.mjs"),
    path.join(siteFolder(name), `${site.network}.hocon`),
    "--manifest", path.join(siteFolder(name), "agent-manifest.json"),
    ...process.argv.slice(2),
  ], { stdio: "inherit" });
  failed ||= run.status !== 0;
}
process.exitCode = failed ? 1 : 0;
