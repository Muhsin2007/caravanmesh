// The drawings of the route picture: three cities, the caravan and the four providers.
// Each stands on (0, 0) and grows upwards. Colours come from scene.css by class.
import { GLYPHS, shape } from "./dom.js";

const group = (className, content, attributes = {}) => shape("g", { class: className, ...attributes }, content);
const path = (className, d) => shape("path", { class: className, d });
const box = (className, x, y, width, height) => shape("rect", { class: className, x, y, width, height });
const at = (x, y, content, scale = 1) => shape("g", { transform: `translate(${x} ${y}) scale(${scale})` }, content);

/** A pointed arch opening, standing on y. */
const arch = (className, x, y, w, h) => path(className, `M${x} ${y}V${y - h * 0.55}Q${x + w * 0.04} ${y - h * 0.86} ${x + w / 2} ${y - h}Q${x + w * 0.96} ${y - h * 0.86} ${x + w} ${y - h * 0.55}V${y}Z`);

/** A dome on its drum, with ribs and a finial. */
function dome(x, y, r) {
  const outline = `M${x - r} ${y}C${x - r * 1.22} ${y - r * 0.72} ${x - r * 0.62} ${y - r * 1.2} ${x} ${y - r * 1.62}C${x + r * 0.62} ${y - r * 1.2} ${x + r * 1.22} ${y - r * 0.72} ${x + r} ${y}Z`;
  const rib = (k) => `M${x + r * k} ${y}C${x + r * k * 1.2} ${y - r * 0.72} ${x + r * k * 0.6} ${y - r * 1.2} ${x} ${y - r * 1.62}`;
  return [
    box("wall-shade", x - r * 0.92, y - 0.5, r * 1.84, r * 0.42 + 0.5),
    path("dome", outline),
    path("rib", [-0.62, -0.22, 0.22, 0.62].map(rib).join("")),
    path("finial", `M${x} ${y - r * 1.6}V${y - r * 1.95}`),
  ];
}

/** A tapered tower with a gallery and a small cap. */
function tower(x, y, w, h) {
  const top = w * 0.62;
  return [
    path("wall", `M${x - w / 2} ${y}L${x - top / 2} ${y - h}H${x + top / 2}L${x + w / 2} ${y}Z`),
    path("shade", `M${x} ${y}V${y - h}H${x + top / 2}L${x + w / 2} ${y}Z`),
    ...[0.3, 0.55, 0.8].map((k) => box("band", x - (w - (w - top) * k) / 2, y - h * k, w - (w - top) * k, 2.4)),
    box("wall", x - w * 0.44, y - h - 5, w * 0.88, 5),
    path("dome", `M${x - w * 0.3} ${y - h - 5}Q${x - w * 0.3} ${y - h - 5 - w * 0.42} ${x} ${y - h - 5 - w * 0.75}Q${x + w * 0.3} ${y - h - 5 - w * 0.42} ${x + w * 0.3} ${y - h - 5}Z`),
  ];
}

/** A tall portal with a framed arch and a tiled border. */
const portal = (x, y, w, h) => [
  box("wall", x, y - h, w, h),
  box("tile", x + w * 0.07, y - h * 0.94, w * 0.86, h * 0.94),
  box("wall", x + w * 0.15, y - h * 0.86, w * 0.7, h * 0.86),
  arch("arch", x + w * 0.22, y, w * 0.56, h * 0.74),
];

/** Windows in a row. Every fourth one belongs to the same provider, in PROVIDERS' order. */
const windows = (spots) => group("windows", spots.map(([x, y], index) => shape("path", {
  class: "window", "data-owner": index % 4, d: `M${x - 2.4} ${y}v-6q0-2.6 2.4-3.4q2.4 .8 2.4 3.4v6z`,
})));

const CITY = {
  Tashkent: () => [
    ...tower(-58, 0, 13, 82),
    box("wall-shade", -48, -34, 104, 34), ...dome(30, -46, 21),
    box("wall", 8, -40, 50, 40), ...portal(-36, 0, 46, 68),
    box("wall", 56, -26, 24, 26), ...dome(68, -30, 8),
    windows([[18, -8], [28, -8], [38, -8], [48, -8], [18, -24], [28, -24], [38, -24], [48, -24], [62, -8], [73, -8], [-44, -10], [-44, -24]]),
  ],
  Samarkand: () => [
    ...tower(-82, 0, 12, 78), ...tower(82, 0, 12, 78),
    box("wall-shade", -76, -36, 152, 36), ...dome(-46, -44, 14), ...dome(46, -44, 14),
    ...dome(0, -66, 25),
    box("wall", -74, -40, 44, 40), box("wall", 30, -40, 44, 40),
    ...portal(-69, 0, 32, 54), ...portal(37, 0, 32, 54), ...portal(-27, 0, 54, 78),
    windows([[-32, -8], [32, -8], [-32, -24], [32, -24], [-73, -8], [73, -8], [-73, -24], [73, -24], [-22, -62], [22, -62], [-22, -34], [22, -34]]),
  ],
  Bukhara: () => [
    ...tower(-20, 0, 19, 104),
    path("wall", "M8 0L13-38H78L84 0Z"),
    path("wall", [15, 26, 37, 48, 59, 70].map((x) => `M${x - 2}-37v-5q4-5 8 0v5z`).join("")),
    path("shade", "M56 0L58-38H78L84 0Z"),
    box("wall-shade", -78, -28, 60, 28), ...dome(-60, -34, 13), ...dome(-34, -34, 10),
    box("wall", -80, -26, 26, 26), arch("arch", -74, 0, 14, 20), arch("arch", 38, 0, 16, 26),
    windows([[-48, -7], [-40, -7], [-32, -7], [24, -9], [30, -9], [62, -9], [70, -9], [24, -23], [62, -23], [70, -23], [-20, -92], [-67, -30]]),
  ],
};
const TREES = {
  Tashkent: [[-78, 26], [-70, 34], [90, 30]],
  Samarkand: [[-100, 30], [98, 36], [107, 26]],
  Bukhara: [[-94, 24], [96, 30]],
};
const tree = ([x, h]) => path("tree", `M${x} 1C${x - 6} ${-h * 0.3} ${x - 4} ${-h * 0.75} ${x} ${-h}C${x + 4} ${-h * 0.75} ${x + 6} ${-h * 0.3} ${x} 1Z`);

/** A city with its name, hotel lanterns and a row for the marks of received offers. */
export function city(name, { x, y, scale = 1 }) {
  return shape("g", { class: "city", "data-city": name, transform: `translate(${x} ${y}) scale(${scale})` }, [
    path("shadow", "M-104 0Q0-9 104 0Q0 12-104 0Z"),
    ...TREES[name].map(tree),
    ...CITY[name](),
    shape("text", { class: "city-name", y: 19, "text-anchor": "middle" }, name),
    group("marks", [], { transform: "translate(0 34)" }),
  ]);
}

/** A row of small signs, one for each provider with offers in this city. */
export function marks(offers) {
  const entries = Object.entries(offers);
  return entries.map(([provider, count], index) => at((index - (entries.length - 1) / 2) * 34, 0, [
    shape("rect", { class: "mark-back", x: -15.5, y: -9, width: 31, height: 18, rx: 9 }),
    shape("path", { class: "mark-glyph", d: GLYPHS[provider], transform: "translate(-13 -6) scale(.5)" }),
    shape("text", { class: "mark-count", x: 7, y: 4, "text-anchor": "middle" }, String(count)),
  ]));
}

const CAMEL = "M-13 0L-12-9C-15-13-12-17-8-16C-6-22-1-22 1-16C4-16 6-15 8-13C10-16 10-20 11-23L16-23L16.5-20.5L13-20C13-14 12-9 9-8L9 0H7L6-7L-7-7L-8 0H-10L-10-7L-11 0Z";
/** Three camels and their guide, facing right. */
export const caravan = () => group("caravan-body", [
  ...[-34, 0, 34].map((x) => at(x, 0, [path("camel", CAMEL), path("blanket", "M-8-16C-6-21-1-21 0-16L1-10H-9Z")])),
  path("tether", "M-19-20Q-14-15-9-14M15-20Q20-15 25-14M49-20Q54-14 59-10"),
  at(62, 0, [path("camel", "M-4.5 0L-3-13C-3-17 3-17 3-13L4.5 0Z"), shape("circle", { class: "camel", cy: -18.5, r: 2.8 })]),
]);

export const plane = () => [
  path("agent-fill", "M-18-1C-15-5 8-6 17-1C18 0 17 2 14 2.4L-13 2.4ZM-14-2L-20-10H-15.5L-8-3ZM0 0L-9 10H-4.5L7 1.5Z"),
  path("agent-light", "M-6-2.6h2.4M-1-2.8h2.4M4-2.6h2.4M9-2.2h2.4"),
];

export const train = () => [
  path("agent-fill", "M-46-13h28v12h-28zM-15-13h28v12h-28zM16-13h16c8 0 13 6 14 12H16z"),
  path("agent-light", "M-42-9h5M-34-9h5M-26-9h5M-11-9h5M-3-9h5M5-9h5M20-9h5M28-9h7"),
  path("agent-wheel", "M-46 0H46"),
];

/** A string of hotel lanterns between two posts. */
export const lanterns = () => [
  path("lantern-string", "M-30-22Q0-8 30-22M-30 0V-23M30 0V-23"),
  ...[[-15, -15.5], [0, -14], [15, -15.5]].map(([x, y]) => at(x, y, [
    shape("circle", { class: "agent-glow", cy: 5, r: 9 }),
    path("agent-fill lantern", "M-3 1h6l1.6 3v4.5L3 11h-6l-1.6-2.5V4Z"),
  ])),
];

export const guide = () => [
  shape("circle", { class: "agent-glow", cx: 11, cy: -12, r: 12 }),
  path("agent-fill", "M-6 0L-4-16C-4-21 4-21 4-16L6 0Z"),
  shape("circle", { class: "agent-fill", cy: -23.5, r: 3.6 }),
  path("lantern-string", "M3-15L11-19V-16"),
  path("agent-light lamp", "M8.6-16h4.8v6.5h-4.8z"),
];
