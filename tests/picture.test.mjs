// The 3D picture: its lines, what stands in for it, its local library and its policy.
// The drawing itself needs a browser and is checked by eye.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pagePolicy } from "../scripts/headers.mjs";
import { siteFolder } from "../scripts/sites.mjs";
import { importFrom } from "./helpers.mjs";

const folder = siteFolder("planner");
const VENDOR = path.join(folder, "assets/vendor/three");
const read = (name) => readFile(path.join(folder, name), "utf8");
const { Line, walk } = await importFrom("planner", "js/scene-line.js");
const importsOf = (code) => [...code.replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, "").matchAll(/^(?:import|export)\b(?:[^"';]*\bfrom)?\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gm)].map(([, from, loaded]) => from ?? loaded);

test("a share of a line gives a place, a direction and back again", () => {
  const line = new Line([0, 0, 0, 3, 0, 0, 3, 0, 1]);
  assert.equal(line.length, 4);
  assert.deepEqual(line.at(0.5).point.toArray(), [2, 0, 0]);
  assert.deepEqual(line.at(0.9).ahead.toArray(), [0, 0, 1]);
  assert.deepEqual([line.at(-1).point.x, line.at(2).point.z], [0, 1]);
  assert.equal(line.nearest({ x: 2.9, z: 0.1 }), 0.75);
});

test("a problem on a road differs by its pattern, not only by its colour", () => {
  const line = new Line([0, 0, 0, 10, 0, 0]);
  const whole = line.band(0, 1, { width: 0.3 });
  const pieces = line.band(0, 1, { width: 0.3, piece: 0.5, space: 0.5 });
  assert.equal(whole.length % 18, 0);
  const area = (corners) => { let sum = 0; for (let i = 0; i < corners.length; i += 18) sum += Math.abs(corners[i + 6] - corners[i]) * 0.3; return sum; };
  assert.ok(Math.abs(area(whole) - 3) < 1e-6);
  assert.ok(area(pieces) > 1 && area(pieces) < 2.2, String(area(pieces)));
});

test("the caravan walks only between neighbours on the road", () => {
  assert.deepEqual(walk(["Tashkent", "Samarkand", "Bukhara", "Tashkent"]), ["Tashkent", "Samarkand", "Bukhara"]);
  assert.deepEqual(walk(["Bukhara", "Samarkand"]), ["Bukhara", "Samarkand"]);
});

test("the first screen is a still picture in the page, and nothing on the page waits for the model", async () => {
  assert.match(await read("index.html"), /<header class="hero">\s*<picture>[^]*?<img class="hero-picture" src="assets\/hero\.webp"[^>]*alt=""/);
  for (const name of (await readdir(path.join(folder, "js"))).filter((file) => !file.startsWith("scene"))) {
    const code = await read(`js/${name}`);
    assert.doesNotMatch(code, /^import[^;]*(?:scene\.js|scene-line\.js|vendor)/m, name);
  }
  assert.match(await read("js/picture.js"), /await import\("\.\/scene\.js"\)/);
});

test("the 3D picture stands next to the plan and nowhere else", async () => {
  assert.match(await read("js/picture.js"), /views: \[\{ frame: this\.frame, pose: "trip" \}\]/);
  assert.match(await read("index.html"), /<div class="trip-map">\s*<div id="scene-trip" aria-hidden="true">/);
});

test("the scene knows nothing of the runtime, the trip or the network of agents", async () => {
  for (const name of ["scene.js", "scene-line.js"]) {
    const allowed = /^(?:\.\/dom\.js|\.\/scene-line\.js|\.\.\/assets\/vendor\/three\/[\w.]+\.js)$/;
    for (const from of importsOf(await read(`js/${name}`))) assert.match(from, allowed, name);
  }
});

test("Three.js is a local copy of one version, with its license and relative imports", async () => {
  const names = await readdir(VENDOR);
  assert.match(await readFile(path.join(VENDOR, "LICENSE"), "utf8"), /MIT License/i);
  assert.match(await readFile(path.join(VENDOR, "three.core.js"), "utf8"), /const REVISION = '188'/);
  for (const name of names.filter((file) => file.endsWith(".js"))) {
    for (const from of importsOf(await readFile(path.join(VENDOR, name), "utf8"))) assert.ok(names.includes(from.replace("./", "")) && from.startsWith("./"), `${name}: ${from}`);
  }
});

test("only a page with a model may show pictures from inside a file", () => {
  const options = { llmOrigins: [], partners: [], styles: { sheet: "", attributes: [] } };
  const images = (more) => pagePolicy({ ...options, ...more }).match(/img-src[^;]*/)[0];
  assert.equal(images(), "img-src 'self'");
  assert.equal(images({ model: true }), "img-src 'self' blob: data:");
});
