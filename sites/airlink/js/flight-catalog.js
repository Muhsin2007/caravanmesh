// AirLink's catalog and its search rules. The page, the page's assistant and the
// action bridge all use this class, so every caller gets the same answer.

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MAX_OPTIONS = 3;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export class FlightCatalog {
  /** Load the published catalog, the same file other sites can read. */
  static async load() {
    const url = new URL("../offers.json", import.meta.url);
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`offers.json answered HTTP ${response.status}`);
    return new FlightCatalog(await response.json(), url.href);
  }

  /**
   * @param {object} data The parsed offers.json.
   * @param {string} baseUrl The address of offers.json. Offer links are relative to it.
   * @param {string} today YYYY-MM-DD.
   */
  constructor(data, baseUrl, today = FlightCatalog.localDate(new Date())) {
    this.data = data;
    this.baseUrl = baseUrl;
    this.today = today;
  }

  static localDate(date) {
    const pad = (number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /** "09:30" plus 75 minutes is "10:45". */
  static arrival(start, minutes) {
    const [hours, mins] = start.split(":").map(Number);
    const end = hours * 60 + mins + minutes;
    const pad = (number) => String(number).padStart(2, "0");
    return `${pad(Math.floor(end / 60) % 24)}:${pad(end % 60)}`;
  }

  routes() {
    return [...new Set(this.data.offers.map((offer) => `${offer.from} to ${offer.to}`))];
  }

  link(offer) {
    return new URL(offer.source_url, this.baseUrl).href;
  }

  /** One flight in full, or, without an ID, the routes and rules for all flights. */
  details({ offer_id } = {}) {
    const rules = { routes: this.routes(), valid_from: this.data.valid_from, valid_to: this.data.valid_to, ...this.data.policy };
    const common = { ok: true, today: this.today, provider: this.data.provider, data_status: "DEMO" };
    if (!offer_id) return { ...common, rules, train_is_better: this.data.advice };
    const offer = this.data.offers.find((candidate) => same(candidate.offer_id, offer_id));
    if (!offer) return { ok: false, field: "offer_id", reason: `AirLink has no offer ${offer_id}.`, today: this.today };
    return { ...common, offer: { ...offer, link: this.link(offer) }, rules };
  }

  /**
   * Find up to three flights for each leg. One bad leg does not hide the others.
   * @param {{legs: {from: string, to: string, date: string}[], passengers: number, level?: string}} query
   */
  search({ legs, passengers, level }) {
    const results = legs.map((leg) => this.#searchLeg(leg, passengers, level));
    if (!results.some((result) => result.offers.length)) {
      const reason = [...new Set(results.map((result) => result.reason))].join(" ");
      return { ok: false, field: "legs", reason, routes: this.routes(), today: this.today };
    }
    return { ok: true, today: this.today, passengers, data_status: "DEMO", legs: results };
  }

  #searchLeg({ from, to, date }, passengers, level) {
    const refuse = (reason) => ({ from, to, date, offers: [], reason });
    const advice = this.data.advice.find(({ between: [a, b] }) =>
      (same(a, from) && same(b, to)) || (same(a, to) && same(b, from)));
    if (advice) return refuse(advice.reason);

    const route = this.data.offers.filter((offer) => same(offer.from, from) && same(offer.to, to));
    if (!route.length) return refuse(`AirLink has no flights from ${from} to ${to}. It flies ${this.routes().join(" and ")}.`);
    const { valid_from, valid_to } = this.data;
    if (date < this.today) return refuse(`${from} to ${to}: ${date} is in the past.`);
    if (date < valid_from || date > valid_to) return refuse(`${from} to ${to}: offers are valid from ${valid_from} to ${valid_to}.`);

    const weekday = WEEKDAYS[new Date(date).getUTCDay()];
    const fitting = route.filter((offer) => offer.max_guests >= passengers && offer.schedule.days.includes(weekday));
    if (!fitting.length) return refuse(`${from} to ${to}: no fare takes ${passengers} passengers in one order.`);
    // The asked level comes first, then the lowest price.
    fitting.sort((a, b) => (b.level === level) - (a.level === level) || a.price.amount - b.price.amount);
    return { from: route[0].from, to: route[0].to, date, offers: fitting.slice(0, MAX_OPTIONS).map((offer) => this.#option(offer, passengers)) };
  }

  #option(offer, passengers) {
    const [departure] = offer.schedule.starts;
    return {
      offer_id: offer.offer_id,
      title: offer.title,
      level: offer.level,
      departure,
      arrival: FlightCatalog.arrival(departure, offer.duration_min),
      duration_min: offer.duration_min,
      price: offer.price,
      total: { amount: offer.price.amount * passengers, currency: offer.price.currency, basis: "all_passengers" },
      tags: offer.tags,
      terms: offer.terms,
      link: this.link(offer),
    };
  }
}
