// Checks the 3D model and the first-screen pictures of the planner against the limits of the project.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { ROOT } from "../scripts/sites.mjs";

const ASSETS = path.join(ROOT, "sites/planner/assets");
const file = await readFile(path.join(ASSETS, "caravan.glb"));
const jsonLength = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength));
const binary = file.subarray(28 + jsonLength);
const node = (name) => gltf.nodes.find((item) => item.name === name);
const primitives = (item) => item.mesh === undefined ? [] : gltf.meshes[item.mesh].primitives;
const materials = (item) => primitives(item).map((part) => gltf.materials[part.material].name);

test("the model is a plain .glb within the size limits", () => {
  assert.equal(file.toString("latin1", 0, 4), "glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  assert.ok(file.length <= 3_000_000, `${file.length} bytes`);
  const drawn = gltf.nodes.flatMap(primitives);
  const triangles = drawn.reduce((sum, part) => sum + gltf.accessors[part.indices].count / 3, 0);
  assert.ok(triangles <= 80_000, `${triangles} triangles`);
  assert.ok(drawn.length <= 40, `${drawn.length} draw calls`);
  const extensions = gltf.extensionsUsed ?? [];
  assert.ok(!extensions.some((name) => /draco|meshopt/i.test(name)), extensions.join());
});

test("the model has every named part, and the windows have their own materials", () => {
  for (const name of ["base", "tashkent", "samarkand", "bukhara", "road", "rail", "caravan", "train", "plane", "lantern", "guide"]) {
    assert.ok(node(name), name);
  }
  for (const city of ["tashkent", "samarkand", "bukhara"]) {
    assert.deepEqual(materials(node(`windows_${city}`)), [`windows_${city}`]);
    assert.ok(!materials(node(city)).some((name) => name.startsWith("windows")), city);
    const lit = gltf.materials.find((item) => item.name === `windows_${city}`);
    assert.ok(lit.emissiveTexture && lit.emissiveFactor.every((value) => value > 0), city);
  }
  assert.deepEqual(node("caravan").children.map((i) => gltf.nodes[i].name).sort(), ["camel_1", "camel_2", "camel_3", "driver"]);
  assert.deepEqual(node("train").children.map((i) => gltf.nodes[i].name), ["car_1", "car_2", "car_3"]);
});

test("the model has one texture of 1024 pixels inside the file", () => {
  assert.equal(gltf.images.length, 1);
  assert.equal(gltf.images[0].uri, undefined);
  const start = gltf.bufferViews[gltf.images[0].bufferView].byteOffset ?? 0;
  assert.equal(binary.toString("latin1", start + 1, start + 4), "PNG");
  assert.deepEqual([binary.readUInt32BE(start + 16), binary.readUInt32BE(start + 20)], [1024, 1024]);
});

test("the paths lead through the travellers", () => {
  for (const [way, group] of [["road", "caravan"], ["rail", "train"]]) {
    const flat = node(way).extras.path;
    assert.equal(flat.length % 3, 0);
    const line = Array.from({ length: flat.length / 3 }, (_, i) => flat.slice(3 * i, 3 * i + 3));
    assert.ok(line.length > 50, way);
    assert.equal(node(group).extras.shares.length, node(group).children.length);
    for (const child of node(group).children) {
      const [x, , z] = gltf.nodes[child].translation;
      const gap = Math.min(...line.map((point) => Math.hypot(point[0] - x, point[2] - z)));
      assert.ok(gap < 0.2, `${gltf.nodes[child].name} is ${gap} away from ${way}`);
    }
  }
});

test("the pictures of the first screen are WebP files of up to 200 KB", async () => {
  for (const [name, width] of [["hero.webp", 2000], ["hero-tall.webp", 1000]]) {
    const picture = await readFile(path.join(ASSETS, name));
    assert.equal(picture.toString("latin1", 8, 16), "WEBPVP8 ", name);
    assert.equal(picture.readUInt16LE(26) & 0x3fff, width, name);
    assert.ok(picture.length <= 200_000, `${name}: ${picture.length} bytes`);
  }
});

test("the photos of the cities are WebP files of up to 200 KB, and their authors are named", async () => {
  const words = JSON.parse(await readFile(path.join(ROOT, "sites/planner/i18n/en.json"), "utf8"));
  for (const name of ["registan", "tashkent", "samarkand", "bukhara"]) {
    const photo = await readFile(path.join(ASSETS, `photo-${name}.webp`));
    assert.equal(photo.toString("latin1", 0, 4) + photo.toString("latin1", 8, 12), "RIFFWEBP", name);
    assert.ok(photo.length <= 200 * 1024, name);
    assert.ok(words.photos[name], name);
  }
  for (const author of ["Weinhardt", "Ikromov", "Novikova", "Saminjonov"]) assert.ok(words.page.credits.includes(author), author);
});
