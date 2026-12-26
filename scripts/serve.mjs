// Serves every site on its local origin from config/sites.json, with the official
// static server. Each request is logged as one JSON line in logs/<site>.jsonl.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { ROOT, SITES, TOOLKIT, siteFolder } from "./sites.mjs";

const logs = path.join(ROOT, "logs");
mkdirSync(logs, { recursive: true });

const servers = Object.entries(SITES).map(([name, site]) => {
  const { hostname, port } = new URL(site.local);
  const ipv6 = hostname === "[::1]";
  return spawn(process.execPath, [
    path.join(TOOLKIT, "scripts/serve_site.mjs"), siteFolder(name),
    "--port", port,
    ...(ipv6 ? ["--host", "::1"] : ["--open-as", hostname]),
    "--log", path.join(logs, `${name}.jsonl`),
  ], { stdio: "inherit" });
});

function stop() {
  for (const server of servers) server.kill();
}
// One failed server, such as for a port in use, stops the rest.
for (const server of servers) {
  server.on("exit", (code) => {
    if (code) process.exitCode = code;
    stop();
  });
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
