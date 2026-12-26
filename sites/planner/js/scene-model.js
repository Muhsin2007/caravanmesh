// What the picture shows for a trip: the roads, the cities and the days. Plain data, so
// the drawing knows nothing of the trip, the runtime or the model.
import { stopsOf, legsOf, isComplete } from "./brief.js";
import { addDays, dayOf } from "./dates.js";

const WORST = ["ok", "gap", "conflict"];
const worse = (a, b) => (WORST.indexOf(a) > WORST.indexOf(b) ? a : b);
const HOUR = 60;

/** One name for a road in both directions. */
export const roadKey = (from, to) => [from, to].sort().join("|");
const isLegItem = (item) => item.role === "leg" || item.role === "missing";

/** Light for the hour when the day's first journey or visit starts. */
function lightAt(moment) {
  const hour = (moment / HOUR) % 24;
  if (hour < 10) return "dawn";
  return hour < 17 ? "day" : "evening";
}

/**
 * @param {{brief: object|null, plan: object|null, pool: object[]}} trip
 * @returns {{ready: boolean, route: string[], roads: Record<string, {state: string, messages: string[]}>,
 *   cities: Record<string, {state: string, offers: Record<string, number>}>, days: object[]}}
 */
export function sceneFor({ brief, plan, pool }) {
  const scene = { ready: Boolean(plan), route: [], roads: {}, cities: {}, days: [] };
  for (const offer of pool) {
    const city = offer.city ?? offer.from;
    const { offers } = scene.cities[city] ??= { state: "ok", offers: {} };
    offers[offer.provider] = (offers[offer.provider] ?? 0) + 1;
  }
  if (!plan || !isComplete(brief)) return scene;

  const legs = legsOf(brief);
  scene.route = [...stopsOf(brief).map(({ city }) => city), ...(legs.length >= brief.cities.length ? [legs.at(-1).to] : [])];
  for (const { from, to } of legs) scene.roads[roadKey(from, to)] ??= { state: "ok", messages: [] };
  for (const item of plan.items.filter(({ role }) => role === "missing")) {
    const road = scene.roads[roadKey(item.from, item.to)];
    if (road) road.state = worse(road.state, "gap");
  }
  // A conflict colours the road of its journey, or its city when no journey is part of it.
  for (const { kind, message, offer_ids: ids } of plan.issues) {
    if (kind !== "conflict" || !ids.length) continue;
    const offers = ids.map((id) => pool.find((offer) => offer.offer_id === id)).filter(Boolean);
    const journeys = offers.filter(({ from, to }) => from && to);
    for (const { from, to } of journeys) {
      const road = scene.roads[roadKey(from, to)] ??= { state: "ok", messages: [] };
      road.state = "conflict";
      road.messages.push(message);
    }
    if (!journeys.length) for (const { city } of offers) (scene.cities[city] ??= { state: "ok", offers: {} }).state = "conflict";
  }

  scene.days = Array.from({ length: brief.days }, (_, index) => {
    const date = addDays(brief.start_date, index);
    const today = plan.items.filter((item) => dayOf(item.start) === index && item.role !== "stay");
    const move = today.find(isLegItem);
    const leg = move && { from: move.offer?.from ?? move.from, to: move.offer?.to ?? move.to };
    const stop = stopsOf(brief).findLast(({ arrive }) => arrive <= date);
    return { n: index + 1, date, city: leg?.to ?? stop.city, leg: leg ?? null, light: today.length ? lightAt(today[0].start) : "day" };
  });
  return scene;
}
