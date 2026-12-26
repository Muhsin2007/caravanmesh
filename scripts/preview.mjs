// Serves dist/local the way Cloudflare Pages would: it applies _headers, sends /page.html
// to /page and answers unknown paths with 404.html. Run "npm run release:local" first.
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SITES, releaseFolder } from "./sites.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".ttf": "font/ttf", ".webp": "image/webp", ".glb": "model/gltf-binary",
};

export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ url: line.trim(), headers: [] });
    else {
      const at = line.indexOf(":");
      rules.at(-1).headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}

/** Headers for one path: Cloudflare's defaults, then the rules. Two rules' values are joined. */
export function headersFor(rules, pathname) {
  const headers = {
    "access-control-allow-origin": "*",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-content-type-options": "nosniff",
    "cache-control": "public, max-age=0, must-revalidate",
  };
  const set = new Set();
  for (const { url, headers: lines } of rules) {
    const hit = url.endsWith("*") ? pathname.startsWith(url.slice(0, -1)) : pathname === url;
    if (!hit) continue;
    for (const [name, value] of lines) {
      const key = name.toLowerCase();
      headers[key] = set.has(key) ? `${headers[key]}, ${value}` : value;
      set.add(key);
    }
  }
  return headers;
}

export async function siteHandler(folder, onRequest = () => {}) {
  const rules = parseHeaders(await readFile(path.join(folder, "_headers"), "utf8"));
  const read = async (pathname) => {
    const file = path.join(folder, pathname);
    if (!file.startsWith(folder + path.sep) || pathname === "/_headers") return null;
    return readFile(file).then((body) => ({ body, type: TYPES[path.extname(file)] ?? "application/octet-stream" }), () => null);
  };
  return async (request, response) => {
    const { pathname: raw, search } = new URL(request.url, "http://site");
    let pathname = "/";
    try { pathname = decodeURIComponent(raw); } catch { /* a broken escape gets the home page */ }
    onRequest(request, pathname);
    if (pathname.endsWith(".html")) {
      const location = pathname.replace(/(?:(\/)index)?\.html$/, "$1") + search;
      response.writeHead(308, { location, "access-control-allow-origin": "*" }).end();
      return;
    }
    const found = await read(pathname.endsWith("/") ? `${pathname}index.html` : pathname) ?? await read(`${pathname}.html`);
    const { body, type } = found ?? await read("/404.html");
    response.writeHead(found ? 200 : 404, { ...headersFor(rules, pathname), "content-type": type });
    response.end(request.method === "HEAD" ? undefined : body);
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, site] of Object.entries(SITES)) {
    const { port } = new URL(site.local);
    http.createServer(await siteHandler(releaseFolder("local", name)))
      .listen(Number(port), "127.0.0.1", () => console.log(`Open ${site.local}/`));
  }
}
