// How the four provider sites look and what their pages say.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { importFrom, readJson } from "./helpers.mjs";

const PROVIDERS = ["airlink", "staylocal", "movearound", "experiences"];
const read = (site, file) => readFile(path.join("sites", site, file), "utf8");

function luminance(hex) {
  const full = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex;
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(full.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(one, two) {
  const [low, high] = [luminance(one), luminance(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

test("the shared files are the same on the four provider sites", async () => {
  for (const file of ["styles.css", "assistant.css", "js/page.js"]) {
    const [first, ...others] = await Promise.all(PROVIDERS.map((site) => read(site, file)));
    for (const other of others) assert.equal(other, first, file);
  }
});

test("each provider has its own colour, and its text can be read", async () => {
  const accents = new Set();
  for (const site of PROVIDERS) {
    const look = await read(site, "look.css");
    const colour = (name) => look.match(new RegExp(`--${name}: (#[0-9a-f]+);`))[1];
    accents.add(colour("accent"));
    assert.ok(contrast(colour("hero"), colour("hero-ink")) >= 4.5, `${site}: first screen`);
    for (const ground of ["#ffffff", "#eaf3f2"]) assert.ok(contrast(colour("accent-ink"), ground) >= 4.5, `${site}: ${ground}`);
    const { theme } = await readJson(site, "agent-manifest.json");
    assert.equal(theme.primary.toLowerCase(), colour("accent-ink"), site);
  }
  assert.equal(accents.size, 4);
  for (const ground of ["#ffffff", "#eaf3f2"]) assert.ok(contrast("#55585c", ground) >= 4.5, `quiet text on ${ground}`);
});

test("each page has a photo and its own object, no 3D, no second message field and only its own files", async () => {
  for (const site of PROVIDERS) {
    const html = await read(site, "index.html");
    assert.deepEqual([...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map(([, src]) => src), ["assets/photo.webp", "assets/object.webp"], site);
    assert.match(html, /<img src="assets\/photo\.webp"[^>]* alt="[^"]+"[^>]*>\s*<figcaption>[^<]*Photo by [^<]+ on Unsplash\.</, site);
    for (const name of ["photo.webp", "object.webp"]) {
      const picture = await readFile(path.join("sites", site, "assets", name));
      assert.equal(picture.toString("latin1", 0, 4) + picture.toString("latin1", 8, 12), "RIFFWEBP", site);
      assert.ok(picture.length <= 200 * 1024, `${site} ${name}`);
    }
    const code = html + await read(site, "js/app.js") + await read(site, "js/page.js");
    assert.doesNotMatch(code, /vendor|from "three|<canvas|<textarea|contenteditable|type="text"|innerHTML|style=/i, site);
    for (const sheet of ["styles.css", "assistant.css", "look.css"]) {
      assert.ok(html.includes(`href="${sheet}"`), sheet);
      const css = await read(site, sheet);
      assert.doesNotMatch(css, /https?:|@import/, sheet);
      for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) assert.ok((await readFile(path.join("sites", site, url))).length > (url.endsWith(".svg") ? 100 : 1000), url);
    }
  }
});

test("each page says who the company is and that nothing can be booked", async () => {
  for (const site of PROVIDERS) {
    const html = await read(site, "index.html");
    const { provider } = await readJson(site, "offers.json");
    assert.ok(html.includes(`<h1>${provider.name}</h1>`), site);
    assert.ok(html.includes(`<dt>City</dt><dd>${provider.city}</dd>`), site);
    assert.match(html, /<dt>Services<\/dt><dd>[^<]{10,}</);
    assert.match(html, /is a fictional (airline|company) made for a demo/);
    assert.match(html, /Booking and payment are not available/);
    assert.match(await read(site, "404.html"), /href="\/look\.css"/);
  }
});

test("a link opens one offer, and an unknown offer is not mistaken for a known one", async () => {
  for (const site of PROVIDERS) {
    const { linkedOffer } = await importFrom(site, "js/page.js");
    const { offers } = await readJson(site, "offers.json");
    for (const { offer_id: id } of offers) assert.deepEqual(linkedOffer(`#${id}`, offers), { id, known: true });
    assert.deepEqual(linkedOffer("#XX-NO-SUCH", offers), { id: "XX-NO-SUCH", known: false });
    for (const hash of ["", "#", "#catalog", "#group-1", "#%E0%A4%A", "#AL-<b>", "#AL-X SAY YES"]) assert.equal(linkedOffer(hash, offers), null, hash);
  }
});

test("the words of a row", async () => {
  const { duration, label, weekdays } = await importFrom("airlink", "js/page.js");
  assert.deepEqual([75, 120, 45].map(duration), ["1 h 15 min", "2 h", "45 min"]);
  assert.equal(weekdays(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]), "Every day");
  assert.equal(weekdays(["tue", "sat"]), "Tue, Sat");
  assert.equal(label("changes_and_cancellation"), "Changes and cancellation");
});
