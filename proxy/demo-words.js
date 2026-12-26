// Finds trip details in an English message with fixed patterns. It is not a language model:
// what no pattern matches is left out, and demo.js then asks for it.
const CITIES = ["Tashkent", "Samarkand", "Bukhara"];
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const MONTHS = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const DAY_MS = 86_400_000;

const NUM = `(\\d{1,2}|${NUMBERS.slice(1).join("|")})`;
const MONTH = `(${MONTHS.join("|")})\\b`;
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)";
const TO = "\\s*(?:-|–|to|until|till)\\s*";
const DAY_FIRST = new RegExp(`\\b${DAY}(?:\\s*${MONTH})?(?:${TO}${DAY})?\\s*(?:of\\s+)?${MONTH}`, "gi");
const MONTH_FIRST = new RegExp(`\\b${MONTH}\\s+${DAY}(?:${TO}(?:${MONTH}\\s+)?${DAY})?`, "gi");
const ISO = /\b(20\d\d-\d\d-\d\d)(?:\s*(?:-|–|to|until|till)\s*(20\d\d-\d\d-\d\d))?/gi;

const number = (word) => (/^\d/.test(word) ? Number(word) : NUMBERS.indexOf(word.toLowerCase()));
const monthOf = (word) => MONTHS.findIndex((month) => new RegExp(`^${month}$`, "i").test(word));
export const addDays = (date, days) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** YYYY-MM-DD, or null for a day that does not exist. Without a year it is the next such day. */
function dateOf(day, month, year, today) {
  const make = (each) => {
    const date = new Date(Date.UTC(each, month, day));
    return date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
  };
  if (year) return make(year);
  const first = make(Number(today.slice(0, 4)));
  return first && first >= today ? first : make(Number(today.slice(0, 4)) + 1);
}

/** Every date or range in the text, in order: where it stands, its first and its last day. */
export function datesIn(text, today) {
  const found = [];
  const add = (at, from, to) => {
    if (!from) return;
    const last = to && to < from ? addDays(to, 365) : to;
    found.push({ at, from, to: last && last !== from ? last : null });
  };
  const blank = (match) => " ".repeat(match.length);
  let rest = text.replace(ISO, (match, from, to, at) => {
    if (!Number.isNaN(Date.parse(from))) add(at, from, to && !Number.isNaN(Date.parse(to)) ? to : null);
    return blank(match);
  });
  const year = Number(rest.match(/\b20\d\d\b/)?.[0]) || null;
  const make = (day, month) => dateOf(Number(day), monthOf(month), year, today);
  rest = rest.replace(DAY_FIRST, (match, day, ownMonth, lastDay, month, at) => {
    add(at, make(day, ownMonth ?? month), lastDay && make(lastDay, month));
    return blank(match);
  });
  rest.replace(MONTH_FIRST, (match, month, day, lastMonth, lastDay, at) => {
    add(at, make(day, month), lastDay && make(lastDay, lastMonth ?? month));
    return match;
  });
  return found.sort((a, b) => a.at - b.at);
}

const placesIn = (text) => [...text.matchAll(new RegExp(`\\b(${CITIES.join("|")})\\b`, "gi"))]
  .map((match) => ({ at: match.index, city: CITIES.find((city) => city.toLowerCase() === match[1].toLowerCase()) }));

/** Each city with its dates: the ones right after it, or else the nearest ones it can share. */
export function stopsIn(text, today) {
  const dates = datesIn(text, today);
  const places = placesIn(text);
  return places.map(({ at, city }, index) => {
    const own = dates.find((date) => date.at > at && date.at < (places[index + 1]?.at ?? Infinity));
    const date = own ?? dates.find((each) => each.at > at) ?? dates.at(-1);
    return { city, own: Boolean(own), from: date?.from ?? null, to: date?.to ?? null };
  });
}

/** Journeys written as "A to B" or "A-B", each with the date after it. */
export function legsIn(text, today) {
  const dates = datesIn(text, today);
  const pair = new RegExp(`\\b(${CITIES.join("|")})\\s*(?:-|–|to)\\s*(?=(${CITIES.join("|")})\\b)`, "gi");
  const name = (word) => CITIES.find((city) => city.toLowerCase() === word.toLowerCase());
  return [...text.matchAll(pair)].filter((match) => name(match[1]) !== name(match[2])).map((match) => ({
    from: name(match[1]), to: name(match[2]), date: (dates.find((date) => date.at > match.index) ?? dates.at(-1))?.from ?? null,
  }));
}

export function peopleIn(text) {
  const groups = [...text.matchAll(new RegExp(`\\b${NUM}\\s+(?:people|persons?|adults?|travell?ers?|guests?|passengers?|children|child|kids?|of us)\\b`, "gi"))];
  if (groups.length) return groups.reduce((sum, match) => sum + number(match[1]), 0);
  const party = text.match(new RegExp(`\\b(?:for|(?:family|group|party) of)\\s+${NUM}\\b(?!\\s*-?\\s*(?:days?|nights?|weeks?|cit|${MONTHS.join("|")})|[,.]?\\d)`, "i"));
  if (party) return number(party[1]);
  if (/\bcouple\b|\bme and my\b|\bmy (?:wife|husband|partner) and I\b/i.test(text)) return 2;
  return /\b(?:solo|alone|just me|by myself|on my own)\b/i.test(text) ? 1 : null;
}

function daysIn(text) {
  const days = text.match(new RegExp(`\\b${NUM}[\\s-]*days?\\b`, "i"));
  if (days) return number(days[1]);
  const nights = text.match(new RegExp(`\\b${NUM}[\\s-]*nights?\\b`, "i"));
  if (nights) return number(nights[1]) + 1;
  const weeks = text.match(new RegExp(`\\b(?:a|${NUM})\\s+weeks?\\b`, "i"));
  return weeks ? 7 * (weeks[1] ? number(weeks[1]) : 1) : null;
}

function budgetIn(text) {
  const SIGNS = { $: "USD", "€": "EUR", "£": "GBP" };
  const SUM = "(\\d[\\d,]*(?:\\.\\d+)?)";
  const before = text.match(new RegExp(`(\\$|€|£|\\b(?:USD|EUR|GBP)\\b)\\s*${SUM}`, "i"));
  const after = text.match(new RegExp(`${SUM}\\s*(\\$|€|£|USD|EUR|GBP|dollars?|euros?|pounds?)`, "i"));
  const bare = text.match(new RegExp(`\\bbudget\\b\\D{0,12}${SUM}`, "i"));
  const [sum, sign] = before ? [before[2], before[1]] : after ? [after[1], after[2]] : bare ? [bare[1], "USD"] : [];
  const budget = Number(sum?.replaceAll(",", ""));
  if (!budget) return {};
  const word = { d: "USD", e: "EUR", p: "GBP" }[/^(?:dollar|euro|pound)/i.test(sign) ? sign[0].toLowerCase() : ""];
  return { budget, currency: SIGNS[sign] ?? word ?? sign.toUpperCase() };
}

export function levelIn(text) {
  if (/\b(?:upscale|luxur\w*|five[- ]star|5[- ]star|business class)\b/i.test(text)) return "upscale";
  if (/\b(?:mid-?range|comfortable|comfy)\b/i.test(text)) return "mid-range";
  return /\b(?:cheap|low[- ]cost|hostels?|budget (?:hotel|stay|trip|travel|room)s?)\b/i.test(text) ? "budget" : null;
}

const INTERESTS = { history: /\bhistor\w*/i, food: /\b(?:food|eat\w*|cuisine|plov|cooking|dinner)\b/i, architecture: /\barchitect\w*/i, crafts: /\b(?:crafts?|ceramics?|silk|workshops?)\b/i, art: /\bart\b/i, walking: /\bwalk\w*/i };
export const interestsIn = (text) => Object.keys(INTERESTS).filter((name) => INTERESTS[name].test(text));

/** The fields of set_trip_brief that the message gives, and no others. */
export function briefIn(text, today) {
  const stops = stopsIn(text, today);
  const dates = datesIn(text, today);
  const level = levelIn(text);
  const travellers = peopleIn(text);
  const interests = interestsIn(text);
  let days = daysIn(text);

  let cities = [...new Set(stops.map(({ city }) => city))];
  const start = text.match(new RegExp(`\\b(?:from|starting in|start in)\\s+(${CITIES.join("|")})\\b`, "i"))?.[1].toLowerCase();
  if (start) cities.sort((a, b) => (b.toLowerCase() === start) - (a.toLowerCase() === start));
  cities = cities.map((city) => ({ city }));
  // "Tashkent 15-16 March, Samarkand 16-18 March" gives the nights of each city.
  if (stops.length > 1 && stops.length === cities.length && stops.every(({ own, to }) => own && to)) {
    cities = stops.map(({ city, from, to }) => ({ city, nights: daysBetween(from, to) }));
    days ??= daysBetween(stops[0].from, stops.at(-1).to) + 1;
  } else if (!days && dates.length === 1 && dates[0].to) {
    days = daysBetween(dates[0].from, dates[0].to) + 1;
  }
  if (!cities.length) {
    // A place that nobody covers goes to the planner's own check, which says so.
    const other = text.match(/\b(?:to|in|visit|around)\s+([A-Z][a-z]{3,})\b/)?.[1];
    if (other && monthOf(other) < 0) cities = [{ city: other }];
  }
  return {
    ...(cities.length && { cities }),
    ...(dates.length && { start_date: dates[0].from }),
    ...(days && { days }),
    ...(travellers && { travellers }),
    ...budgetIn(text),
    ...(level && { level }),
    ...(interests.length && { interests }),
    ...(/\b(?:one[- ]way|not (?:going|coming) back|no return)\b/i.test(text) && { return_to_start: false }),
  };
}
