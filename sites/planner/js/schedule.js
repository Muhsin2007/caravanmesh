// Puts chosen offers on the trip's days and checks the result. Pure functions.
// Offers have no dates of their own: a weekly schedule or opening hours, and the trip
// brief says which day each city and journey falls on.
import { DAY_MIN, clock, dayOf, daysBetween, duration, longDate, minutes, weekday } from "./dates.js";

/** Minutes to keep free before each kind of start. */
export const BUFFERS = { station: 45, airport: 120, city: 30 };
/** Minutes between arriving and the pick-up by a transfer. */
export const ARRIVAL_WAIT = { station: 15, airport: 30 };
/** When a journey is missing, keep these hours of its day free for one. */
export const MISSING_LEG = { from: "09:00", to: "17:00" };
/** A car leaves at this time when its hours allow it. */
export const CAR_START = "10:00";

export const LEG_CATEGORIES = ["flight", "train", "car"];
export const isLeg = (offer) => LEG_CATEGORIES.includes(offer.category);
const issue = (kind, type, message, offer_ids = []) => ({ kind, type, message, offer_ids });

/** The start times of an offer on a date, as minutes since midnight. */
export function startsOn(offer, date) {
  if (offer.schedule) return offer.schedule.days.includes(weekday(date)) ? offer.schedule.starts.map(minutes) : [];
  const { from, to } = offer.on_demand;
  return [Math.min(Math.max(minutes(CAR_START), minutes(from)), minutes(to))];
}

/** Free minutes needed between two things the traveller does. */
function gapBefore(next) {
  if (next.role === "leg") return BUFFERS[next.offer.from_point];
  // A transfer collects the traveller where they are.
  return next.role === "transfer" ? 0 : BUFFERS.city;
}

const label = (item) => item.role === "missing" ? `the journey from ${item.from} to ${item.to}` : `"${item.offer.title}"`;
const ids = (...items) => items.filter((item) => item.offer).map((item) => item.offer.offer_id);

/** Overlaps and gaps that are too short, between neighbours in time. */
function timeConflicts(items) {
  const timed = items.filter((item) => item.role !== "stay").sort((a, b) => a.start - b.start || a.end - b.end);
  const found = [];
  let last = null;
  for (const item of timed) {
    if (last) {
      const free = item.start - last.end;
      const needed = gapBefore(item);
      if (free < 0) {
        found.push(issue("conflict", "overlap", `${label(item)} starts at ${clock(item.start)}, before ${label(last)} ends at ${clock(last.end)}.`, ids(last, item)));
      } else if (free < needed) {
        found.push(issue("conflict", "buffer", `Only ${duration(free)} between ${label(last)} and ${label(item)}. Leave at least ${duration(needed)}.`, ids(last, item)));
      }
    }
    if (!last || item.end > last.end) last = item;
  }
  return found;
}

/** Each night and activity must be in the city where the traveller is by then. */
function placeConflicts(items, startCity) {
  const moves = items.filter(({ role }) => role === "leg" || role === "missing").sort((a, b) => a.start - b.start);
  const whereAt = (moment) => moves.filter((move) => move.end <= moment).at(-1)?.to ?? startCity;
  const found = [];
  moves.forEach((move, index) => {
    const here = index ? moves[index - 1].to : startCity;
    if (move.from !== here) found.push(issue("conflict", "place", `${label(move)} leaves from ${move.from}, but you are in ${here}.`, ids(move)));
  });
  for (const item of items) {
    const at = item.role === "stay" ? (dayOf(item.start) + 1) * DAY_MIN : item.start;
    if (["stay", "activity"].includes(item.role) && whereAt(at) !== item.city) {
      found.push(issue("conflict", "place", `${label(item)} is in ${item.city}, but you are in ${whereAt(at)} then.`, ids(item)));
    }
  }
  return found;
}

/** Check a finished timeline from scratch, whoever built it. */
export const checkTimeline = (items, startCity) => [...timeConflicts(items), ...placeConflicts(items, startCity)];

/**
 * Put the picked offers on the days.
 * @param {{stops: object[], legs: object[]}} trip From brief.js.
 * @param {{stays: Map, legs: Map, transfers: Map, activities: object[]}} picks Offers by
 *   city, by journey number and by "city:point".
 * @param {{perDay: number, keepAll: boolean}} options `perDay` limits activities on one
 *   day. With `keepAll`, an activity that does not fit is a conflict, not a spare.
 */
export function buildTimeline({ stops, legs }, picks, { perDay = 2, keepAll = false } = {}) {
  const issues = [];
  const items = [];
  const dayStart = (date) => daysBetween(stops[0].arrive, date) * DAY_MIN;

  legs.forEach((leg, index) => items.push(...placeLeg(leg, picks, index, dayStart(leg.date), issues)));
  for (const stop of stops) if (stop.nights) placeStay(stop, picks, items, dayStart, issues);

  const placed = [];
  for (const offer of picks.activities) {
    const slot = bestSlot(offer, stops, items, dayStart, keepAll ? Infinity : perDay);
    if (slot) {
      items.push(slot);
      placed.push(offer);
    } else if (keepAll) {
      issues.push(issue("conflict", "no_time", `"${offer.title}" no longer fits into the plan.`, [offer.offer_id]));
    }
  }
  for (const city of new Set(stops.filter((stop) => stop.nights || stops.length === 1).map((stop) => stop.city))) {
    if (!items.some((item) => item.role === "activity" && item.city === city)) {
      issues.push(issue("gap", "activity", `Nothing planned in ${city} yet, no tour or meal.`));
    }
  }
  items.sort((a, b) => a.start - b.start || a.end - b.end);
  issues.push(...checkTimeline(items, stops[0].city));
  return { items, issues, activities: placed };
}

function placeLeg(leg, picks, index, day, issues) {
  const offer = picks.legs.get(index);
  if (!offer) {
    issues.push(issue("gap", "journey", `No transport from ${leg.from} to ${leg.to} on ${longDate(leg.date)}. The plan keeps ${MISSING_LEG.from} to ${MISSING_LEG.to} free for it.`));
    return [{ role: "missing", from: leg.from, to: leg.to, start: day + minutes(MISSING_LEG.from), end: day + minutes(MISSING_LEG.to) }];
  }
  const start = day + startsOn(offer, leg.date)[0];
  const ride = { role: "leg", leg: index, offer, from: leg.from, to: leg.to, start, end: start + offer.duration_min };
  const transfers = [];
  const add = (city, point, direction) => {
    if (point === "city") return;
    const transfer = picks.transfers.get(`${city}:${point}`);
    if (!transfer) {
      issues.push(issue("note", "transfer", `No ${point} transfer in ${city} for ${label(ride)}. Leave time and money for a taxi.`));
      return;
    }
    const from = direction === "out" ? ride.start - BUFFERS[point] - transfer.duration_min : ride.end + ARRIVAL_WAIT[point];
    const inDay = from - day;
    if (inDay < minutes(transfer.on_demand.from) || inDay > minutes(transfer.on_demand.to)) {
      issues.push(issue("note", "transfer", `The ${city} ${point} transfer doesn't run at ${clock(from)}. You'll need another way to get to or from ${label(ride)}.`, [transfer.offer_id]));
      return;
    }
    transfers.push({ role: "transfer", leg: index, offer: transfer, city, point, direction, start: from, end: from + transfer.duration_min });
  };
  add(leg.from, offer.from_point, "out");
  add(leg.to, offer.to_point, "in");
  return [ride, ...transfers];
}

/** When the traveller leaves a city's streets for a journey, and when they are back on them. */
const movesOf = (items) => items.filter(({ role }) => ["leg", "missing", "transfer"].includes(role));
const departure = (items, city, day) => Math.min(...movesOf(items)
  .filter((item) => dayOf(item.start) === day && (item.from === city || (item.city === city && item.direction === "out"))).map(({ start }) => start));
const arrival = (items, city, day) => Math.max(...movesOf(items)
  .filter((item) => dayOf(item.start) === day && (item.to === city || (item.city === city && item.direction === "in"))).map(({ end }) => end));

function placeStay(stop, picks, items, dayStart, issues) {
  const offer = picks.stays.get(stop.city);
  if (!offer) {
    issues.push(issue("gap", "stay", `No hotel in ${stop.city} for ${stop.nights} ${stop.nights === 1 ? "night" : "nights"} from ${longDate(stop.arrive)}.`));
    return;
  }
  const [first, last] = [dayStart(stop.arrive), dayStart(stop.leave)];
  const opens = first + minutes(offer.check_in_from);
  const closes = last + minutes(offer.check_out_until);
  const arrives = arrival(items, stop.city, dayOf(first));
  const leaves = departure(items, stop.city, dayOf(last));
  if (arrives < opens && arrives > first) {
    issues.push(issue("note", "luggage", `You reach ${stop.city} at ${clock(arrives)}, but check-in at "${offer.title}" starts at ${offer.check_in_from}. Ask if you can leave your bags there.`, [offer.offer_id]));
  }
  if (leaves > closes && leaves < last + DAY_MIN) {
    issues.push(issue("note", "luggage", `You have to check out of "${offer.title}" by ${offer.check_out_until}, but you leave ${stop.city} at ${clock(leaves)}. Ask the hotel to keep your bags.`, [offer.offer_id]));
  }
  items.push({ role: "stay", offer, city: stop.city, nights: stop.nights, start: Math.max(opens, arrives), end: Math.min(closes, leaves) });
}

/** The free start time for an activity on its city's least busy day, the earliest first. */
function bestSlot(offer, stops, items, dayStart, perDay) {
  const options = [];
  for (const stop of stops.filter((candidate) => candidate.city === offer.city && (candidate.nights || stops.length === 1))) {
    const [first, last] = [dayOf(dayStart(stop.arrive)), dayOf(dayStart(stop.leave))];
    const from = Math.max(arrival(items, stop.city, first), first * DAY_MIN);
    const to = Math.min(departure(items, stop.city, last), (last + 1) * DAY_MIN);
    for (let day = first; day <= last; day += 1) {
      const busy = items.filter((item) => item.role === "activity" && dayOf(item.start) === day).length;
      const date = new Date(Date.parse(stop.arrive) + (day - first) * DAY_MIN * 60000).toISOString().slice(0, 10);
      for (const time of busy < perDay ? startsOn(offer, date) : []) {
        const start = day * DAY_MIN + time;
        const slot = { role: "activity", offer, city: stop.city, start, end: start + offer.duration_min };
        const clear = start >= from && slot.end <= to && !timeConflicts([...items, slot]).length;
        if (clear) options.push({ slot, busy });
      }
    }
  }
  options.sort((a, b) => a.busy - b.busy || a.slot.start - b.slot.start);
  return options[0]?.slot;
}
