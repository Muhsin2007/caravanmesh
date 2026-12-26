// The 3D picture: the table with three cities, drawn with Three.js. It has the same five
// functions as js/route-map.js, shows only what it is told, and knows nothing of the
// runtime or the model. One WebGL picture is copied into each place on the page, so the
// first screen and the map of the trip share one table, one light and one caravan.
import {
  AmbientLight, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PerspectiveCamera, Quaternion, Scene as World, TextureLoader, Vector3, WebGLRenderer,
} from "../assets/vendor/three/three.module.js";
import { GLTFLoader } from "../assets/vendor/three/GLTFLoader.js";
import { element, glyph } from "./dom.js";
import { Line, walk } from "./scene-line.js";

const JOURNEY = 6.5, STEP = 1.8; // seconds
const RATIO = { high: 1.75, low: 1.25 };
const SLOW_FRAME = 0.045, FRAMES = 30;
const OUT = ["declined", "unavailable"];
const TURN = 0.5; // how far the visitor can turn the table, in radians
const UP = new Vector3(0, 1, 0);

/** The cameras of scripts/caravan/stage.py: aim, distance, height and side angle, half height of the lens, shape, shift. */
const pose = (aim, far, up, side, aspect, shift = 0) => [...aim, far, up * Math.PI / 180, side * Math.PI / 180, 0.36 / Math.max(aspect, 1), aspect, shift];
const POSES = {
  trip: pose([0, 0.7, 0.2], 33, 50, 4, 0.9),
  Tashkent: pose([5.2, 1.5, -2.2], 17, 24, 12, 1.05),
  Samarkand: pose([-1, 1.2, 0], 17, 26, 4, 1.05),
  Bukhara: pose([-5.4, 1.5, 3.3], 17, 24, -6, 1.05),
};

/** Light: sun colour, power and direction, back light colour and power, sky colour and power, lanterns. */
const mood = (sun, power, from, fill, fillPower, sky, skyPower, lamp) =>
  [...new Color(sun).toArray(), power, ...from, ...new Color(fill).toArray(), fillPower, ...new Color(sky).toArray(), skyPower * Math.PI, lamp];
const MOODS = {
  dusk: mood("#cedbff", 1.5, [-0.46, 0.67, 0.58], "#ffd5ad", 0.55, "#3a5a98", 0.6, 1.5),
  dawn: mood("#ffe9c6", 2.7, [0.5, 0.6, 0.62], "#dcf0ff", 0.4, "#ddebee", 0.72, 1),
  day: mood("#fff6e3", 2.9, [-0.46, 0.67, 0.58], "#dcf0ff", 0.35, "#ddebee", 0.78, 0.8),
  evening: mood("#ffbd7c", 2.5, [-0.8, 0.42, 0.43], "#a9b8ff", 0.45, "#a9a7c4", 0.6, 1.4),
};

/** Each road of the trip: the line in the model, and the cities at its ends. */
const WAYS = { "Samarkand|Tashkent": ["road", "Tashkent", "Samarkand"], "Bukhara|Samarkand": ["road", "Samarkand", "Bukhara"], "Bukhara|Tashkent": ["rail", null, null] };
/** What lies on a road by its state: a glow, dots for a missing journey, long pieces for a problem. */
const MARKS = {
  ok: { color: "#ffe08e", width: 0.3 },
  gap: { color: "#12357a", width: 0.14, piece: 0.16, space: 0.34 },
  conflict: { color: "#b3263a", width: 0.44, piece: 0.55, space: 0.3 },
};
const NAMES_AT = { Tashkent: [5.6, 3.1, -3.2], Samarkand: [-1, 3.6, -1.6], Bukhara: [-7, 2.6, 3] };
const CAPTIONS_AT = { airlink: [-5, 6.4, -2.6], staylocal: [6.4, 2.4, 2.1], movearound: [5.6, 0.2, 6.6], experiences: [-1.8, 0.1, 3] };

const yaw = ({ x, z }) => Math.atan2(-z, x);
const smooth = (t) => t * t * (3 - 2 * t);

export class Scene {
  /**
   * @param {{model: object, renderer: WebGLRenderer, views: {frame: HTMLElement, pose: string}[],
   *   providers: {id: string, name: string, cities: string[]}[], captions: Record<string, string>, onFail: () => void}} options
   */
  constructor({ model, renderer, views, providers, captions, onFail }) {
    Object.assign(this, { model, renderer, providers, captions, agents: new Map(), plan: null, day: 0, dials: new Map(), quality: "high", spin: 0, slow: [] });
    this.world = new World();
    this.world.add(model);
    this.camera = new PerspectiveCamera();
    this.part = (name) => model.getObjectByName(name);
    this.prepareModel();
    this.prepareLight();
    this.lines = { road: new Line(this.part("road").userData.path), rail: new Line(this.part("rail").userData.path) };
    this.prepareRoads();
    this.prepareTravellers();
    this.views = views.map((view, index) => this.openView(view, index));
    this.seen = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) this.views.find(({ frame }) => frame === target).seen = isIntersecting;
      this.wake();
    });
    this.sized = new ResizeObserver(() => this.wake());
    for (const { frame } of this.views) { this.seen.observe(frame); this.sized.observe(frame); }
    this.onWake = () => this.wake();
    document.addEventListener("visibilitychange", this.onWake);
    renderer.domElement.addEventListener("webglcontextlost", (event) => { event.preventDefault(); if (!this.gone) onFail(); });
    this.showDay();
    this.setQuality("high");
  }

  // The five functions ------------------------------------------------------------------

  setAgentState(provider, state) {
    this.agents.set(provider, state);
    const { name } = this.providers.find(({ id }) => id === provider);
    for (const { captions } of this.views) captions[provider].textContent = OUT.includes(state) ? this.captions[state].replace("{name}", name) : "";
    this.dial(`${provider} here`, OUT.includes(state) ? 0.16 : 1);
    this.dial(`${provider} waits`, state === "waiting" ? 1 : 0);
    this.dial(`${provider} works`, state === "working" ? 1 : 0);
    this.lightWindows();
  }

  /** @param {object} plan What js/scene-model.js returns. */
  setPlan(plan) {
    // The caravan goes once for a new plan, not for every redraw or a reopened page.
    const route = plan.ready ? JSON.stringify([plan.route, plan.version]) : null;
    const isNew = route !== null && route !== this.route && !plan.quiet;
    Object.assign(this, { plan, route });
    for (const [key, marks] of Object.entries(this.roads)) {
      const state = plan.ready ? plan.roads[key]?.state : null;
      for (const name of Object.keys(marks)) this.dial(`${key} ${name}`, name === state ? 1 : 0);
    }
    for (const { places } of this.views) {
      for (const [city, { place, marks }] of Object.entries(places)) {
        const { state = "ok", offers = {} } = plan.cities[city] ?? {};
        place.dataset.state = state;
        marks.replaceChildren(...Object.entries(offers).map(([provider, count]) => element("span", [glyph(provider), String(count)])));
      }
    }
    this.lightWindows();
    if (this.day > plan.days.length) this.day = 0;
    this.showDay();
    if (isNew) this.ride(walk(plan.route), JOURNEY);
    else this.placeCaravan();
  }

  /** Look at one day, from 1. Zero shows the whole route. */
  focusDay(n) {
    const before = this.day;
    this.day = this.plan?.days[n - 1] ? n : 0;
    this.dial("turn", 0);
    this.showDay();
    const day = this.plan?.days[this.day - 1];
    const steps = day?.leg && before !== this.day ? walk([day.leg.from, day.leg.to]) : [];
    if (steps.length > 1) this.ride(steps, STEP);
    else this.placeCaravan();
  }

  /** "high" or "low". Low has no shadows and a coarser picture; every state still shows. */
  setQuality(level) {
    this.quality = level;
    this.sun.castShadow = level === "high";
    this.wake();
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.seen.disconnect();
    this.sized.disconnect();
    document.removeEventListener("visibilitychange", this.onWake);
    for (const { frame, layer } of this.views) { layer.remove(); delete frame.dataset.live; }
    this.world.traverse(({ geometry, material }) => {
      geometry?.dispose();
      for (const texture of [material?.map, material?.emissiveMap]) texture?.dispose();
      material?.dispose();
    });
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Turn the map a little to one side. It never turns round. */
  turn(step) {
    this.dial("turn", Math.min(Math.max(this.dials.get("turn").goal[0] + step, -TURN), TURN));
  }

  // The model -----------------------------------------------------------------------------

  /** Plain materials without gloss, and an own set for each thing that lights up or fades alone. */
  prepareModel() {
    const owners = { plane: "airlink", lantern: "staylocal", train: "movearound", guide: "experiences" };
    const made = new Map();
    this.own = Object.fromEntries(this.providers.map(({ id }) => [id, []]));
    this.windows = {};
    this.model.traverse((thing) => {
      if (!thing.isMesh) return;
      let top = thing;
      while (!owners[top.name] && top.parent && top.parent !== this.model) top = top.parent;
      const owner = owners[top.name];
      const { name, color, map, emissiveMap } = thing.material;
      const key = `${owner ?? ""} ${name}`;
      if (!made.has(key)) {
        const material = new MeshLambertMaterial({ name, color, map, emissiveMap, flatShading: true, vertexColors: Boolean(thing.geometry.attributes.color), emissive: emissiveMap ? "#ffffff" : "#000000" });
        made.set(key, material);
        if (owner) this.own[owner].push(material);
        if (name.startsWith("windows_")) {
          const city = name[8].toUpperCase() + name.slice(9);
          this.windows[city] = material;
          this.dial(`windows ${city}`, 0);
        }
      }
      thing.material = made.get(key);
      thing.castShadow = thing.name !== "road";
      thing.receiveShadow = true;
    });
    this.dial("turn", 0);
  }

  prepareLight() {
    this.sun = new DirectionalLight();
    this.fill = new DirectionalLight();
    this.sky = new AmbientLight();
    const { shadow } = this.sun;
    shadow.mapSize.set(2048, 2048);
    Object.assign(shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 5, far: 45 });
    Object.assign(shadow, { bias: -0.0006, normalBias: 0.03, radius: 3 });
    Object.assign(this.renderer.shadowMap, { enabled: true, autoUpdate: false });
    this.world.add(this.sun, this.fill, this.sky);
  }

  prepareRoads() {
    this.stops = { Tashkent: 0, Bukhara: 1, Samarkand: this.lines.road.nearest(this.part("samarkand").position) };
    this.roads = {};
    for (const [key, [name, from, to]] of Object.entries(WAYS)) {
      this.roads[key] = {};
      for (const [state, look] of Object.entries(MARKS)) {
        const material = new MeshBasicMaterial({ color: look.color, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const corners = this.lines[name].band(this.stops[from] ?? 0.02, this.stops[to] ?? 0.98, look);
        const mesh = new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(corners, 3)), material);
        this.world.add(mesh);
        this.roads[key][state] = mesh;
        this.dial(`${key} ${state}`, 0);
      }
    }
  }

  /** Remember where everything rests. Each thing keeps its own turn against its line. */
  prepareTravellers() {
    const group = (name, line) => {
      const { children, userData: { shares } } = this.part(name);
      const middle = shares.reduce((sum, share) => sum + share, 0) / shares.length;
      return { line, middle, members: children.map((thing, i) => {
        const { point, ahead } = line.at(shares[i]);
        const facing = new Vector3(1, 0, 0).applyQuaternion(thing.quaternion);
        return { thing, offset: shares[i] - middle, away: yaw(facing) - yaw(ahead), lift: thing.position.y - point.y };
      }) };
    };
    this.caravan = group("caravan", this.lines.road);
    this.train = group("train", this.lines.rail);
    const half = Math.max(...this.caravan.members.map(({ offset }) => offset));
    this.stands = { Tashkent: this.caravan.middle, Samarkand: this.stops.Samarkand, Bukhara: 0.98 - half };
    const rest = (name) => { const thing = this.part(name); return { thing, spot: thing.position.clone(), turn: thing.quaternion.clone() }; };
    this.plane = rest("plane");
    this.guide = rest("guide");
    this.dial("caravan", this.stands.Tashkent);
    this.dial("caravan way", 1);
    for (const { id } of this.providers) for (const [what, value] of [["here", 1], ["waits", 0], ["works", 0]]) this.dial(`${id} ${what}`, value);
  }

  // State -----------------------------------------------------------------------------------

  /** A value that glides to its goal. The first call sets it at once. */
  dial(name, value, pace = 3) {
    const goal = [value].flat();
    const dial = this.dials.get(name);
    if (dial) Object.assign(dial, { goal, pace });
    else this.dials.set(name, { now: [...goal], goal, pace });
    this.wake();
  }
  value(name) { return this.dials.get(name).now[0]; }

  lightWindows() {
    for (const city of Object.keys(this.windows)) {
      const lit = this.providers.some(({ id, cities }) => this.plan?.cities[city]?.offers[id] || (this.agents.get(id) === "answered" && cities.includes(city)));
      this.dial(`windows ${city}`, lit ? 1 : 0);
    }
  }

  /** The light of the chosen day, and the camera of the map at its city. */
  showDay() {
    const day = this.plan?.days[this.day - 1];
    const light = day?.light ?? (this.plan?.ready ? "dawn" : "dusk");
    this.dial("light", MOODS[light], 1.8);
    for (const [index, { frame, name, places }] of this.views.entries()) {
      frame.dataset.light = light;
      if (name === "trip") this.dial(`pose ${index}`, POSES[day?.city] ?? POSES.trip, 2.4);
      for (const [city, { place }] of Object.entries(places)) place.dataset.focus = String(name !== "trip" || !day || city === day.city);
    }
  }

  placeCaravan() {
    this.riding = null;
    const { route, ready } = this.plan ?? {};
    const city = this.plan?.days[this.day - 1]?.city ?? (ready ? route.findLast((stop) => stop !== route[0]) ?? route[0] : "Tashkent");
    this.dial("caravan", this.stands[city] ?? this.stands.Tashkent, 2);
  }

  /** Go once through the cities. The way home is by rail or air, so the caravan stays at the last one. */
  ride(cities, seconds) {
    if (cities.length < 2) return this.placeCaravan();
    this.riding = { stands: cities.map((city) => this.stands[city]), seconds, passed: 0 };
    this.wake();
  }

  // Movement --------------------------------------------------------------------------------

  /** One step in time. Says whether anything still moves. */
  advance(seconds) {
    let busy = false;
    for (const dial of this.dials.values()) {
      dial.now.forEach((now, i) => {
        const left = dial.goal[i] - now;
        if (!left) return;
        dial.now[i] = Math.abs(left) < 0.0008 ? dial.goal[i] : now + left * (1 - Math.exp(-seconds * dial.pace));
        busy = true;
      });
    }
    if (this.riding) {
      const { stands } = this.riding;
      this.riding.passed = Math.min(this.riding.passed + seconds / this.riding.seconds, 1);
      const far = this.riding.passed * (stands.length - 1), i = Math.min(Math.floor(far), stands.length - 2);
      const now = stands[i] + (stands[i + 1] - stands[i]) * smooth(far - i);
      Object.assign(this.dials.get("caravan"), { now: [now], goal: [now] });
      this.dial("caravan way", Math.sign(stands[i + 1] - stands[i]) || 1, 6);
      if (this.riding.passed === 1) this.riding = null;
      busy = true;
    }
    for (const { id } of this.providers) busy ||= this.value(`${id} waits`) > 0 || this.value(`${id} works`) > 0;
    this.spin = busy ? this.spin + seconds : 0;
    return busy;
  }

  /** Put every value into the model. */
  apply() {
    const light = this.dials.get("light").now;
    this.sun.color.fromArray(light, 0);
    this.sun.intensity = light[3];
    this.sun.position.fromArray(light, 4).normalize().multiplyScalar(24);
    this.fill.color.fromArray(light, 7);
    this.fill.intensity = light[10];
    this.fill.position.set(0.66, 0.5, -0.56);
    this.sky.color.fromArray(light, 11);
    this.sky.intensity = light[14];
    for (const [city, material] of Object.entries(this.windows)) material.emissiveIntensity = this.value(`windows ${city}`) * 0.9;
    for (const [key, marks] of Object.entries(this.roads)) {
      for (const [state, mesh] of Object.entries(marks)) {
        mesh.material.opacity = this.value(`${key} ${state}`) * 0.92;
        mesh.visible = mesh.material.opacity > 0;
      }
    }
    const beat = (1 - Math.cos(this.spin * 3.6)) / 2;
    for (const [id, materials] of Object.entries(this.own)) {
      const [here, waits, works] = ["here", "waits", "works"].map((what) => this.value(`${id} ${what}`));
      for (const material of materials) {
        material.transparent = here < 1;
        material.opacity = here;
        if (material.emissiveMap) material.emissiveIntensity = here * (light[15] + (waits + works * 1.6) * beat);
        else material.emissive.setRGB(1, 0.62, 0.2).multiplyScalar((waits * 0.42 + works * 0.08) * beat);
      }
    }
    const swell = (id) => 1 + 0.12 * beat * this.value(`${id} waits`);
    this.follow(this.caravan, this.value("caravan"), this.value("caravan way"), this.riding ? 0.05 : 0);
    this.follow(this.train, this.train.middle + 0.34 * this.value("movearound works") * Math.sin(this.spin * 0.8), 1, 0);
    for (const { thing } of this.train.members) thing.scale.setScalar(swell("movearound"));
    this.circle(this.plane, this.value("airlink works"), 0.75, new Vector3(4.6, 0, 1.4), 0.62);
    this.plane.thing.scale.setScalar(swell("airlink"));
    this.circle(this.guide, this.value("experiences works"), 1.1, new Vector3(0.75, 0, -0.1), 0.6);
    this.guide.thing.scale.setScalar(swell("experiences"));
  }

  follow({ line, members }, middle, way, bounce) {
    members.forEach(({ thing, offset, away, lift }, i) => {
      const { point, ahead } = line.at(middle + offset * way);
      thing.position.copy(point);
      thing.position.y += lift + bounce * Math.abs(Math.sin(this.spin * 7 + i));
      thing.quaternion.setFromAxisAngle(UP, yaw(ahead) + away + (way < 0 ? Math.PI : 0));
    });
  }

  /** Leave the resting place for rounds about a middle point, as far as `works` says. */
  circle({ thing, spot, turn }, works, pace, middle, flat) {
    const angle = this.spin * pace, sin = Math.sin(angle), cos = Math.cos(angle);
    const [x, z] = [-middle.x, -middle.z];
    const away = new Vector3(x * cos - z * sin - x, 0, (x * sin + z * cos - z) * flat);
    const ahead = new Vector3(-x * sin - z * cos, 0, (x * cos - z * sin) * flat);
    // The turn it makes on its round, added to the way it faces at rest.
    const facing = new Vector3(1, 0, 0).applyQuaternion(turn);
    const swing = new Quaternion().setFromAxisAngle(UP, yaw(ahead) - yaw(facing)).multiply(turn);
    thing.position.copy(spot).addScaledVector(away, works);
    thing.quaternion.copy(turn).slerp(swing, smooth(works));
  }

  // Drawing ---------------------------------------------------------------------------------

  /** A picture and its labels in one place on the page. */
  openView({ frame, pose: name }, index) {
    const canvas = element("canvas", [], { className: "scene-canvas" });
    const places = Object.fromEntries(Object.keys(NAMES_AT).map((city) => {
      const marks = element("span", [], { className: "place-marks" });
      return [city, { marks, place: element("span", [element("b", city), marks], { className: "place" }, { "data-city": city, "data-state": "ok" }) }];
    }));
    const captions = Object.fromEntries(this.providers.map(({ id }) => [id, element("span", [], { className: "place-caption" }, { "data-caption": id })]));
    const layer = element("div", [canvas, ...Object.values(places).map(({ place }) => place), ...Object.values(captions)], { className: "scene-view" });
    frame.append(layer);
    this.dial(`pose ${index}`, POSES[name]);
    if (name === "trip") this.letTurn(canvas);
    return { frame, name, canvas, layer, places, captions, pen: canvas.getContext("2d"), seen: false };
  }

  /** Drag sideways to turn. Up and down still scrolls the page. */
  letTurn(canvas) {
    let last = null;
    canvas.addEventListener("pointerdown", (event) => { last = event.clientX; canvas.setPointerCapture(event.pointerId); });
    canvas.addEventListener("pointermove", (event) => {
      if (last === null) return;
      this.turn((last - event.clientX) * 0.006);
      last = event.clientX;
    });
    for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, () => { last = null; });
  }

  wake() {
    if (this.frame || this.gone || document.hidden || !this.views?.some(({ seen }) => seen)) return;
    this.frame = requestAnimationFrame((now) => this.tick(now));
  }

  tick(now) {
    this.frame = 0;
    const passed = this.last ? (now - this.last) / 1000 : 0.016;
    const busy = this.advance(Math.min(passed, 0.1));
    this.apply();
    this.renderer.shadowMap.needsUpdate = true;
    for (const [index, view] of this.views.entries()) if (view.seen) this.draw(view, index);
    this.last = busy ? now : 0;
    if (!busy) { this.slow = []; return; }
    this.watchSpeed(passed);
    this.wake();
  }

  /** A device that cannot keep up gets the lighter picture. */
  watchSpeed(passed) {
    if (this.quality === "low") return;
    this.slow.push(passed);
    if (this.slow.length < FRAMES) return;
    const middle = this.slow.sort((a, b) => a - b)[FRAMES / 2];
    this.slow = [];
    if (middle > SLOW_FRAME) this.setQuality("low");
  }

  draw({ frame, canvas, pen, name, places, captions }, index) {
    const { clientWidth: width, clientHeight: height } = frame;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio, RATIO[this.quality]);
    const [w, h] = [width, height].map((side) => Math.round(side * ratio));
    const big = this.renderer.domElement;
    if (big.width < w || big.height < h) this.renderer.setSize(Math.max(big.width, w), Math.max(big.height, h), false);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });

    this.aim(this.dials.get(`pose ${index}`).now, name === "trip" ? this.value("turn") : 0, width, height);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.setScissor(0, 0, w, h);
    this.renderer.setScissorTest(true);
    this.renderer.render(this.world, this.camera);
    pen.clearRect(0, 0, w, h);
    pen.drawImage(big, 0, big.height - h, w, h, 0, 0, w, h);

    // A label stays whole inside the frame, and leaves together with what it names. Sizes are read before anything moves.
    const labels = [...Object.entries(places).map(([city, { place }]) => [place, NAMES_AT[city]]), ...Object.entries(captions).map(([id, node]) => [node, CAPTIONS_AT[id]])];
    for (const [node, x, y, half, tall] of labels.map(([node, spot]) => {
      const at = new Vector3().fromArray(spot).project(this.camera);
      return [node, (at.x + 1) / 2 * width, (1 - at.y) / 2 * height, node.offsetWidth / 2 + 4, node.offsetHeight + 4];
    })) {
      const within = (value, low, high) => Math.min(Math.max(value, low), high);
      node.style.visibility = x > -40 && x < width + 40 && y > -40 && y < height + 40 ? "" : "hidden";
      node.style.transform = `translate(${within(x, half, width - half).toFixed(1)}px, ${within(y, tall, height).toFixed(1)}px) translate(-50%, -100%)`;
    }
    frame.dataset.live = "true";
  }

  /** Stand the camera so that the whole table is in the frame. */
  aim([x, y, z, far, up, side, lens, aspect, shift], turn, width, height) {
    const high = Math.min(height, width / aspect);
    const { left, top, w, h } = { w: high * aspect, h: high, left: (width - high * aspect) / 2, top: (height - high) / 2 };
    const step = new Vector3(Math.sin(side + turn) * Math.cos(up), Math.sin(up), Math.cos(side + turn) * Math.cos(up));
    this.camera.position.set(x, y, z).addScaledVector(step, far);
    this.camera.lookAt(x, y, z);
    Object.assign(this.camera, { fov: 2 * Math.atan(lens) * 180 / Math.PI, aspect: w / h, near: far - 14, far: far + 20 });
    this.camera.setViewOffset(w, h, shift * w - left, -top, width, height);
    this.camera.updateMatrixWorld();
  }
}

/** Load the model and make the picture ready. Throws when this browser cannot show it. */
export async function loadScene({ url, ...options }) {
  const loader = new GLTFLoader();
  // The texture inside the file loads as a plain image, so the page policy needs no blob: in connect-src.
  loader.register((parser) => { parser.textureLoader = new TextureLoader(); return { name: "texture-as-image" }; });
  const { scene: model } = await loader.loadAsync(url);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  const scene = new Scene({ model, renderer, ...options });
  scene.apply();
  await renderer.compileAsync(scene.world, scene.camera);
  return scene;
}
