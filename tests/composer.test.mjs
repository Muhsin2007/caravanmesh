// The itinerary checks, on small made-up offers. Every total and time is worked out by hand.
import assert from "node:assert/strict";
import test from "node:test";
import { importFrom } from "./helpers.mjs";

const { mergeBrief, missingFields, partnerRequests, stopsOf, legsOf } = await importFrom("planner", "js/brief.js");
const { budgetFor, offerTotal } = await importFrom("planner", "js/budget.js");
const { composePlans, offerWarning, openTrip, swapOffer } = await importFrom("planner", "js/composer.js");
const { checkTimeline } = await importFrom("planner", "js/schedule.js");
const { minutes, clock } = await importFrom("planner", "js/dates.js");

const TODAY = "2026-12-24";
const ALL_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const usd = (amount, basis) => ({ amount, currency: "USD", basis });
const base = (offer_id, category, price, rest) => ({ offer_id, category, title: offer_id, price, level: "mid-range", max_guests: 4, tags: ["history"], terms: "t",
  valid_from: "2027-01-01", valid_to: "2027-12-31", last_updated: TODAY, data_status: "DEMO", provider: "p", provider_name: "P", ...rest });
const stay = (id, city, amount, rest) => base(id, "stay", usd(amount, "per_room_per_night"), { city, check_in_from: "14:00", check_out_until: "12:00", ...rest });
const train = (id, from, to, amount, start, duration_min, rest) => base(id, "train", usd(amount, "per_person"),
  { from, to, from_point: "station", to_point: "station", schedule: { days: ALL_DAYS, starts: [start] }, duration_min, ...rest });
const transfer = (id, city, amount, rest) => base(id, "transfer", usd(amount, "per_group"), { city, point: "station", on_demand: { from: "05:00", to: "23:30" }, duration_min: 30, ...rest });
const tour = (id, city, amount, starts, duration_min, rest) => base(id, "experience", usd(amount, "per_person"), { city, schedule: { days: ALL_DAYS, starts }, duration_min, ...rest });

// Tashkent 15-16 March, Samarkand 16-17 March, then home.
const BRIEF = { cities: [{ city: "Tashkent" }, { city: "Samarkand" }], start_date: "2027-03-15", days: 3, travellers: 2, budget: 400 };
const brief = (extra = {}) => mergeBrief(null, { ...BRIEF, ...extra }, TODAY).brief;
const OFFERS = [
  stay("ST-T1", "Tashkent", 50), stay("ST-S1", "Samarkand", 60),
  train("TR-OUT", "Tashkent", "Samarkand", 15, "09:00", 120), train("TR-BACK", "Samarkand", "Tashkent", 15, "17:00", 120),
  transfer("TF-T", "Tashkent", 7), transfer("TF-S", "Samarkand", 5),
  tour("EX-T", "Tashkent", 20, ["10:00"], 180), tour("EX-S", "Samarkand", 10, ["10:00", "15:00"], 120),
];
const plansFor = (offers, extra, options = {}) => composePlans(openTrip(brief(extra), offers, { today: TODAY, ...options }));
const at = (plan, id) => plan.items.filter((item) => item.offer?.offer_id === id).map(({ start, end }) => `${Math.floor(start / 1440) + 1} ${clock(start)}-${clock(end)}`);
const types = (plan) => plan.issues.map(({ kind, type }) => `${kind}:${type}`);

test("the brief names what is missing, keeps earlier answers and splits the nights", () => {
  const first = mergeBrief(null, { cities: [{ city: "tashkent" }, { city: "Samarkand" }, { city: "Bukhara" }] }, TODAY);
  assert.deepEqual(missingFields(first.brief).map(({ field }) => field), ["start_date", "days", "travellers"]);
  const full = mergeBrief(first.brief, { start_date: "2027-03-15", days: 5, travellers: 2 }, TODAY).brief;
  assert.deepEqual(stopsOf(full).map(({ city, nights, arrive, leave }) => [city, nights, arrive, leave]), [
    ["Tashkent", 1, "2027-03-15", "2027-03-16"], ["Samarkand", 2, "2027-03-16", "2027-03-18"], ["Bukhara", 1, "2027-03-18", "2027-03-19"]]);
  assert.deepEqual(legsOf(full).map(({ from, to, date }) => `${from}-${to} ${date}`),
    ["Tashkent-Samarkand 2027-03-16", "Samarkand-Bukhara 2027-03-18", "Bukhara-Tashkent 2027-03-19"]);
  for (const request of Object.values(partnerRequests(full))) assert.ok(request.length < 140 && request.includes("2027"), request);
});

test("a brief that cannot work is refused with its field", () => {
  const field = (input) => mergeBrief(null, { ...BRIEF, ...input }, TODAY).field;
  assert.equal(field({ start_date: "2026-12-01" }), "start_date");
  assert.equal(field({ cities: [{ city: "Paris" }] }), "cities");
  assert.equal(field({ days: 1 }), "days");
  assert.equal(field({ cities: [{ city: "Tashkent", nights: 1 }, { city: "Samarkand", nights: 4 }], days: 3 }), "days");
});

test("prices for a person, a night and a group count differently", () => {
  const party = { travellers: 3, nights: 2 };
  assert.equal(offerTotal({ price: usd(12.1, "per_person") }, party).amount, 36.3);
  assert.equal(offerTotal({ price: usd(50, "per_room_per_night") }, party).amount, 100);
  assert.equal(offerTotal({ price: usd(70, "per_group") }, party).amount, 70);
});

test("another currency joins the total only with a rate and its date", () => {
  const items = [{ category: "stay", total: { amount: 100, currency: "USD" } }, { category: "train", total: { amount: 50, currency: "EUR" } }];
  const limits = { budget: 120, currency: "USD" };
  const apart = budgetFor(items, limits);
  assert.deepEqual([apart.total, apart.remaining, apart.not_added], [100, 20, [{ currency: "EUR", amount: 50 }]]);
  assert.equal(budgetFor(items, limits, { EUR: { rate: 1.1 } }).total, 100);
  const added = budgetFor(items, limits, { EUR: { rate: 1.1, date: "2026-12-23" } });
  assert.deepEqual([added.total, added.over, added.not_added], [155, 35, []]);
});

test("a complete plan has the right times, buffers and total", () => {
  const [plan] = plansFor(OFFERS);
  assert.equal(plan.status, "ok");
  // Stays 50 + 60, trains 2 x 15 x 2, transfers 4 rides 7 + 5 + 5 + 7, tours 2 x 20 + 2 x 10.
  assert.deepEqual(plan.budget.by_category, { experience: 60, stay: 110, transfer: 24, train: 60 });
  assert.deepEqual([plan.budget.total, plan.budget.remaining, plan.budget.over], [254, 146, 0]);
  // The pick-up ends 45 minutes before the 09:00 train; arrival 11:00, then 15 minutes to the car.
  assert.deepEqual(at(plan, "TF-T"), ["2 07:45-08:15", "3 19:15-19:45"]);
  assert.deepEqual(at(plan, "TF-S"), ["2 11:15-11:45", "3 15:45-16:15"]);
  assert.deepEqual(at(plan, "EX-S"), ["2 15:00-17:00"]);
  // Reaching Samarkand at 11:45 is before check-in, and leaving at 15:45 is after check-out.
  assert.deepEqual(types(plan), ["note:luggage", "note:luggage"]);
});

test("overlaps, short gaps and a night in the wrong city are found in any timeline", () => {
  const item = (role, id, from, to, rest) => ({ role, offer: { offer_id: id, title: id, from_point: "station" }, start: minutes(from), end: minutes(to), ...rest });
  const check = (...items) => checkTimeline(items, "Tashkent").map(({ type }) => type);
  const here = { city: "Tashkent" };
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), item("activity", "B", "11:00", "13:00", here)), ["overlap"]);
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), item("activity", "B", "12:29", "13:00", here)), ["buffer"]);
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), item("activity", "B", "12:30", "13:00", here)), []);
  const leave = { from: "Tashkent", to: "Samarkand" };
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), item("leg", "L", "12:44", "14:00", leave)), ["buffer"]);
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), item("leg", "L", "12:45", "14:00", leave)), []);
  const flight = item("leg", "F", "13:59", "15:00", leave);
  flight.offer.from_point = "airport";
  assert.deepEqual(check(item("activity", "A", "10:00", "12:00", here), flight), ["buffer"]);
  assert.deepEqual(check(item("stay", "S", "14:00", "23:00", { city: "Bukhara" })), ["place"]);
  assert.deepEqual(check(item("leg", "L", "09:00", "11:00", { from: "Bukhara", to: "Tashkent" })), ["place"]);
});

test("missing hotels, journeys and tours are shown as gaps, not filled", () => {
  const without = (...ids) => plansFor(OFFERS.filter(({ offer_id: id }) => !ids.includes(id)))[0];
  const noHotel = without("ST-S1");
  assert.equal(noHotel.status, "partial");
  assert.ok(types(noHotel).includes("gap:stay"));
  const noTrain = without("TR-OUT");
  assert.equal(noTrain.status, "partial");
  assert.match(noTrain.issues.find(({ type }) => type === "journey").message, /Tashkent to Samarkand/);
  assert.ok(types(without("EX-S")).includes("gap:activity"));
  assert.equal(without("TF-T", "TF-S").status, "ok");
});

test("offers for the wrong city, route, dates or party are rejected with a reason", () => {
  const { rejected, pool } = openTrip(brief(), [
    stay("XX-CITY", "Bukhara", 10), train("XX-ROUTE", "Samarkand", "Bukhara", 1, "09:00", 60), stay("XX-SMALL", "Tashkent", 10, { max_guests: 1 }),
    stay("XX-OLD", "Tashkent", 10, { valid_to: "2027-03-01" }), train("XX-DAY", "Tashkent", "Samarkand", 1, "09:00", 60, { schedule: { days: ["sun"], starts: ["09:00"] } }),
    tour("XX-TOUR", "Tashkent", 1, ["10:00"], 60, { schedule: { days: ["sun"], starts: ["10:00"] } }),
  ], { today: TODAY });
  assert.equal(pool.length, 0);
  assert.deepEqual(rejected.map(({ offer_id: id }) => id), ["XX-CITY", "XX-ROUTE", "XX-SMALL", "XX-OLD", "XX-DAY", "XX-TOUR"]);
  for (const { offer_id: id, reason } of rejected) assert.ok(reason.startsWith(id), reason);
});

test("unverified and stale offers lose to any other and carry a warning", () => {
  for (const problem of [{ data_status: "UNVERIFIED" }, { data_status: "BOOKING_CONFIRMED" }, { last_updated: "2026-01-01" }]) {
    const doubtful = stay("ST-CHEAP", "Tashkent", 1, problem);
    assert.ok(offerWarning(doubtful, TODAY));
    for (const plan of plansFor([...OFFERS, doubtful])) assert.deepEqual(at(plan, "ST-CHEAP"), []);
    const [alone] = plansFor([...OFFERS.filter(({ offer_id: id }) => id !== "ST-T1"), doubtful]);
    assert.ok(types(alone).includes("note:data"));
  }
});

test("plans are offered only when they differ and their names are true", () => {
  assert.deepEqual(plansFor(OFFERS).map(({ name }) => name), ["Balanced"]);
  const plans = plansFor([...OFFERS, stay("ST-T0", "Tashkent", 20, { level: "budget" }), stay("ST-T9", "Tashkent", 90, { level: "upscale" })]);
  assert.deepEqual(plans.map(({ name, budget }) => [name, budget.total]), [["Balanced", 254], ["Cheaper", 224], ["More comfortable", 294]]);
  const why = (plan, id) => plan.items.find((item) => item.offer.offer_id === id).why;
  assert.match(why(plans[1], "ST-T0"), /Cheapest of 3 offers/);
  assert.match(why(plans[2], "ST-T9"), /Upscale/);
});

test("over budget, the best saving is one received swap, and swapping gives that total", () => {
  const offers = [...OFFERS, stay("ST-T0", "Tashkent", 20, { level: "budget" }), stay("ST-S0", "Samarkand", 55, { level: "budget" })];
  const trip = openTrip(brief({ budget: 250 }), offers, { today: TODAY });
  const plan = composePlans(trip).find(({ name }) => name === "Balanced");
  assert.deepEqual([plan.status, plan.budget.total, plan.budget.over], ["conflict", 254, 4]);
  // The Tashkent hotel saves 50 - 20 = 30, the Samarkand one only 60 - 55 = 5.
  assert.deepEqual(plan.suggestion, { remove_id: "ST-T1", add_id: "ST-T0", saves: 30, new_total: 224, within_budget: true });
  const swapped = swapOffer(plan, "ST-T1", "ST-T0", trip).plan;
  assert.deepEqual([swapped.status, swapped.budget.total, swapped.budget.remaining], ["ok", 224, 26]);
  // A plan within the budget comes first.
  assert.equal(composePlans(trip)[0].name, "Cheaper");

  const tight = plansFor(OFFERS, { budget: 100 })[0];
  assert.match(tight.issues.find(({ type }) => type === "budget").message, /USD 154 over your budget of USD 100/);
  assert.equal(tight.suggestion, null, "nothing cheaper was received");
});

test("a swap stays within one city or journey, and a new conflict is reported", () => {
  const offers = [...OFFERS, train("TR-EVE", "Tashkent", "Samarkand", 40, "18:00", 120), train("TR-DAWN", "Samarkand", "Tashkent", 40, "08:00", 120)];
  const trip = openTrip(brief(), offers, { today: TODAY });
  const plan = composePlans(trip)[0];
  assert.deepEqual(at(plan, "TR-OUT"), ["2 09:00-11:00"]);
  assert.equal(swapOffer(plan, "ST-T1", "ST-S1", trip).field, "add_id");
  assert.equal(swapOffer(plan, "ST-T1", "NO-SUCH", trip).field, "add_id");
  assert.equal(swapOffer(plan, "NO-SUCH", "ST-S1", trip).field, "remove_id");
  // Arriving at 20:45 moves the Samarkand tour to the next morning.
  const late = swapOffer(plan, "TR-OUT", "TR-EVE", trip).plan;
  assert.deepEqual([late.status, at(late, "EX-S"), at(late, "TR-OUT")], ["ok", ["3 10:00-12:00"], []]);
  // Leaving at 08:00 then leaves no time for it. The plan says so and does not drop it silently.
  const short = swapOffer(late, "TR-BACK", "TR-DAWN", trip).plan;
  assert.equal(short.status, "conflict");
  assert.match(short.issues.find(({ type }) => type === "no_time").message, /EX-S/);
  // Going back to the first train brings the tour back.
  assert.deepEqual(at(swapOffer(short, "TR-DAWN", "TR-BACK", trip).plan, "EX-S"), ["3 10:00-12:00"]);
});
