// MoveAround's catalog and its search rules. The page, the page's assistant and the
// action bridge all use this class, so every caller gets the same answer.

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MAX_OPTIONS = 3;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export class TransportCatalog {
  /** Load the published catalog, the same file other sites can read. */
  static async load() {
    const url = new URL("../offers.json", import.meta.url);
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`offers.json answered HTTP ${response.status}`);
    return new TransportCatalog(await response.json(), url.href);
  }

  /**
   * @param {object} data The parsed offers.json.
   * @param {string} baseUrl The address of offers.json. Offer links are relative to it.
   * @param {string} today YYYY-MM-DD.
   */
  constructor(data, baseUrl, today = TransportCatalog.localDate(new Date())) {
    this.data = data;
    this.baseUrl = baseUrl;
    this.today = today;
  }

  static localDate(date) {
    const pad = (number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  /** "09:50" plus 100 minutes is "11:30". */
  static arrival(start, minutes) {
    const [hours, mins] = start.split(":").map(Number);
    const end = hours * 60 + mins + minutes;
    const pad = (number) => String(number).padStart(2, "0");
    return `${pad(Math.floor(end / 60) % 24)}:${pad(end % 60)}`;
  }

  routes() {
    return [...new Set(this.data.offers.filter((offer) => offer.from).map((offer) => `${offer.from} to ${offer.to}`))];
  }

  transferCities() {
    return [...new Set(this.data.offers.filter((offer) => offer.category === "transfer").map((offer) => offer.city))];
  }

  link(offer) {
    return new URL(offer.source_url, this.baseUrl).href;
  }

  /** One offer in full, or, without an ID, the routes and rules for all transport. */
  details({ offer_id } = {}) {
    const rules = {
      routes: this.routes(), transfer_cities: this.transferCities(),
      valid_from: this.data.valid_from, valid_to: this.data.valid_to, ...this.data.policy,
    };
    const common = { ok: true, today: this.today, provider: this.data.provider, data_status: "DEMO" };
    if (!offer_id) return { ...common, rules };
    const offer = this.data.offers.find((candidate) => same(candidate.offer_id, offer_id));
    if (!offer) return { ok: false, field: "offer_id", reason: `MoveAround has no offer ${offer_id}.`, today: this.today };
    return { ...common, offer: { ...offer, link: this.link(offer) }, rules };
  }

  /**
   * Find up to three options for each leg between cities and each transfer inside a city.
   * One bad entry does not hide the others.
   * @param {{
   *   passengers: number, level?: string,
   *   legs?: {from: string, to: string, date: string, mode?: string}[],
   *   transfers?: {city: string, point: string, date: string}[],
   * }} query
   */
  search({ legs = [], transfers = [], passengers, level }) {
    if (!legs.length && !transfers.length) {
      return { ok: false, field: "legs", reason: "Give at least one leg between cities or one transfer.", today: this.today };
    }
    const found = legs.map((leg) => this.#searchLeg(leg, passengers, level));
    const moved = transfers.map((transfer) => this.#searchTransfer(transfer, passengers));
    const all = [...found, ...moved];
    if (!all.some((result) => result.offers.length)) {
      const reason = [...new Set(all.map((result) => result.reason))].join(" ");
      return { ok: false, field: legs.length ? "legs" : "transfers", reason, routes: this.routes(), today: this.today };
    }
    return { ok: true, today: this.today, passengers, data_status: "DEMO", legs: found, transfers: moved };
  }

  #searchLeg({ from, to, date, mode }, passengers, level) {
    const refuse = (reason) => ({ from, to, date, offers: [], reason });
    const route = this.data.offers.filter((offer) => offer.from && same(offer.from, from) && same(offer.to, to));
    if (!route.length) return refuse(`MoveAround has no transport from ${from} to ${to}. It covers ${this.routes().join(", ")}.`);
    const badDate = this.#badDate(date);
    if (badDate) return refuse(`${from} to ${to}: ${badDate}`);

    const weekday = WEEKDAYS[new Date(date).getUTCDay()];
    const fitting = route.filter((offer) => offer.max_guests >= passengers
      && (!mode || offer.category === mode)
      && (!offer.schedule || offer.schedule.days.includes(weekday)));
    if (!fitting.length) return refuse(`${from} to ${to}: no ${mode ?? "train or car"} for ${passengers} passengers.`);
    // The asked level comes first, then the lowest price for the whole party.
    fitting.sort((a, b) => (b.level === level) - (a.level === level)
      || TransportCatalog.total(a, passengers) - TransportCatalog.total(b, passengers));
    const { from: start, to: end } = route[0];
    return { from: start, to: end, date, offers: this.#options(fitting, passengers) };
  }

  #searchTransfer({ city, point, date }, passengers) {
    const refuse = (reason) => ({ city, point, date, offers: [], reason });
    const known = this.transferCities().find((name) => same(name, city));
    if (!known) return refuse(`MoveAround has no transfers in ${city}. It covers ${this.transferCities().join(", ")}.`);
    const badDate = this.#badDate(date);
    if (badDate) return refuse(`${known} transfer: ${badDate}`);
    const fitting = this.data.offers.filter((offer) => offer.category === "transfer"
      && offer.city === known && offer.point === point && offer.max_guests >= passengers);
    if (!fitting.length) return refuse(`${known} ${point}: no vehicle takes ${passengers} passengers.`);
    fitting.sort((a, b) => a.price.amount - b.price.amount);
    return { city: known, point, date, offers: this.#options(fitting, passengers) };
  }

  #badDate(date) {
    const { valid_from, valid_to } = this.data;
    if (date < this.today) return `${date} is in the past.`;
    if (date < valid_from || date > valid_to) return `offers are valid from ${valid_from} to ${valid_to}.`;
    return null;
  }

  static total(offer, passengers) {
    return offer.price.basis === "per_person" ? offer.price.amount * passengers : offer.price.amount;
  }

  #options(offers, passengers) {
    return offers.slice(0, MAX_OPTIONS).map((offer) => {
      const departure = offer.schedule?.starts[0];
      return {
        offer_id: offer.offer_id,
        category: offer.category,
        title: offer.title,
        level: offer.level,
        ...(departure
          ? { departure, arrival: TransportCatalog.arrival(departure, offer.duration_min) }
          : { pick_up_between: offer.on_demand }),
        duration_min: offer.duration_min,
        price: offer.price,
        total: { amount: TransportCatalog.total(offer, passengers), currency: offer.price.currency, basis: "all_passengers" },
        max_guests: offer.max_guests,
        tags: offer.tags,
        terms: offer.terms,
        link: this.link(offer),
      };
    });
  }
}
