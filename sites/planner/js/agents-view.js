// The four travel sites with their state, and the log. The runtime's own card asks for
// permission; a row only leads to it.
import { button, element } from "./dom.js";
import { PROVIDERS } from "./providers.js";
import { plural, t } from "./text.js";

export class AgentsView {
  constructor({ list, log, empty, activity, trip }) {
    Object.assign(this, { list, log, empty, activity, trip, shown: 0 });
    this.rows = new Map(PROVIDERS.map((provider) => [provider.id, this.row(provider)]));
    list.replaceChildren(...[...this.rows.values()].map(({ node }) => node));
    activity.onChange(() => this.render());
    trip.onChange(() => this.render());
    this.render();
  }

  row({ id, name, link, offers }) {
    const { host } = new URL(link);
    const state = element("p", [], { className: "agent-state" });
    const show = button(t("agents.show"), () => AgentsView.showQuestion(host), { hidden: true }, { "aria-label": t("agents.show_for", { name }) });
    const site = element("a", host, { href: link, target: "_blank", rel: "noopener noreferrer" }, { "aria-label": t("agents.opens", { name, host }) });
    const node = element("li", [element("div", [], { className: "agent-picture" }, { "aria-hidden": "true" }), element("div", [element("h3", name), element("p", offers, { className: "agent-offers" }), site]), element("div", [state, show])], {}, { "data-site": id });
    return { node, state, show };
  }

  render() {
    for (const [id, { node, state, show }] of this.rows) {
      const now = this.activity.stateOf(id);
      const count = this.trip.pool.filter(({ provider }) => provider === id).length;
      const known = count > 0 && (now === "idle" || now === "answered");
      const words = known ? plural("agents.offers", count) : t(`agents.${now}`);
      node.dataset.state = now === "idle" && known ? "answered" : now;
      if (state.textContent !== words) state.textContent = words;
      show.hidden = now !== "waiting";
    }
    this.renderLog();
  }

  renderLog() {
    this.empty.hidden = this.activity.log.length > 0;
    if (this.activity.log.at(-1) === this.last) return;
    this.last = this.activity.log.at(-1);
    this.log.replaceChildren(...this.activity.log.map(({ time, kind, host, text }) => element("li", [
      element("time", time.toLocaleTimeString("en-GB"), { dateTime: time.toISOString() }),
      element("strong", t(`log.kind.${kind}`)),
      element("span", host ?? t("log.here")),
      element("p", text),
    ])));
  }

  /** Bring the newest open card for this site into view and focus its title. */
  static showQuestion(host) {
    const cards = [...document.querySelectorAll("#ns-msgs .ns-consent:has(.ns-consent-actions)")];
    const card = cards.findLast(({ textContent }) => textContent.includes(host)) ?? cards.at(-1);
    const title = card?.querySelector(".ns-consent-title");
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
  }
}
