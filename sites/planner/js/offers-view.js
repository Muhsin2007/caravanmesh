// Every offer received, with sorting and a filter. The choices stay when the trip changes.
import { showMoney } from "./budget.js";
import { element } from "./dom.js";
import { SORTS, arrangeOffers } from "./offer-list.js";
import { PROVIDERS } from "./providers.js";
import { t } from "./text.js";

export class OffersView {
  constructor(trip) {
    this.trip = trip;
    this.title = element("summary");
    this.sort = element("select", SORTS.map((name) => element("option", t(`offers.${name}`), { value: name })), { name: "sort" });
    this.provider = element("select", [], { name: "provider" });
    this.list = element("ul");
    for (const field of [this.sort, this.provider]) field.addEventListener("change", () => this.fill());
    this.node = element("details", [
      this.title,
      element("div", [element("label", [`${t("offers.sort")} `, this.sort]), element("label", [`${t("offers.from")} `, this.provider])], { className: "offer-tools" }),
      this.list,
    ], { className: "offers" });
  }

  render() {
    const { pool } = this.trip;
    this.title.textContent = t("offers.title", { count: pool.length });
    const chosen = this.provider.value;
    const present = PROVIDERS.filter(({ id }) => pool.some(({ provider }) => provider === id));
    this.provider.replaceChildren(element("option", t("offers.all"), { value: "" }), ...present.map(({ id, name }) => element("option", name, { value: id })));
    this.provider.value = present.some(({ id }) => id === chosen) ? chosen : "";
    this.fill();
    return this.node;
  }

  fill() {
    const { pool, plan, brief } = this.trip;
    const used = new Set(plan.items.map(({ offer }) => offer?.offer_id));
    this.list.replaceChildren(...arrangeOffers(pool, { travellers: brief.travellers, sort: this.sort.value, provider: this.provider.value }).map(({ offer, total, time }) => {
      const price = showMoney(total);
      return element("li", [
        element("span", time, { className: "offer-time" }),
        element("span", [element("a", offer.title, { href: offer.source_url, target: "_blank", rel: "noopener noreferrer" }), element("small", [`${offer.provider_name} · `, element("b", offer.data_status, { className: "demo" }), used.has(offer.offer_id) ? ` · ${t("offers.in_plan")}` : ""])]),
        element("span", offer.category === "stay" ? t("offers.night", { price }) : price, { className: "offer-price" }),
      ]);
    }));
  }
}
