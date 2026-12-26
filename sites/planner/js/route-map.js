// The route picture in SVG. It shows what it is told and knows nothing of the runtime or
// the model. The 3D scene has the same five functions, and this map stands in
// for it where it cannot run. It is decoration: the page says the same things in text.
import { element, shape } from "./dom.js";
import { LAYOUT, ROAD_CITIES, ROAD_KEYS } from "./route-layouts.js";
import { caravan, city, guide, lanterns, marks, plane, train } from "./route-art.js";

const JOURNEY_MS = 6500;
const STEP_MS = 1800;
const DIM = ["declined", "unavailable"];
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const layer = (className, content, attributes = {}) => shape("g", { class: className, ...attributes }, content);

export class RouteMap {
  /**
   * @param {HTMLElement} root An empty element for the picture.
   * @param {{providers: {id: string, cities: string[]}[], captions: Record<string, string>}} options
   *   `captions` are the words for a provider that is out, by state.
   */
  constructor(root, { providers, captions }) {
    Object.assign(this, { root, providers, captions, agents: new Map(), plan: null, day: 0 });
    this.draw();
  }

  // The five functions ------------------------------------------------------------------

  setAgentState(provider, state) {
    this.agents.set(provider, state);
    const node = this.svg.querySelector(`[data-agent="${provider}"]`);
    if (node) node.dataset.state = state;
    const caption = this.svg.querySelector(`[data-caption="${provider}"]`);
    if (caption) caption.textContent = DIM.includes(state) ? this.captions[state].replace("{name}", this.providers.find(({ id }) => id === provider).name) : "";
    this.lightWindows();
  }

  /** @param {object} plan What js/scene-model.js returns. */
  setPlan(plan) {
    // The caravan goes once for a new plan, not for every redraw or a reopened page.
    const route = plan.ready ? JSON.stringify([plan.route, plan.version]) : null;
    const isNew = route !== null && route !== this.route && !plan.quiet;
    Object.assign(this, { plan, route });
    this.svg.dataset.plan = String(plan.ready);
    for (const road of this.svg.querySelectorAll("[data-road]")) {
      const found = plan.roads[road.dataset.road];
      road.dataset.state = plan.ready && found ? found.state : "none";
    }
    for (const node of this.svg.querySelectorAll("[data-city]")) {
      const found = plan.cities[node.dataset.city];
      node.dataset.state = found?.state ?? "ok";
      node.querySelector(".marks").replaceChildren(...marks(found?.offers ?? {}));
    }
    this.lightWindows();
    if (this.day > plan.days.length) this.day = 0;
    this.showDay();
    if (isNew) this.travel(plan.route, JOURNEY_MS);
    else this.placeCaravan();
  }

  /** Look at one day, from 1. Zero shows the whole route. */
  focusDay(n) {
    const before = this.day;
    this.day = this.plan?.days[n - 1] ? n : 0;
    this.showDay();
    const day = this.plan?.days[this.day - 1];
    if (day?.leg && before !== this.day && this.onRoad(day.leg)) this.travel([day.leg.from, day.leg.to], STEP_MS);
    else this.placeCaravan();
  }

  /** "high" or "low". Low stops all movement; every state still shows. */
  setQuality(level) {
    this.svg.dataset.quality = level;
    if (level === "low") this.motion?.cancel();
  }

  dispose() {
    this.motion?.cancel();
    this.root.replaceChildren();
  }

  // Drawing -------------------------------------------------------------------------------

  draw() {
    const layout = LAYOUT;
    const [width, height] = layout.view;
    this.layout = layout;
    const id = "sky";
    const sky = shape("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      [["0", "sky-top"], ["0.55", "sky-middle"], ["1", "sky-low"]].map(([offset, className]) => shape("stop", { offset, class: className })));
    const [sunX, sunY, sunR] = layout.sun;
    const long = `M${layout.start.join(" ")}${ROAD_KEYS.map((key) => layout.roads[key]).join("")}`;
    const segments = this.roadSegments(layout);

    this.world = layer("world", [
      ...layout.hills.map((d, index) => shape("path", { class: `hill hill-${index}`, d })),
      ...Object.entries(layout.back).map(([key, d]) => layer("rail", [shape("path", { class: "rail-bed", d }), shape("path", { class: "rail-line", d, "data-road": key, "data-state": "none" })])),
      ...Object.entries(layout.cities).map(([cityName, place]) => city(cityName, place)),
      ...segments.map(([key, d]) => layer("road", [shape("path", { class: "road-bed", d }), shape("path", { class: "road-line", d, "data-road": key, "data-state": "none" })])),
      this.agent("staylocal", layout.lanterns.map(([x, y]) => layer("sway", lanterns(), { transform: `translate(${x} ${y})` }))),
      this.agent("experiences", layer("mover", layer("size", guide()))),
      this.agent("movearound", layer("mover", train())),
      layer("caravan", layer("size", caravan(), { transform: `scale(${layout.caravanScale * layout.flip} ${layout.caravanScale})` })),
      this.agent("airlink", layer("mover", plane())),
      ...Object.entries(layout.captions).map(([provider, [x, y]]) => shape("text", { class: "agent-caption", "data-caption": provider, x, y, "text-anchor": "middle" })),
    ]);
    this.svg = shape("svg", { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "xMidYMax meet", "aria-hidden": "true", focusable: "false", class: "scene", "data-light": "dusk", "data-plan": "false", "data-quality": "high" }, [
      shape("defs", {}, sky),
      shape("rect", { x: -900, y: -600, width: 3000, height: 1300, fill: `url(#${id})` }),
      layer("stars", [[40, 40], [130, 92], [214, 30], [330, 70], [402, 28], [470, 96], [590, 44], [676, 86], [772, 34], [1010, 60], [1130, 98], [1180, 36]].map(([x, y], index) => shape("circle", { cx: x % width, cy: y, r: index % 3 ? 1 : 1.6 }))),
      shape("circle", { class: "sun", cx: sunX, cy: sunY, r: sunR }),
      shape("circle", { class: "moon-shade", cx: sunX + sunR * 0.42, cy: sunY - sunR * 0.18, r: sunR * 0.88 }),
      this.world,
    ]);
    this.root.replaceChildren(this.svg);
    this.setPaths(long);
  }

  agent(id, content) {
    return shape("g", { class: `agent agent-${id}`, "data-agent": id, "data-state": this.agents.get(id) ?? "idle" }, content);
  }

  roadSegments({ start, roads }) {
    let from = start.join(" ");
    return ROAD_KEYS.map((key) => {
      const d = `M${from}${roads[key]}`;
      from = roads[key].split(" ").slice(-2).join(" ");
      return [key, d];
    });
  }

  /** Paths for CSS motion, and how far along the long road each city stands. */
  setPaths(long) {
    const move = (selector, d) => this.svg.querySelector(selector)?.style.setProperty("offset-path", `path("${d}")`);
    move(".agent-airlink .mover", this.layout.plane);
    move(".agent-movearound .mover", this.layout.train);
    move(".agent-experiences .mover", this.layout.guide);
    move(".caravan", long);
    const lengths = [...this.svg.querySelectorAll(".road-line")].map((road) => road.getTotalLength());
    const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
    this.stops = Object.fromEntries(ROAD_CITIES.map((name, index) => [name, (lengths.slice(0, index).reduce((sum, length) => sum + length, 0) / total) * 100]));
    this.placeCaravan();
  }

  // State -----------------------------------------------------------------------------------

  lightWindows() {
    for (const node of this.svg.querySelectorAll("[data-city]")) {
      const { city: name } = node.dataset;
      const lit = this.providers.map(({ id, cities }) => Boolean(this.plan?.cities[name]?.offers[id]) || (this.agents.get(id) === "answered" && cities.includes(name)));
      for (const pane of node.querySelectorAll(".window")) pane.dataset.lit = String(lit[pane.dataset.owner]);
    }
  }

  showDay() {
    const day = this.plan?.days[this.day - 1];
    this.svg.dataset.light = day?.light ?? (this.plan?.ready ? "dawn" : "dusk");
    for (const node of this.svg.querySelectorAll("[data-city]")) node.dataset.focus = String(Boolean(day) && node.dataset.city === day.city);
    this.svg.dataset.day = String(Boolean(day));
    const [width, height] = this.layout.view;
    const place = day && this.layout.cities[day.city];
    // Bring the day's city to the middle of the picture, and a little closer.
    const zoom = 1.35;
    this.world.style.transform = place ? `translate(${width / 2 - place.x * zoom}px, ${height * 0.62 - place.y * zoom}px) scale(${zoom})` : "none";
  }

  onRoad({ from, to }) {
    const [a, b] = [from, to].map((name) => ROAD_CITIES.indexOf(name));
    return a >= 0 && b >= 0 && Math.abs(a - b) === 1;
  }

  placeCaravan() {
    const day = this.plan?.days[this.day - 1];
    // For the whole route it waits at the last city before the way home, or at the start.
    const name = day?.city ?? (this.plan?.ready ? this.plan.route.findLast((stop) => stop !== this.plan.route[0]) ?? this.plan.route[0] : ROAD_CITIES[0]);
    this.svg.querySelector(".caravan").style.setProperty("offset-distance", `${this.stops[name] ?? 0}%`);
  }

  travel(names, duration) {
    this.motion?.cancel();
    this.placeCaravan();
    if (still() || this.svg.dataset.quality === "low") return;
    // The way home is by rail or air, so the caravan stops at the last city.
    const route = names.filter((name, index) => index === 0 || this.onRoad({ from: names[index - 1], to: name }));
    if (route.length < 2) return;
    const frames = route.map((name) => ({ offsetDistance: `${this.stops[name]}%`, easing: "ease-in-out" }));
    this.motion = this.svg.querySelector(".caravan").animate(frames, { duration });
  }
}

/** The picture in its frame. */
export function mountMap(root, options) {
  return new RouteMap(root.appendChild(element("div", [], { className: "scene-frame" })), options);
}
