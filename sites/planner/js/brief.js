// The trip brief: what the visitor wants. Pure functions, no page and no network.
import { addDays, dateRange, shortDate } from "./dates.js";

export const COVERED_CITIES = ["Tashkent", "Samarkand", "Bukhara"];
export const INTERESTS = ["history", "food", "architecture", "crafts", "art", "walking"];
export const LEVELS = ["budget", "mid-range", "upscale"];
export const MAX_DAYS = 21;
/** The consent card shows this many characters of a request. */
export const REQUEST_LIMIT = 140;

/** What set_trip_brief accepts. A saved draft is checked against it too. */
export const BRIEF_SCHEMA = {
  type: "object",
  properties: {
    cities: {
      type: "array", minItems: 1, maxItems: 6, description: "Cities in the order of the visit, the starting city first.",
      items: {
        type: "object",
        properties: {
          city: { type: "string", minLength: 1, maxLength: 40, description: "English name, such as Samarkand." },
          nights: { type: "integer", minimum: 0, maximum: MAX_DAYS, description: "Only if the visitor said how many nights." },
        },
        required: ["city"], additionalProperties: false,
      },
    },
    start_date: { type: "string", format: "date", description: "First day of the trip, YYYY-MM-DD." },
    days: { type: "integer", minimum: 1, maximum: MAX_DAYS, description: "Length of the trip. 5 days have 4 nights." },
    travellers: { type: "integer", minimum: 1, maximum: 20 },
    budget: { type: "number", minimum: 1, maximum: 1000000, description: "For the whole party and trip. Leave out if not given." },
    currency: { type: "string", minLength: 3, maxLength: 3, description: "The budget's currency, such as USD." },
    level: { type: "string", enum: LEVELS, description: "Comfort. Comfortable hotels are mid-range." },
    interests: { type: "array", maxItems: 6, items: { type: "string", enum: INTERESTS } },
    return_to_start: { type: "boolean", description: "False only if the visitor does not go back to the starting city." },
  },
  additionalProperties: false,
};

const REQUIRED = { cities: "the cities", start_date: "the start date", days: "the number of days", travellers: "how many people travel" };
const refuse = (field, reason) => ({ ok: false, field, reason });
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The required fields still missing, each with words for one question. */
export function missingFields(brief) {
  return Object.entries(REQUIRED)
    .filter(([field]) => brief?.[field] === undefined)
    .map(([field, words]) => ({ field, ask_for: words }));
}

/**
 * Merge new answers into the brief. Fields that are not given keep their value.
 * It refuses the whole change when the result makes no sense.
 * @returns {{ok: true, brief: object} | {ok: false, field: string, reason: string}}
 */
export function mergeBrief(current, input, today) {
  const brief = { return_to_start: true, currency: "USD", interests: [], ...current, ...input };
  if (brief.currency !== undefined && !/^[A-Z]{3}$/.test(brief.currency)) {
    return refuse("currency", "Give the budget's currency as three capital letters, such as USD.");
  }
  if (brief.start_date < today) return refuse("start_date", `${brief.start_date} is in the past. Today is ${today}.`);

  if (input.cities) {
    const cities = [];
    for (const { city, nights } of input.cities) {
      const known = COVERED_CITIES.find((name) => same(name, city));
      if (!known) return refuse("cities", `No connected site covers ${city}. They cover ${COVERED_CITIES.join(", ")}.`);
      if (cities.at(-1)?.city === known) return refuse("cities", `${known} is listed twice in a row.`);
      cities.push({ city: known, ...(nights === undefined ? {} : { nights }) });
    }
    // "Tashkent, Samarkand, Bukhara, Tashkent": the last one is the way home, not a stay.
    if (cities.length > 2 && cities.at(-1).city === cities[0].city && !cities.at(-1).nights) {
      cities.pop();
      brief.return_to_start = true;
    }
    brief.cities = cities;
  } else if (input.days !== undefined && brief.cities) {
    // A new length makes the old split of nights wrong.
    brief.cities = brief.cities.map(({ city }) => ({ city }));
  }
  if (!brief.cities) return { ok: true, brief };

  const given = brief.cities.filter(({ nights }) => nights !== undefined);
  const nights = given.reduce((sum, city) => sum + city.nights, 0);
  if (given.length === brief.cities.length && input.days === undefined) brief.days = nights + 1;
  if (brief.days === undefined) return { ok: true, brief };
  if (brief.days > MAX_DAYS) return refuse("days", `Plan at most ${MAX_DAYS} days at a time.`);

  const split = splitNights(brief.cities, brief.days);
  return split.ok ? { ok: true, brief: { ...brief, cities: split.cities } } : split;
}

/** Give every city its nights. Spare nights go to the cities after the first one, in turn. */
function splitNights(cities, days) {
  const total = days - 1;
  if (cities.some(({ nights }, index) => nights === 0 && index > 0)) {
    return refuse("cities", "Each city after the first needs at least one night.");
  }
  const open = cities.map((_, index) => index).filter((index) => cities[index].nights === undefined);
  let spare = total - cities.reduce((sum, { nights }) => sum + (nights ?? 1), 0);
  if (spare < 0) return refuse("days", `These cities need at least ${total - spare + 1} days. ${days} days have ${total} nights.`);
  if (spare > 0 && !open.length) return refuse("days", `${days} days have ${total} nights, but the cities have ${total - spare}.`);
  const result = cities.map(({ city, nights }) => ({ city, nights: nights ?? 1 }));
  const order = open.length > 1 ? [...open.filter((index) => index > 0), ...open.filter((index) => index === 0)] : open;
  for (let turn = 0; spare > 0; turn += 1, spare -= 1) result[order[turn % order.length]].nights += 1;
  return { ok: true, cities: result };
}

export const isComplete = (brief) => Boolean(brief) && missingFields(brief).length === 0;

/** Each city with its first and last date. */
export function stopsOf(brief) {
  let arrive = brief.start_date;
  return brief.cities.map(({ city, nights }) => {
    const stop = { city, nights, arrive, leave: addDays(arrive, nights) };
    arrive = stop.leave;
    return stop;
  });
}

/** The journeys between cities, and the way home when the trip returns to its start. */
export function legsOf(brief) {
  const stops = stopsOf(brief);
  const legs = stops.slice(1).map((stop, index) => ({ from: stops[index].city, to: stop.city, date: stop.arrive }));
  const [first, last] = [stops[0], stops.at(-1)];
  if (brief.return_to_start && first.city !== last.city) legs.push({ from: last.city, to: first.city, date: last.leave });
  return legs;
}

/**
 * One request for each partner that covers the whole trip and fits on the consent card.
 * It names no person. The ending gets shorter when the trip has many stops.
 */
export function partnerRequests(brief) {
  if (!isComplete(brief)) return null;
  const people = `${brief.travellers} ${brief.travellers === 1 ? "person" : "people"}`;
  const year = brief.start_date.slice(0, 4);
  const stops = stopsOf(brief);
  const visits = stops.map(({ city, arrive, leave }) => `${city} ${dateRange(arrive, leave)}`).join(", ");
  const nights = stops.filter((stop) => stop.nights).map(({ city, arrive, leave }) => `${city} ${dateRange(arrive, leave)}`).join(", ");
  const legs = legsOf(brief).map(({ from, to, date }) => `${from}-${to} ${shortDate(date)}`).join(", ");
  const level = brief.level ? `, ${brief.level}` : "";
  const interests = brief.interests.slice(0, 3).map((interest) => `, ${interest}`).join("");
  const fit = (starts, body, ends) => {
    for (const start of starts) {
      for (const end of ends) {
        const text = `${start}: ${body} ${year}. ${end}`;
        if (text.length < REQUEST_LIMIT) return text;
      }
    }
    return `${starts.at(-1)}: ${body} ${year}. IDs`.slice(0, REQUEST_LIMIT - 1);
  };
  const ends = ["Offer IDs, please.", "Offer IDs."];
  return {
    airlink: legs && fit([`Flights, ${people}`], legs, ["Offer IDs, or say if a train is better.", ...ends]),
    staylocal: nights && fit([`Hotels, ${people}${level}`], nights, ends),
    movearound: legs && fit([`Trains, station and airport transfers, ${people}`, `Trains and transfers, ${people}`], legs, ends),
    experiences: fit([`Experiences, ${people}${interests}`, `Experiences, ${people}`], visits, ends),
  };
}
