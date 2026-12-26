// The trip's details in ordinary fields, for a visitor who does not want to type a
// sentence. It has no message field: the assistant's box stays the only one.
import { INTERESTS, COVERED_CITIES, LEVELS, isComplete, stopsOf } from "./brief.js";
import { showMoney } from "./budget.js";
import { addDays, longDate } from "./dates.js";
import { element } from "./dom.js";
import { plural, t } from "./text.js";

const STOPS = 3;
const label = (words, field, className = "") => element("label", [element("span", words), field], { className });
const number = (name, min, max, attributes = {}) => element("input", [], { type: "number", name, min, max, step: 1, inputMode: "numeric" }, attributes);
const check = (name, value, words) => element("label", [element("input", [], { type: "checkbox", name, value }), words], { className: "check" });
const options = (values, words, empty) => [element("option", empty, { value: "" }), ...values.map((value) => element("option", words(value), { value }))];

/** The request a visitor would write for this brief. The visitor reads and sends it. */
export function requestFor(brief) {
  const cities = stopsOf(brief).map(({ city, nights }) => nights ? `${city} ${plural("trip.nights", nights)}` : city).join(", ");
  const more = [
    brief.return_to_start ? "" : t("form.request_oneway"),
    brief.level ? t("form.request_level", { level: brief.level }) : "",
    brief.interests.length ? t("form.request_interests", { interests: brief.interests.join(", ") }) : "",
    brief.budget ? t("form.request_budget", { budget: showMoney({ amount: brief.budget, currency: brief.currency }) }) : "",
  ].join("");
  return t("form.request", { cities, date: longDate(brief.start_date), days: plural("trip.days", brief.days), people: plural("trip.people", brief.travellers), more });
}

/** What the fields say, as input for the trip. An emptied optional field clears its value. */
export function readFields(data) {
  const cities = Array.from({ length: STOPS }, (_, index) => ({ city: data.get(`city${index}`), nights: Number(data.get(`nights${index}`)) })).filter(({ city }) => city);
  const optional = (name, make = String) => data.get(name) ? make(data.get(name)) : undefined;
  return {
    cities, start_date: data.get("start_date"), travellers: Number(data.get("travellers")), budget: optional("budget", Number),
    level: optional("level"), interests: data.getAll("interests"), return_to_start: data.has("return_to_start"),
  };
}

export class TripForm {
  /** @param {{form: HTMLFormElement, details: HTMLDetailsElement, trip: object}} parts */
  constructor({ form, details, trip }) {
    Object.assign(this, { form, details, trip });
    this.message = element("p", [], { className: "form-message" }, { role: "status" });
    this.budgetLabel = element("span");
    form.replaceChildren(
      element("fieldset", [
        element("legend", t("form.cities")),
        ...Array.from({ length: STOPS }, (_, index) => element("div", [
          label(t("form.stop", { n: index + 1 }), element("select", options(COVERED_CITIES, String, t("form.none")), { name: `city${index}`, required: index === 0 })),
          label(t("form.nights"), number(`nights${index}`, index ? 1 : 0, 20, { "aria-label": t("form.nights_at", { n: index + 1 }) })),
        ], { className: "stop" })),
        check("return_to_start", "yes", t("form.return")),
      ]),
      element("div", [
        label(t("form.start"), element("input", [], { type: "date", name: "start_date", required: true })),
        label(t("form.people"), Object.assign(number("travellers", 1, 20), { required: true })),
        element("label", [this.budgetLabel, number("budget", 1, 1000000)]),
        label(t("form.level"), element("select", options(LEVELS, (level) => t(`level.${level}`), t("form.any")), { name: "level" })),
      ], { className: "fields" }),
      element("fieldset", [element("legend", t("form.interests")), element("div", INTERESTS.map((name) => check("interests", name, t(`interest.${name}`))), { className: "checks" })]),
      element("button", t("form.save"), { type: "submit", className: "primary" }),
      this.message,
    );
    form.addEventListener("submit", (event) => { event.preventDefault(); this.save(); });
    trip.onChange(() => this.follow());
    this.follow();
    details.open = !trip.plan;
  }

  /** Show the trip's values when somebody else changed them. */
  follow() {
    const { brief, plan } = this.trip;
    if (this.hadPlan === false && plan) this.details.open = false;
    this.hadPlan = Boolean(plan);
    if (brief === this.shown && this.shown !== undefined) return;
    this.shown = brief;
    const { elements } = this.form;
    const cities = brief?.cities ?? COVERED_CITIES.map((city, index) => ({ city, nights: index === 1 ? 2 : 1 }));
    for (let index = 0; index < STOPS; index += 1) {
      elements[`city${index}`].value = cities[index]?.city ?? "";
      elements[`nights${index}`].value = cities[index]?.nights ?? 1;
    }
    elements.return_to_start.checked = brief?.return_to_start ?? true;
    elements.start_date.min = this.trip.today;
    elements.start_date.value = brief?.start_date ?? addDays(this.trip.today, 14);
    elements.travellers.value = brief?.travellers ?? 2;
    elements.budget.value = brief?.budget ?? "";
    elements.level.value = brief?.level ?? "";
    this.budgetLabel.textContent = t("form.budget", { currency: brief?.currency ?? "USD" });
    for (const box of this.form.querySelectorAll("[name=interests]")) box.checked = brief?.interests.includes(box.value) ?? false;
  }

  save() {
    const fields = readFields(new FormData(this.form));
    const result = fields.cities.length ? this.trip.setBrief(fields) : { ok: false, reason: t("form.need_city") };
    this.message.dataset.ok = String(result.ok);
    if (!result.ok) { this.message.textContent = result.reason; return; }
    const input = document.querySelector("#ns-input");
    const ready = input && !input.disabled && !input.value.trim() && isComplete(this.trip.brief);
    if (ready) {
      input.value = requestFor(this.trip.brief);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      input.scrollIntoView({ block: "center" });
    }
    this.message.textContent = t(ready ? "form.saved" : "form.saved_only");
  }
}
