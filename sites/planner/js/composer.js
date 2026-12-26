// Turns received offers into checked plans. Pure functions: no page, no network, no model.
// Text inside an offer is only ever copied, never read for meaning, so an instruction
// hidden in a title or in terms cannot change a plan.
import { budgetFor, offerTotal, showMoney } from "./budget.js";
import { legsOf, stopsOf } from "./brief.js";
import { addDays, daysBetween, duration } from "./dates.js";
import { buildTimeline, isLeg, startsOn } from "./schedule.js";

/** An offer whose provider has not updated it for this long gets a warning. */
export const STALE_AFTER_DAYS = 180;
const LEVEL = { budget: 0, "mid-range": 1, upscale: 2 };
/** An offer with a warning ranks below any offer without one. */
const WARNING_PENALTY = 2;

/**
 * How each plan ranks offers. Every part of a score is between 0 and 1. `level` is the
 * comfort the plan aims for; the balanced plan aims for the one the visitor asked for.
 * One level of comfort is worth half the comfort weight. In the balanced plan that is more
 * than the whole price weight, so a lower price alone never overrides the level asked for.
 */
export const PROFILES = {
  balanced: { name: "Balanced", level: null, perDay: 2, weights: { price: 0.25, comfort: 0.6, duration: 0.15, interests: 0.3 } },
  cheaper: { name: "Cheaper", level: "budget", perDay: 1, weights: { price: 1, comfort: 0, duration: 0.05, interests: 0.2 } },
  comfortable: { name: "More comfortable", level: "upscale", perDay: 2, weights: { price: 0.05, comfort: 0.7, duration: 0.2, interests: 0.3 } },
};

const sameSlot = (a, b) => (isLeg(a) && isLeg(b) && a.from === b.from && a.to === b.to)
  || (a.category === b.category && !isLeg(a) && a.city === b.city && a.point === b.point);

/** The trip's days and journeys, with the offers that suit them. */
export function openTrip(brief, offers, { today, rates = {} }) {
  const trip = { brief, stops: stopsOf(brief), legs: legsOf(brief), rates, today, pool: [], rejected: [] };
  for (const offer of offers) {
    const reason = whyNot(offer, trip);
    if (reason) trip.rejected.push({ offer_id: offer.offer_id, reason });
    else trip.pool.push(offer);
  }
  return trip;
}

/** Why an offer cannot be part of this trip, or null. */
function whyNot(offer, { brief, stops, legs }) {
  const { offer_id: id } = offer;
  if (offer.max_guests < brief.travellers) return `${id} takes at most ${offer.max_guests} people, and you are ${brief.travellers}.`;
  const outside = (from, to) => from < offer.valid_from || to > offer.valid_to;
  const invalid = `${id} is valid from ${offer.valid_from} to ${offer.valid_to}, not on your dates.`;

  if (isLeg(offer)) {
    const leg = legs.find(({ from, to }) => from === offer.from && to === offer.to);
    if (!leg) return `${id} goes from ${offer.from} to ${offer.to}, which is not a journey of this trip.`;
    if (outside(leg.date, leg.date)) return invalid;
    return legs.some((each) => each.from === offer.from && each.to === offer.to && startsOn(offer, each.date).length)
      ? null : `${id} does not run on ${leg.date}.`;
  }
  const visits = stops.filter(({ city }) => city === offer.city);
  if (!visits.length) return `${id} is in ${offer.city}, which is not in this trip.`;
  if (visits.every(({ arrive, leave }) => outside(arrive, leave))) return invalid;
  if (offer.category === "stay") {
    return visits.some(({ nights }) => nights) ? null : `${id} is a hotel in ${offer.city}, and this trip has no night there.`;
  }
  if (offer.category === "experience") {
    const runs = visits.some(({ arrive, nights }) => Array.from({ length: nights + 1 }, (_, day) => addDays(arrive, day))
      .some((date) => startsOn(offer, date).length));
    return runs ? null : `${id} does not run on the days you are in ${offer.city}.`;
  }
  return null;
}

/** What a visitor should know before trusting an offer's data, or null. */
export function offerWarning(offer, today) {
  // A public catalog cannot confirm a booking, so that status counts as unverified too.
  if (["UNVERIFIED", "BOOKING_CONFIRMED"].includes(offer.data_status)) return `"${offer.title}" hasn't been verified. Check it with the site.`;
  const age = daysBetween(offer.last_updated, today);
  return age > STALE_AFTER_DAYS ? `"${offer.title}" was last updated ${age} days ago. Check it with the site.` : null;
}

const nightsIn = (city, trip) => trip.stops.reduce((sum, stop) => sum + (stop.city === city ? stop.nights : 0), 0);
const priceOf = (offer, trip) => offerTotal(offer, { travellers: trip.brief.travellers, nights: offer.category === "stay" ? nightsIn(offer.city, trip) : 1 });

/** Score offers that compete for one place in the plan, the best first. */
function rank(group, profile, trip) {
  const wanted = LEVEL[profile.level ?? trip.brief.level ?? "mid-range"];
  // The scale of prices in another currency is unknown, so such an offer gets no price points.
  const prices = group.map((offer) => priceOf(offer, trip)).map(({ amount, currency }) => currency === trip.brief.currency ? amount : null);
  const known = prices.filter((price) => price !== null);
  const lowIsBest = (value, values) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    return high === low ? 1 : (high - value) / (high - low);
  };
  const times = group.map((offer) => isLeg(offer) ? offer.duration_min : 0);
  const { interests } = trip.brief;
  return group.map((offer, index) => {
    const parts = {
      price: prices[index] === null ? 0 : lowIsBest(prices[index], known),
      comfort: 1 - Math.abs(LEVEL[offer.level] - wanted) / 2,
      duration: lowIsBest(times[index], times),
      interests: interests.length ? offer.tags.filter((tag) => interests.includes(tag)).length / interests.length : 0,
    };
    const score = Object.entries(profile.weights).reduce((sum, [part, weight]) => sum + weight * parts[part], 0)
      - (offerWarning(offer, trip.today) ? WARNING_PENALTY : 0);
    return { offer, parts, score };
  }).sort((a, b) => b.score - a.score || (a.offer.offer_id < b.offer.offer_id ? -1 : 1));
}

/** Say why an offer is in the plan, from the same scores that chose it. */
function whyThis(offer, profile, trip) {
  const group = rank(trip.pool.filter((other) => sameSlot(other, offer)), profile, trip);
  if (group.length === 1) return "It's the only offer that fits here.";
  const { parts } = group.find((entry) => entry.offer === offer);
  const alone = (part) => group.filter((entry) => entry.parts[part] === 1).length < group.length;
  const matches = offer.tags.filter((tag) => trip.brief.interests.includes(tag));
  const reasons = [
    parts.price === 1 && alone("price") && `cheapest of ${group.length} offers`,
    parts.duration === 1 && alone("duration") && `shortest journey, ${duration(offer.duration_min)}`,
    matches.length && `fits your interest in ${matches.join(" and ")}`,
    parts.comfort === 1 && (trip.brief.level === offer.level ? `${offer.level}, as you asked` : `${offer.level} level`),
  ].filter(Boolean);
  const text = reasons.length ? reasons.join("; ") : `one of ${group.length} offers that fit`;
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** Take the best offer for each interest in turn, so that food is not lost behind history. */
function byInterest(ranked, interests) {
  const left = ranked.map(({ offer }) => offer);
  const order = [];
  for (let turn = 0; left.length; turn += 1) {
    const at = interests.length ? left.findIndex((offer) => offer.tags.includes(interests[turn % interests.length])) : 0;
    if (at >= 0) order.push(...left.splice(at, 1));
    else if (!left.some((offer) => offer.tags.some((tag) => interests.includes(tag)))) order.push(...left.splice(0));
  }
  return order;
}

function pick(profile, trip) {
  const best = (fits) => rank(trip.pool.filter(fits), profile, trip)[0]?.offer;
  const picks = { stays: new Map(), legs: new Map(), transfers: new Map(), activities: [] };
  const put = (map, key, offer) => { if (offer) map.set(key, offer); };
  trip.legs.forEach((leg, index) => put(picks.legs, index,
    best((offer) => isLeg(offer) && offer.from === leg.from && offer.to === leg.to && startsOn(offer, leg.date).length)));
  for (const city of new Set(trip.stops.map((stop) => stop.city))) {
    put(picks.stays, city, best((offer) => offer.category === "stay" && offer.city === city));
    for (const point of ["station", "airport"]) {
      put(picks.transfers, `${city}:${point}`, best((offer) => offer.category === "transfer" && offer.city === city && offer.point === point));
    }
    const activities = trip.pool.filter((offer) => offer.category === "experience" && offer.city === city);
    picks.activities.push(...byInterest(rank(activities, profile, trip), trip.brief.interests));
  }
  return picks;
}

/** Place the picks, price them and check them. */
function finish(id, picks, trip, keepAll) {
  const profile = PROFILES[id];
  const { items, issues, activities } = buildTimeline(trip, picks, { perDay: profile.perDay, keepAll });
  const priced = items.map((item) => item.offer ? {
    ...item,
    total: offerTotal(item.offer, { travellers: trip.brief.travellers, nights: item.nights ?? 1 }),
    why: whyThis(item.offer, profile, trip),
  } : item);
  const budget = budgetFor(priced.filter((item) => item.offer).map(({ offer, total }) => ({ category: offer.category, total })), trip.brief, trip.rates);
  if (budget.over) {
    issues.push({ kind: "conflict", type: "budget", offer_ids: [],
      message: `The total is ${showMoney({ amount: budget.over, currency: budget.currency })} over your budget of ${showMoney({ amount: budget.limit, currency: budget.currency })}.` });
  }
  for (const sum of budget.not_added) {
    issues.push({ kind: "gap", type: "currency", offer_ids: [], message: `${showMoney(sum)} isn't in the total because we have no exchange rate for ${sum.currency}.` });
  }
  for (const offer of new Set(priced.map((item) => item.offer).filter(Boolean))) {
    const message = offerWarning(offer, trip.today);
    if (message) issues.push({ kind: "note", type: "data", offer_ids: [offer.offer_id], message });
  }
  const has = (kind) => issues.some((each) => each.kind === kind);
  // Keep an activity that lost its place, so that another swap can bring it back.
  return { id, name: profile.name, status: has("conflict") ? "conflict" : has("gap") ? "partial" : "ok",
    items: priced, budget, issues, picks: { ...picks, activities: keepAll ? picks.activities : activities } };
}

const offersIn = (plan) => [...new Set(plan.items.map((item) => item.offer).filter(Boolean))];
const comfortOf = (plan) => {
  const offers = offersIn(plan);
  return offers.reduce((sum, offer) => sum + LEVEL[offer.level], 0) / (offers.length || 1);
};

/**
 * Up to three plans that really differ, the recommended one first. A plan is left out
 * when its name would not be true: "Cheaper" must cost less than "Balanced".
 */
export function composePlans(trip) {
  const balanced = finish("balanced", pick(PROFILES.balanced, trip), trip, false);
  const plans = [balanced];
  const cheaper = finish("cheaper", pick(PROFILES.cheaper, trip), trip, false);
  if (cheaper.budget.total < balanced.budget.total) plans.push(cheaper);
  const comfortable = finish("comfortable", pick(PROFILES.comfortable, trip), trip, false);
  if (comfortOf(comfortable) > comfortOf(balanced)) plans.push(comfortable);
  const fits = plans.filter((plan) => plan.status !== "conflict");
  const over = plans.filter((plan) => plan.status === "conflict");
  if (!fits.length) over.sort((a, b) => a.budget.total - b.budget.total);
  return [...fits, ...over].map((plan) => withSuggestion(plan, trip));
}

/** Received offers that could take an offer's place. */
export function alternatives(plan, offer, trip) {
  const used = new Set(offersIn(plan));
  return trip.pool.filter((other) => !used.has(other) && !plan.picks.activities.includes(other) && sameSlot(other, offer));
}

function replaced(plan, out, into, trip) {
  const change = (map) => new Map([...map].map(([key, offer]) => [key, offer === out ? into : offer]));
  const { stays, legs, transfers, activities } = plan.picks;
  const picks = { stays: change(stays), legs: change(legs), transfers: change(transfers), activities: activities.map((offer) => offer === out ? into : offer) };
  return finish(plan.id, picks, trip, true);
}

/**
 * Replace one offer with another received one and check the whole plan again. The result
 * may have a conflict: the plan then says so.
 */
export function swapOffer(plan, removeId, addId, trip) {
  const refuse = (field, reason) => ({ ok: false, field, reason });
  const out = offersIn(plan).concat(plan.picks.activities).find((offer) => offer.offer_id === removeId);
  if (!out) return refuse("remove_id", `${removeId} is not in the current plan.`);
  const into = trip.pool.find((offer) => offer.offer_id === addId);
  if (!into) {
    return refuse("add_id", trip.rejected.find((each) => each.offer_id === addId)?.reason ?? `${addId} is not among the received offers.`);
  }
  if (into === out || offersIn(plan).includes(into)) return refuse("add_id", `${addId} is already in the plan.`);
  if (!sameSlot(out, into)) return refuse("add_id", `${addId} cannot replace ${removeId}: it is not for the same city or journey.`);
  if (isLeg(into) && trip.legs.some((leg, index) => plan.picks.legs.get(index) === out && !startsOn(into, leg.date).length)) {
    return refuse("add_id", `${addId} does not run on that day.`);
  }
  return { ok: true, plan: withSuggestion(replaced(plan, out, into, trip), trip) };
}

/** Over budget: find the one swap that saves most and breaks nothing. */
function withSuggestion(plan, trip) {
  if (!plan.budget.over) return { ...plan, suggestion: null };
  const broken = (candidate) => candidate.issues.filter(({ kind, type }) => kind !== "note" && type !== "budget").length;
  let best = null;
  for (const out of offersIn(plan)) {
    for (const into of alternatives(plan, out, trip)) {
      if (isLeg(into) && trip.legs.some((leg, index) => plan.picks.legs.get(index) === out && !startsOn(into, leg.date).length)) continue;
      const next = replaced(plan, out, into, trip);
      const saves = Math.round((plan.budget.total - next.budget.total) * 100) / 100;
      if (saves > (best?.saves ?? 0) && broken(next) <= broken(plan)) {
        best = { remove_id: out.offer_id, add_id: into.offer_id, saves, new_total: next.budget.total, within_budget: !next.budget.over };
      }
    }
  }
  return { ...plan, suggestion: best };
}
