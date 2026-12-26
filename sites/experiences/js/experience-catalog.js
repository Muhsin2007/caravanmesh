// Local Experiences' catalog and its search rules. The page, the page's assistant and
// the action bridge all use this class, so every caller gets the same answer.

const DAY_MS = 86_400_000;
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MAX_OPTIONS = 3;
const MAX_DAYS = 14;

export class ExperienceCatalog {
  /** Load the published catalog, the same file other sites can read. */
  static async load() {
    const url = new URL("../offers.json", import.meta.url);
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`offers.json answered HTTP ${response.status}`);
    return new ExperienceCatalog(await response.json(), url.href);
  }

  /**
   * @param {object} data The parsed offers.json. Each city's highlights come first in it.
   * @param {string} baseUrl The address of offers.json. Offer links are relative to it.
   * @param {string} today YYYY-MM-DD.
   */
  constructor(data, baseUrl, today = ExperienceCatalog.localDate(new Date())) {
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
   * Find up to three experiences for each city, with their start times on each day.
   * One bad stop does not hide the others.
   * @param {{
   *   stops: {city: string, first_day: string, last_day: string}[],
   *   guests: number, interests?: string[], language?: string,
   * }} query
   */
  search({ stops, guests, interests = [], language }) {
    const results = stops.map((stop) => this.#searchStop(stop, guests, interests, language));
    if (!results.some((result) => result.offers.length)) {
      return { ok: false, field: "stops", reason: results.map((result) => result.reason).join(" "), today: this.today };
    }
    return { ok: true, today: this.today, guests, data_status: "DEMO", stops: results };
  }

  #searchStop({ city, first_day, last_day }, guests, interests, language) {
    const known = this.cities().find((name) => name.toLowerCase() === city.trim().toLowerCase());
    const stop = { city: known || city, first_day, last_day };
    const refuse = (reason) => ({ ...stop, offers: [], reason });

    if (!known) return refuse(`Local Experiences has nothing in ${city}. It covers ${this.cities().join(", ")}.`);
    const days = (Date.parse(last_day) - Date.parse(first_day)) / DAY_MS + 1;
    if (!(days >= 1)) return refuse(`${known}: the last day is before the first day.`);
    if (days > MAX_DAYS) return refuse(`${known}: ask for at most ${MAX_DAYS} days at a time.`);
    if (first_day < this.today) return refuse(`${known}: ${first_day} is in the past.`);
    const { valid_from, valid_to } = this.data;
    if (first_day < valid_from || last_day > valid_to) return refuse(`${known}: offers are valid from ${valid_from} to ${valid_to}.`);

    const fitting = this.data.offers
      .filter((offer) => offer.city === known && offer.max_guests >= guests
        && (!language || offer.languages.includes(language))
        && (!interests.length || offer.tags.some((tag) => interests.includes(tag))))
      .map((offer) => ({ offer, slots: ExperienceCatalog.slots(offer, first_day, days) }))
      .filter(({ slots }) => slots.length);
    if (!fitting.length) return refuse(`${known}: nothing fits ${guests} guests with these interests, days and language.`);
    return { ...stop, offers: ExperienceCatalog.#pick(fitting, interests).map((entry) => this.#option(entry, guests)) };
  }

  /** The start times on each day of the stay, from the offer's weekly schedule. */
  static slots(offer, firstDay, days) {
    return Array.from({ length: days }, (_, index) => new Date(Date.parse(firstDay) + index * DAY_MS))
      .filter((day) => offer.schedule.days.includes(WEEKDAYS[day.getUTCDay()]))
      .map((day) => ({ date: day.toISOString().slice(0, 10), starts: offer.schedule.starts }));
  }

  /** Take one offer for each interest in turn, so "history, food" does not return three walks. */
  static #pick(fitting, interests) {
    if (!interests.length) return fitting.slice(0, MAX_OPTIONS);
    const left = [...fitting];
    const picked = [];
    for (let turn = 0; picked.length < MAX_OPTIONS && left.length; turn += 1) {
      const interest = interests[turn % interests.length];
      const at = left.findIndex(({ offer }) => offer.tags.includes(interest));
      if (at >= 0) picked.push(...left.splice(at, 1));
    }
    return picked;
  }

  #option({ offer, slots }, guests) {
    const amount = offer.price.basis === "per_person" ? offer.price.amount * guests : offer.price.amount;
    return {
      offer_id: offer.offer_id,
      kind: offer.kind,
      title: offer.title,
      level: offer.level,
      slots,
      duration_min: offer.duration_min,
      meeting_point: offer.meeting_point,
      price: offer.price,
      total: { amount, currency: offer.price.currency, basis: "all_guests" },
      max_guests: offer.max_guests,
      languages: offer.languages,
      tags: offer.tags,
      terms: offer.terms,
      link: this.link(offer),
    };
  }
}
