// Reads a partner's public offers.json. This is the planner's only source of prices, times
// and terms: text from an assistant never sets them. A partner's file is still data from
// another site, so every field is checked and copied one by one.
import { PROVIDERS } from "./providers.js";

const TIMEOUT_MS = 8000;
const MAX_LENGTH = 1000000;
const TEXT_LIMIT = 300;
const LIST_LIMIT = 30;
const NUMBER_LIMIT = 1000000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const OFFER_ID = /^[A-Z]{2}(-[A-Z0-9]+)+$/;
const POINTS = ["station", "airport", "city"];
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const STATUSES = ["DEMO", "LIVE_RESULT", "AVAILABILITY_CHECKED", "BOOKING_CONFIRMED", "UNVERIFIED"];

/** One line of plain text: no control characters and none that hide or reverse text. */
const plainText = (value) => value.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, TEXT_LIMIT);
const text = (value) => typeof value === "string" && plainText(value) !== "";
const matches = (pattern) => (value) => typeof value === "string" && pattern.test(value);
const oneOf = (list) => (value) => list.includes(value);
const count = (value) => Number.isInteger(value) && value >= 1 && value <= NUMBER_LIMIT;
/** A day that exists, so not 2027-02-30. */
const date = (value) => matches(DATE)(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const listOf = (check) => (value) => Array.isArray(value) && value.length > 0 && value.length <= LIST_LIMIT && value.every(check);
const hours = (value) => TIME.test(value?.from) && TIME.test(value?.to) && value.from <= value.to;
const weekly = (value) => listOf(oneOf(DAYS))(value?.days) && listOf(matches(TIME))(value?.starts);

const COMMON = {
  offer_id: matches(OFFER_ID), provider: text, title: text, terms: text, source_url: text,
  level: oneOf(["budget", "mid-range", "upscale"]), max_guests: count, tags: listOf(text),
  last_updated: date, data_status: oneOf(STATUSES), valid_from: date, valid_to: date,
  price: (value) => Number.isFinite(value?.amount) && value.amount >= 0 && value.amount <= NUMBER_LIMIT && /^[A-Z]{3}$/.test(value.currency)
    && ["per_room_per_night", "per_person", "per_group"].includes(value.basis),
};
const ROUTE = { from: text, to: text, from_point: oneOf(POINTS), to_point: oneOf(POINTS), duration_min: count };
const BY_CATEGORY = {
  stay: { city: text, check_in_from: matches(TIME), check_out_until: matches(TIME) },
  flight: { ...ROUTE, schedule: weekly },
  train: { ...ROUTE, schedule: weekly },
  car: { ...ROUTE, on_demand: hours },
  transfer: { city: text, point: oneOf(["station", "airport"]), on_demand: hours, duration_min: count },
  experience: { city: text, schedule: weekly, duration_min: count },
};

/** Values with parts are copied part by part, so nothing unchecked comes along. */
const COPY = {
  price: ({ amount, currency, basis }) => ({ amount, currency, basis }),
  tags: (tags) => tags.map(plainText),
  schedule: ({ days, starts }) => ({ days: [...days], starts: [...starts] }),
  on_demand: ({ from, to }) => ({ from, to }),
};

/** A checked copy of one offer with only the fields the planner uses, or null. */
export function cleanOffer(raw, provider) {
  if (!raw || !Object.hasOwn(BY_CATEGORY, raw.category) || raw.provider !== provider.id) return null;
  const offer = { category: raw.category };
  for (const [field, check] of Object.entries({ ...COMMON, ...BY_CATEGORY[raw.category] })) {
    if (!check(raw[field])) return null;
    offer[field] = typeof raw[field] === "string" ? plainText(raw[field]) : COPY[field]?.(raw[field]) ?? raw[field];
  }
  // Only rooms are priced by night.
  if ((offer.category === "stay") !== (offer.price.basis === "per_room_per_night")) return null;
  // The link must stay on the partner's own site.
  if (!URL.canParse(offer.source_url, provider.link)) return null;
  const link = new URL(offer.source_url, provider.link);
  if (link.origin !== new URL(provider.link).origin) return null;
  offer.source_url = link.href;
  offer.provider_name = provider.name;
  return offer;
}

/**
 * Give every request to a partner site a time limit. The runtime loads a partner's public
 * files without one, so a site that accepts the connection and then sends nothing would
 * hold the whole message.
 * @param {typeof fetch} fetcher Requests to any other address go to it unchanged.
 */
export function limitPartners(fetcher, limit = TIMEOUT_MS) {
  const partners = new Set(PROVIDERS.map(({ link }) => new URL(link).origin));
  return (input, init) => {
    const address = new URL(input instanceof Request ? input.url : input, globalThis.location?.href);
    if (!partners.has(address.origin) || init?.signal) return fetcher(input, init);
    return fetcher(input, { ...init, signal: AbortSignal.timeout(limit) });
  };
}

/**
 * Load a partner's catalog. Call it only after the visitor allowed that partner.
 * @returns {Promise<Map<string, object>>} Offers by ID. Offers with wrong data are left
 *   out, and so is an ID used twice, because its price is unclear.
 */
export async function loadCatalog(provider, fetcher = globalThis.fetch) {
  const response = await fetcher(new URL("offers.json", provider.link).href, {
    cache: "no-cache",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`offers.json: HTTP ${response.status}`);
  const body = await response.text();
  if (body.length > MAX_LENGTH) throw new Error("offers.json is too large.");
  const data = JSON.parse(body);
  if (data?.schema_version !== "1.0" || !Array.isArray(data.offers)) throw new Error("offers.json has an unknown format.");
  const offers = new Map();
  const seen = new Set();
  for (const raw of data.offers) {
    const offer = cleanOffer({ ...raw, valid_from: data.valid_from, valid_to: data.valid_to }, provider);
    if (!offer) continue;
    if (seen.has(offer.offer_id)) offers.delete(offer.offer_id);
    else offers.set(offer.offer_id, offer);
    seen.add(offer.offer_id);
  }
  return offers;
}
