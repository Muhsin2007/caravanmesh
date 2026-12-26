// The budget section: the total against the limit, the breakdown and the checks.
import { showMoney } from "./budget.js";
import { checksFor } from "./checks.js";
import { element } from "./dom.js";
import { t } from "./text.js";

export class BudgetView {
  constructor(body, trip) {
    Object.assign(this, { body, trip });
    trip.onChange(() => this.render());
    this.render();
  }

  render() {
    const { plan } = this.trip;
    this.body.replaceChildren(...(plan ? [this.total(plan.budget), this.breakdown(plan.budget), this.checks(plan)] : [element("p", t("budget.empty"))]));
  }

  total({ total, limit, remaining, over, currency }) {
    const money = (amount) => showMoney({ amount, currency });
    let words = t("budget.no_limit");
    if (over) words = t("budget.over", { amount: money(over) });
    else if (remaining !== null) words = t("budget.left", { amount: money(remaining) });
    // The words above say the same as the bar.
    const bar = limit === null ? null : element("meter", [], { className: "budget-bar", min: 0, max: Math.max(limit, total), value: total }, { "aria-hidden": "true" });
    return element("div", [
      element("p", [element("strong", money(total)), limit === null ? null : ` ${t("budget.of", { limit: money(limit) })}`], { className: "budget-total" }),
      bar, element("p", words),
    ], { className: "budget-sum" }, { "data-over": String(Boolean(over)) });
  }

  breakdown({ by_category: parts, currency }) {
    const rows = Object.entries(parts).map(([name, amount]) => element("div", [element("dt", t(`category.${name}`)), element("dd", showMoney({ amount, currency }))]));
    return element("div", [element("h3", t("budget.breakdown")), element("dl", rows)], { className: "budget-parts" });
  }

  checks(plan) {
    return element("div", [element("h3", t("budget.checks")), element("ul", checksFor(plan).map(({ id, result, messages }) => element("li", [
      element("span", t(`check.${id}`)), element("strong", t(`budget.result.${result}`)), ...messages.map((message) => element("p", message)),
    ], {}, { "data-result": result })))], { className: "budget-checks" });
  }
}
