// Connects the two pictures to the trip and to what the sites are doing, and adds the
// day buttons. The note under the map says in words what the picture shows.
import { longDate } from "./dates.js";
import { button, element } from "./dom.js";
import { Picture } from "./picture.js";
import { PROVIDERS } from "./providers.js";
import { sceneFor } from "./scene-model.js";
import { t } from "./text.js";

/** The words for the chosen day, or for the whole route. */
export function describe(scene, day) {
  if (!scene.ready) return t("days.empty");
  const chosen = scene.days[day - 1];
  const parts = [chosen
    ? t(chosen.leg ? "days.travel" : "days.stay", { n: chosen.n, date: longDate(chosen.date), city: chosen.city, ...chosen.leg })
    : t("days.whole", { route: scene.route.join(", ") })];
  for (const [key, { state }] of Object.entries(scene.roads)) {
    if (state !== "ok") parts.push(t(`days.road_${state}`, { road: key.replace("|", " – ") }));
  }
  for (const [city, { state }] of Object.entries(scene.cities)) if (state === "conflict") parts.push(t("days.city_conflict", { city }));
  return parts.join(" ");
}

const TURN = 0.25; // one press of a turn button, in radians

export class RouteView {
  /** @param {{map: HTMLElement, days: HTMLElement, note: HTMLElement, trip: object, activity: object, onDay: (n: number) => void}} parts */
  constructor({ map, days, note, trip, activity, onDay }) {
    const captions = Object.fromEntries(["declined", "unavailable"].map((state) => [state, t(`scene.${state}`, { name: "{name}" })]));
    Object.assign(this, { days, note, trip, activity, onDay, day: 0, canTurn: false });
    this.picture = new Picture({ map, providers: PROVIDERS, captions, onModel: (on) => { this.canTurn = on; this.show(); } });
    trip.onChange(() => this.showTrip());
    activity.onChange(() => this.showAgents());
    // A trip from the last visit is shown at rest.
    this.showTrip(true);
    this.showAgents();
  }

  showAgents() {
    for (const { id } of PROVIDERS) this.picture.setAgentState(id, this.activity.stateOf(id));
  }

  showTrip(quiet = false) {
    this.scene = { ...sceneFor(this.trip), version: this.trip.state.checked_at, quiet };
    if (this.day > this.scene.days.length) this.day = 0;
    this.picture.setPlan(this.scene);
    this.show();
  }

  choose(day) {
    this.day = day;
    this.picture.focusDay(day);
    this.show();
    this.days.querySelector(`[data-day="${day}"]`)?.focus();
  }

  show() {
    const buttons = [0, ...this.scene.days.map(({ n }) => n)].map((n) => button(n ? t("days.day", { n }) : t("days.all"), () => this.choose(n), {}, { "data-day": n, "aria-pressed": String(n === this.day) }));
    const turns = [["days.turn_left", TURN], ["days.turn_right", -TURN]].map(([key, step]) => button(t(key), () => this.picture.turn(step)));
    this.days.replaceChildren(...[
      this.scene.ready && element("div", buttons, { className: "day-buttons" }, { role: "group", "aria-label": t("days.label") }),
      this.canTurn && element("div", turns, { className: "day-buttons" }, { role: "group", "aria-label": t("days.turn") }),
    ].filter(Boolean));
    this.note.textContent = describe(this.scene, this.day);
    this.onDay(this.day);
  }
}
