// Shows the trip on the page. All text from catalogs goes through text nodes.
import { alternatives } from "./composer.js";
import { stopsOf, isComplete, missingFields } from "./brief.js";
import { offerTotal, showMoney } from "./budget.js";
import { addDays, clock, dateRange, dayOf, longDate } from "./dates.js";
import { button, element, glyph } from "./dom.js";
import { OffersView } from "./offers-view.js";
import { DIALOGS, clearTripDetails, openDialog } from "./review-dialog.js";
import { plural, t } from "./text.js";

const money = (amount, currency) => showMoney({ amount, currency });
const planName = (plan) => plan.edited ? t("trip.edited", { name: plan.name }) : plan.name;

export class TripView {
  constructor(root, trip) {
    Object.assign(this, { root, trip, day: 0, offers: new OffersView(trip) });
    this.body = root.querySelector("#trip-body");
    this.status = root.querySelector("#trip-status");
    trip.onChange(() => this.render());
    this.render();
  }

  /** Redraw. Focus stays where it is, because the assistant may have made the change. */
  render() {
    const { trip } = this;
    this.status.textContent = this.statusLine();
    const parts = trip.brief ? [this.brief(), trip.plan && this.variants(), this.issues(), trip.plan && this.days(), trip.plan && this.offers.render()] : [];
    this.body.replaceChildren(...[...parts, this.controls()].filter(Boolean));
    this.showDay(this.day);
  }

  /** Show one day of the plan, from 1, or every day with zero. */
  showDay(day) {
    this.day = day;
    for (const section of this.body.querySelectorAll("[data-plan-day]")) section.hidden = day > 0 && Number(section.dataset.planDay) !== day;
  }

  statusLine() {
    const { brief, plan, restored } = this.trip;
    if (!brief) return t("trip.empty");
    const saved = restored ? t("trip.restored") : "";
    if (plan) return saved + t("trip.plan", { name: planName(plan), total: money(plan.budget.total, plan.budget.currency), status: t(`trip.status.${plan.status}`) });
    const missing = missingFields(brief).map(({ ask_for: words }) => words);
    if (missing.length) return saved + t("trip.needed", { fields: missing.join(", ") });
    return saved + (this.trip.failed.size ? t("trip.no_prices", { names: this.trip.silentSites() }) : t("trip.no_plan"));
  }

  brief() {
    const { brief } = this.trip;
    const parts = isComplete(brief)
      ? stopsOf(brief).map(({ city, nights, arrive, leave }) => nights ? `${city} ${dateRange(arrive, leave)}` : city)
      : [brief.cities?.map(({ city }) => city).join(", "), brief.start_date && longDate(brief.start_date), brief.days && plural("trip.days", brief.days)].filter(Boolean);
    const people = brief.travellers && plural("trip.people", brief.travellers);
    const budget = brief.budget && t("trip.budget", { budget: money(brief.budget, brief.currency) });
    return element("p", [...parts, people, brief.level && t(`level.${brief.level}`), brief.interests.map((name) => t(`interest.${name}`)).join(", "), budget].filter(Boolean).join(", "), { className: "trip-brief" });
  }

  variants() {
    const buttons = this.trip.plans.map((plan) => button([element("span", planName(plan)), " ", element("strong", money(plan.budget.total, plan.budget.currency))], () => {
      this.trip.select(plan.id);
      this.body.querySelector(`[data-plan="${plan.id}"]`)?.focus();
    }, {}, { "aria-pressed": String(plan === this.trip.plan), "data-plan": plan.id }));
    return element("div", buttons, { className: "trip-variants" }, { role: "group", "aria-label": t("trip.plans") });
  }

  issues() {
    const { plan } = this.trip;
    if (!plan) return null;
    const line = ({ kind, message }) => element("li", [element("strong", `${t(`trip.kind.${kind}`)}: `), message], {}, { "data-kind": kind });
    const lines = plan.issues.filter(({ kind }) => kind !== "note").map(line);
    lines.push(...this.trip.gaps().map((text) => element("li", text)));
    const { suggestion } = plan;
    if (suggestion) {
      const [out, into] = [suggestion.remove_id, suggestion.add_id].map((id) => this.trip.pool.find((offer) => offer.offer_id === id));
      const { currency } = plan.budget;
      const words = t("trip.saving", { into: into.title, out: out.title, saves: money(suggestion.saves, currency), total: money(suggestion.new_total, currency) });
      lines.push(element("li", [words, this.swapButton(out, into, t("trip.swap_now"))]));
    }
    // Notes are advice, so they wait behind one line. The checks below list them too.
    const notes = plan.issues.filter(({ kind }) => kind === "note");
    if (notes.length) lines.push(element("li", element("details", [element("summary", t("trip.notes", { count: notes.length })), element("ul", notes.map(line))])));
    return lines.length ? element("ul", lines, { className: "trip-issues" }) : null;
  }

  days() {
    const { plan, brief } = this.trip;
    const open = this.trip.openTrip();
    const byDay = Map.groupBy(plan.items, (item) => dayOf(item.start));
    const photos = this.photos();
    return element("div", [...byDay].map(([day, items]) => element("section", [
      element("h3", t("trip.day", { n: day + 1, date: longDate(addDays(brief.start_date, day)) })),
      photos.get(addDays(brief.start_date, day)),
      element("ol", items.map((item) => this.item(item, open)), { className: "trip-items" }),
    ], {}, { "data-plan-day": day + 1 })));
  }

  /** A photo of each city, for the day of the first arrival there. */
  photos() {
    const cities = new Set();
    return new Map(stopsOf(this.trip.brief).filter(({ city, nights }) => nights && !cities.has(city) && cities.add(city)).map(({ city, arrive }) => {
      const name = city.toLowerCase();
      return [arrive, element("img", [], { className: "day-photo", src: `assets/photo-${name}.webp`, alt: t(`photos.${name}`) })];
    }));
  }

  item(item, open) {
    const time = `${clock(item.start)}–${clock(item.end)}`;
    if (!item.offer) return element("li", [element("span", time, { className: "item-time" }), element("p", t("trip.missing_leg", { from: item.from, to: item.to }))], { className: "item-missing" });
    const { offer, total, why } = item;
    const when = item.role === "stay" ? t("trip.from_nights", { time: clock(item.start), nights: plural("trip.nights", item.nights) }) : time;
    const link = element("a", t("trip.link"), { href: offer.source_url, target: "_blank", rel: "noopener noreferrer" }, { "aria-label": t("trip.link_for", { title: offer.title, provider: offer.provider_name }) });
    const others = alternatives(this.trip.plan, offer, open);
    const swap = others.length > 0 && element("details", [
      element("summary", t("trip.swap", { count: others.length })),
      element("ul", others.map((other) => {
        const price = showMoney(offerTotal(other, { travellers: this.trip.brief.travellers, nights: item.nights ?? 1 }));
        return element("li", this.swapButton(offer, other, `${other.title}, ${price}`));
      })),
    ]);
    return element("li", [
      element("span", when, { className: "item-time" }),
      element("div", [
        element("p", [element("strong", offer.title), element("span", showMoney(total), { className: "item-price" })], { className: "item-title" }),
        element("p", [glyph(offer.provider), `${offer.provider_name} `, element("b", offer.data_status, { className: "demo" }), " ", link], { className: "item-source" }),
        element("details", [element("summary", t("trip.why")), element("p", why)]),
        swap,
      ]),
    ]);
  }

  swapButton(out, into, label) {
    return button(label, () => {
      const result = this.trip.swap(out.offer_id, into.offer_id);
      if (!result.ok) this.status.textContent = result.reason;
      this.focusHeading();
    });
  }

  controls() {
    const { trip } = this;
    const saved = trip.savedPlan;
    const nodes = [
      trip.plan && button(t("trip.save"), () => this.save(), { className: "primary" }),
      saved && button(t("trip.open"), () => {
        trip.openPlan();
        this.status.textContent = t("trip.opened") + this.statusLine();
        this.focusHeading();
      }),
      (trip.brief || trip.canUndo) && button(t("trip.undo"), () => { trip.undo(); this.focusHeading(); }, { disabled: !trip.canUndo }),
      trip.brief && button(t("trip.delete"), async () => {
        if (await openDialog({ ...DIALOGS.clear_trip, details: clearTripDetails(trip) })) {
          trip.clear();
          this.focusHeading();
        }
      }),
    ].filter(Boolean);
    if (!nodes.length) return null;
    const time = trip.plan && trip.state.checked_at && new Date(trip.state.checked_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    return element("div", [time && element("p", t("trip.checked", { time })), ...nodes], { className: "trip-controls" });
  }

  save() {
    const { ok } = this.trip.savePlan();
    this.status.textContent = t(ok ? "trip.saved" : "trip.save_failed");
    this.focusHeading();
  }

  /** After the visitor's own click the pressed button is gone, so focus the heading. */
  focusHeading() { this.root.querySelector("h2").focus(); }
}
