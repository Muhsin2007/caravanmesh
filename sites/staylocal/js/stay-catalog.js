// StayLocal's catalog and its search rules. The page, the page's assistant and the
// action bridge all use this class, so every caller gets the same answer.

const DAY_MS = 86_400_000;
const MAX_OPTIONS = 3;

export class StayCatalog {
  /** Load the published catalog, the same file other sites can read. */
  static async load() {
    const url = new URL("../offers.json", import.meta.url);
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`offers.json answered HTTP ${response.status}`);
    return new StayCatalog(await response.json(), url.href);
  }

  /**
   * @param {object} data The parsed offers.json.
   * @param {string} baseUrl The address of offers.json. Offer links are relative to it.
   * @param {string} today YYYY-MM-DD.
   */
  constructor(data, baseUrl, today = StayCatalog.localDate(new Date())) {
    this.data = data;
    this.baseUrl = baseUrl;
    this.today = today;
  }

  static localDate(date) {
    const pad = (number) => String(number).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  cities() {
    return [...new Set(this.data.offers.map((offer) => offer.city))];
  }

  link(offer) {
    return new URL(offer.source_url, this.baseUrl).href;
  }

  policy() {
    return {
      ok: true,
      provider: this.data.provider,
      cities: this.cities(),
      valid_from: this.data.valid_from,
      valid_to: this.data.valid_to,
      ...this.data.policy,
      data_status: "DEMO",
    };
  }

  /**
   * Find up to three stays for each stop. One bad stop does not hide the others.
   * @param {{stops: {city: string, check_in: string, check_out: string}[], guests: number, level?: string}} query
   */
  search({ stops, guests, level }) {
    const results = stops.map((stop) => this.#searchStop(stop, guests, level));
    if (!results.some((result) => result.offers.length)) {
      return { ok: false, field: "stops", reason: results.map((result) => result.reason).join(" "), today: this.today };
    }
    return { ok: true, today: this.today, guests, data_status: "DEMO", stops: results };
  }

  #searchStop({ city, check_in, check_out }, guests, level) {
    const known = this.cities().find((name) => name.toLowerCase() === city.trim().toLowerCase());
    const stop = { city: known || city, check_in, check_out };
    const refuse = (reason) => ({ ...stop, offers: [], reason });

    if (!known) return refuse(`StayLocal has no stays in ${city}. It covers ${this.cities().join(", ")}.`);
    const nights = (Date.parse(check_out) - Date.parse(check_in)) / DAY_MS;
    if (!(nights >= 1)) return refuse(`${known}: check-out must be after check-in.`);
    if (check_in < this.today) return refuse(`${known}: check-in ${check_in} is in the past.`);
    const { valid_from, valid_to } = this.data;
    if (check_in < valid_from || check_out > valid_to) {
      return refuse(`${known}: offers are valid from ${valid_from} to ${valid_to}.`);
    }

    const fitting = this.data.offers.filter((offer) => offer.city === known && offer.max_guests >= guests);
    if (!fitting.length) return refuse(`${known}: no room sleeps ${guests} guests.`);
    // The smallest room that fits comes first, then the asked level, then the lowest price.
    fitting.sort((a, b) => a.max_guests - b.max_guests
      || (b.level === level) - (a.level === level)
      || a.price.amount - b.price.amount);
    return { ...stop, nights, offers: fitting.slice(0, MAX_OPTIONS).map((offer) => this.#option(offer, nights)) };
  }

  #option(offer, nights) {
    return {
      offer_id: offer.offer_id,
      title: offer.title,
      room: offer.room,
      level: offer.level,
      price: offer.price,
      total: { amount: offer.price.amount * nights, currency: offer.price.currency, basis: "per_room_per_stay" },
      max_guests: offer.max_guests,
      check_in_from: offer.check_in_from,
      check_out_until: offer.check_out_until,
      languages: offer.languages,
      tags: offer.tags,
      terms: offer.terms,
      link: this.link(offer),
    };
  }
}
