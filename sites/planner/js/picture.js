// Chooses what the picture next to the plan shows: the SVG map or the 3D model. The model
// loads last. Without it the map shows the same states.
import { element } from "./dom.js";
import { mountMap } from "./route-map.js";

const MODEL = "assets/caravan.glb";

/** Ask before the download. A browser that would draw in software counts as one without WebGL. */
function canDraw() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

/** A phone with little memory or few cores starts without shadows. */
const isWeak = () => window.matchMedia("(pointer: coarse)").matches && ((navigator.deviceMemory ?? 8) <= 4 || navigator.hardwareConcurrency <= 4);

const quietMoment = async () => {
  if (document.readyState !== "complete") await new Promise((done) => window.addEventListener("load", done, { once: true }));
  await new Promise((done) => (window.requestIdleCallback ? window.requestIdleCallback(done, { timeout: 3000 }) : setTimeout(done, 300)));
};

export class Picture {
  /** @param {{map: HTMLElement, providers: object[], captions: Record<string, string>, onModel: (on: boolean) => void}} options */
  constructor({ map, providers, captions, onModel }) {
    Object.assign(this, { map, providers, captions, onModel, agents: new Map(), plan: null, day: 0, model: null, calm: window.matchMedia("(prefers-reduced-motion: reduce)") });
    this.frame = map.appendChild(element("div", [], { className: "scene scene-3d" }, { "data-light": "dusk" }));
    this.drawn = mountMap(map, { providers, captions });
    this.show();
    this.calm.addEventListener("change", () => (this.calm.matches ? this.stop() : this.start()));
    this.start();
  }

  setAgentState(provider, state) {
    this.agents.set(provider, state);
    for (const picture of this.pictures()) picture.setAgentState(provider, state);
  }

  setPlan(plan) {
    this.plan = plan;
    for (const picture of this.pictures()) picture.setPlan(plan);
  }

  focusDay(day) {
    this.day = day;
    this.drawn.focusDay(day);
    this.model?.focusDay(day);
  }

  turn(step) { this.model?.turn(step); }

  pictures() { return [this.drawn, this.model].filter(Boolean); }

  show() {
    this.map.dataset.view = this.model ? "model" : "drawn";
    this.drawn.setQuality(this.model ? "low" : "high"); // a map nobody sees does not move
  }

  async start() {
    if (this.model || this.starting || this.calm.matches) return;
    this.starting = true;
    try {
      await quietMoment();
      if (!canDraw()) return;
      const { loadScene } = await import("./scene.js");
      const model = await loadScene({
        url: MODEL, providers: this.providers, captions: this.captions, onFail: () => this.stop(),
        views: [{ frame: this.frame, pose: "trip" }],
      });
      if (this.calm.matches) return model.dispose();
      if (isWeak()) model.setQuality("low");
      // What happened while it loaded, shown at rest.
      if (this.plan) model.setPlan({ ...this.plan, quiet: true });
      for (const [provider, state] of this.agents) model.setAgentState(provider, state);
      if (this.day) model.focusDay(this.day);
      this.model = model;
      this.show();
      this.onModel(true);
    } catch (error) {
      console.warn("The 3D picture is not available. The page shows the map instead.", error);
    } finally {
      this.starting = false;
    }
  }

  /** Back to the map, with the same states. */
  stop() {
    if (!this.model) return;
    this.model.dispose();
    this.model = null;
    this.show();
    this.onModel(false);
  }
}
