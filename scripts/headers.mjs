// Writes the _headers file for one site: CORS for its public files and a strict
// Content-Security-Policy, as "Static hosting" in the official skill asks.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const WORKER_POLICY = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
const TRUSTED_TYPES = ["require-trusted-types-for 'script'", "trusted-types agentify-website"];

const sha256 = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
const unique = (list) => [...new Set(list)];

/**
 * Hashes of the styles the runtime writes into the page, so the policy can allow
 * exactly those and not 'unsafe-inline'. They change only when the runtime does.
 */
export async function runtimeStyleHashes(folder) {
  // A template literal turns CRLF into LF, so the hash must use LF too.
  const read = async (file) =>
    (await readFile(path.join(folder, "runtime", file), "utf8")).replaceAll("\r\n", "\n");
  const block = (source, start) => {
    const from = source.indexOf(start);
    const text = from < 0 ? "" : source.slice(from + start.length, source.indexOf("`;", from));
    if (!text || /\\|\$\{/.test(text)) throw new Error(`Cannot read the runtime's CSS after: ${start}`);
    return text;
  };
  const ui = await read("ui.js");
  const sheet = block(await read("cruse-render.js"), "export const PRESENTATION_CSS = `")
    + block(ui, "const BASE_CSS = PRESENTATION_CSS + `");
  const attributes = unique([...ui.matchAll(/ style="([^"$]*)"/g)].map((match) => match[1]));
  return { sheet: sha256(sheet), attributes: attributes.map(sha256) };
}

/** The policy for the site's own page. `model` is for a page with a 3D model: its texture comes from inside the file. */
export function pagePolicy({ llmOrigins, partners, styles, model = false }) {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "worker-src 'self'",
    `style-src 'self' ${styles.sheet}`,
    `style-src-attr 'unsafe-hashes' ${styles.attributes.join(" ")}`,
    `img-src 'self'${model ? " blob: data:" : ""}`,
    "font-src 'self'",
    `connect-src ${["'self'", ...llmOrigins, ...partners].join(" ")}`,
    `frame-src ${partners.join(" ") || "'none'"}`,
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...TRUSTED_TYPES,
  ].join("; ");
}

/** The policy for the bridge. It has no frame-ancestors, because partner sites frame it. */
export function bridgePolicy() {
  return [
    "default-src 'none'", "script-src 'self'", "connect-src 'self'",
    "base-uri 'none'", "form-action 'none'", ...TRUSTED_TYPES,
  ].join("; ");
}

/**
 * The whole file. Each path gets its policy from one rule only: Cloudflare joins the
 * values when two rules set the same header.
 */
export function headersFile({ publicFiles, page }) {
  const rules = [
    ["/", [`Content-Security-Policy: ${pagePolicy(page)}`]],
    ["/bridge/*", [`Content-Security-Policy: ${bridgePolicy()}`]],
    ["/runtime/sandbox-worker.js", [`Content-Security-Policy: ${WORKER_POLICY}`]],
    ...publicFiles.map((file) => [`/${file}`, ["Access-Control-Allow-Origin: *"]]),
  ];
  return `${rules.map(([url, lines]) => [url, ...lines.map((line) => `  ${line}`)].join("\n")).join("\n")}\n`;
}
