// The search rules of AirLink, MoveAround and Local Experiences.
import assert from "node:assert/strict";
import test from "node:test";
import { importFrom, readJson } from "./helpers.mjs";

const open = async (site, file, name) => {
  const { [name]: Catalog } = await importFrom(site, `js/${file}`);
  return new Catalog(await readJson(site, "offers.json"), `https://${site}.example/offers.json`, "2026-12-24");
};
const flights = await open("airlink", "flight-catalog.js", "FlightCatalog");
const transport = await open("movearound", "transport-catalog.js", "TransportCatalog");
const experiences = await open("experiences", "experience-catalog.js", "ExperienceCatalog");
const stays = await open("staylocal", "stay-catalog.js", "StayCatalog");
const ids = ({ offers }) => offers.map((offer) => offer.offer_id);

test("AirLink offers the return flight and calls the train better for Tashkent to Samarkand", () => {
  const result = flights.search({ passengers: 2, level: "mid-range", legs: [
    { from: "Tashkent", to: "Samarkand", date: "2027-03-16" }, { from: "bukhara", to: "Tashkent", date: "2027-03-19" }] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.legs[0].offers, []);
  assert.match(result.legs[0].reason, /train is the better choice/);
  assert.deepEqual(ids(result.legs[1]), ["AL-BUK-TAS-AM-ECO", "AL-BUK-TAS-PM-ECO", "AL-BUK-TAS-MID-LGT"]);
  const [first] = result.legs[1].offers;
  assert.deepEqual([first.departure, first.arrival, first.total.amount], ["09:30", "10:45", 104]);
  assert.equal(first.link, "https://airlink.example/#AL-BUK-TAS-AM-ECO");
});

test("AirLink refuses with a reason: train only, unknown route, past and late dates", () => {
  const reason = (from, to, date = "2027-03-16") => {
    const result = flights.search({ passengers: 2, legs: [{ from, to, date }] });
    assert.equal(result.ok, false);
    return result.reason;
  };
  assert.match(reason("Samarkand", "Bukhara"), /train is the better choice/);
  assert.match(reason("Tashkent", "Paris"), /no flights from Tashkent to Paris/);
  assert.match(reason("Tashkent", "Bukhara", "2026-12-01"), /in the past/);
  assert.match(reason("Tashkent", "Bukhara", "2028-01-01"), /valid from/);
});

test("AirLink's afternoon flight runs only on its own days", () => {
  const midday = (date) => ids(flights.search({ passengers: 1, level: "budget", legs: [{ from: "Bukhara", to: "Tashkent", date }] }).legs[0])
    .includes("AL-BUK-TAS-MID-LGT");
  assert.equal(midday("2027-03-19"), true, "a Friday");
  assert.equal(midday("2027-03-18"), false, "a Thursday");
});

test("MoveAround answers legs and transfers in one call, with totals for the whole party", () => {
  const result = transport.search({ passengers: 2, level: "mid-range",
    legs: [{ from: "Tashkent", to: "Samarkand", date: "2027-03-16" }, { from: "Samarkand", to: "Bukhara", date: "2027-03-18" }, { from: "Bukhara", to: "Khiva", date: "2027-03-19" }],
    transfers: [{ city: "Samarkand", point: "station", date: "2027-03-16" }] });
  assert.equal(result.ok, true);
  assert.ok(result.legs.slice(0, 2).every((leg) => leg.offers.length === 3 && leg.offers.every((offer) => offer.level === "mid-range" || offer.category === "train")));
  const [train] = result.legs[1].offers;
  assert.deepEqual([train.offer_id, train.departure, train.arrival, train.total.amount], ["MA-SAM-BUK-0950-ECO", "09:50", "11:30", 24]);
  assert.match(result.legs[2].reason, /no transport from Bukhara to Khiva/);
  const [car] = result.transfers[0].offers;
  assert.deepEqual([car.offer_id, car.total.amount], ["MA-SAM-STATION-CAR", 5], "a vehicle's price is not multiplied");
});

test("MoveAround respects the mode and the party size, and refuses an empty question", () => {
  const leg = { from: "Tashkent", to: "Samarkand", date: "2027-03-16" };
  assert.deepEqual(ids(transport.search({ passengers: 2, legs: [{ ...leg, mode: "car" }] }).legs[0]), ["MA-TAS-SAM-CAR", "MA-TAS-SAM-VAN"]);
  assert.deepEqual(ids(transport.search({ passengers: 5, legs: [{ ...leg, mode: "car" }] }).legs[0]), ["MA-TAS-SAM-VAN"]);
  assert.match(transport.search({ passengers: 12, legs: [leg] }).reason, /for 12 passengers/);
  assert.match(transport.search({ passengers: 2 }).reason, /at least one leg/);
});

test("Local Experiences mixes the interests and gives start times for each day", () => {
  const { stops } = experiences.search({ guests: 2, interests: ["history", "food"], stops: [{ city: "Samarkand", first_day: "2027-03-16", last_day: "2027-03-17" }] });
  assert.deepEqual(ids(stops[0]), ["LE-SAM-REGISTAN", "LE-SAM-DINNER", "LE-SAM-SHAHIZINDA"]);
  assert.deepEqual(stops[0].offers[0].slots, [
    { date: "2027-03-16", starts: ["09:00", "14:30"] }, { date: "2027-03-17", starts: ["09:00", "14:30"] }]);
  assert.equal(stops[0].offers[0].total.amount, 40);
});

test("Local Experiences filters by language, closed days and group size, and gives reasons", () => {
  const ask = (more, stop = {}) => experiences.search({ guests: 2, stops: [{ city: "Bukhara", first_day: "2027-03-18", last_day: "2027-03-18", ...stop }], ...more });
  assert.deepEqual(ids(ask({ language: "de" }).stops[0]), ["LE-BUK-GUIDE"]);
  const guide = ask({ language: "de", guests: 4 }).stops[0].offers[0];
  assert.equal(guide.total.amount, guide.price.amount, "a group price is not multiplied");
  const crafts = { interests: ["crafts"] };
  assert.deepEqual(ids(ask(crafts).stops[0]), ["LE-BUK-EMBROIDERY"]);
  assert.match(ask(crafts, { first_day: "2027-03-21", last_day: "2027-03-21" }).reason, /nothing fits/, "closed on Sundays");
  assert.match(ask({}, { last_day: "2027-03-17" }).reason, /before the first day/);
  assert.match(ask({}, { last_day: "2027-05-17" }).reason, /at most 14 days/);
  assert.match(ask({}, { city: "Khiva" }).reason, /nothing in Khiva/);
});

test("details give one offer in full, the rules without an ID, and a reason for a wrong ID", () => {
  for (const [catalog, id] of [[flights, "AL-BUK-TAS-AM-ECO"], [transport, "MA-SAM-BUK-0950-ECO"]]) {
    assert.equal(catalog.details({ offer_id: id.toLowerCase() }).offer.offer_id, id);
    assert.ok(catalog.details().rules.baggage);
    assert.equal(catalog.details({ offer_id: "NO-SUCH" }).ok, false);
  }
  assert.equal(flights.details().train_is_better.length, 2);
});

test("trips on every day of 2027 find flights, trains and experiences", () => {
  const lastDay = Date.parse("2027-12-31");
  for (let day = Date.parse("2027-01-01"); day <= lastDay; day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    const [leg] = flights.search({ passengers: 2, legs: [{ from: "Bukhara", to: "Tashkent", date }] }).legs;
    assert.ok(leg.offers.length >= 2, date);
    for (const [from, to] of [["Tashkent", "Samarkand"], ["Samarkand", "Bukhara"], ["Bukhara", "Tashkent"]]) {
      assert.equal(transport.search({ passengers: 2, legs: [{ from, to, date }] }).legs[0].offers.length, 3, date);
    }
    for (const city of ["Tashkent", "Samarkand", "Bukhara"]) {
      const { stops } = experiences.search({ guests: 2, interests: ["history", "food"], stops: [{ city, first_day: date, last_day: date }] });
      assert.equal(stops[0].offers.length, 3, `${city} ${date}`);
    }
  }
});

test("the main scenario fits USD 1,200 for two, even with each search's dearest option", () => {
  const dearest = ({ offers }) => Math.max(...offers.map((offer) => offer.total.amount));
  const cheapest = ({ offers }) => Math.min(...offers.map((offer) => offer.total.amount));
  const level = "mid-range";
  const first = ({ offers }) => offers[0].total.amount;
  const parts = {
    hotels: stays.search({ guests: 2, level, stops: [["Tashkent", "15", "16"], ["Samarkand", "16", "18"], ["Bukhara", "18", "19"]]
      .map(([city, a, b]) => ({ city, check_in: `2027-03-${a}`, check_out: `2027-03-${b}` })) }).stops,
    trains: transport.search({ passengers: 2, level, legs: [{ from: "Tashkent", to: "Samarkand", date: "2027-03-16" }, { from: "Samarkand", to: "Bukhara", date: "2027-03-18" }] }).legs,
    transfers: transport.search({ passengers: 2, transfers: [["Tashkent", "station"], ["Samarkand", "station"], ["Samarkand", "station"], ["Bukhara", "station"], ["Bukhara", "airport"], ["Tashkent", "airport"]]
      .map(([city, point]) => ({ city, point, date: "2027-03-16" })) }).transfers,
    flight: flights.search({ passengers: 2, level, legs: [{ from: "Bukhara", to: "Tashkent", date: "2027-03-19" }] }).legs,
  };
  const sum = (pick) => Object.values(parts).flat().reduce((total, entry) => total + pick(entry), 0);
  const fun = experiences.search({ guests: 2, interests: ["history", "food"], stops: [["Tashkent", "15", "15"], ["Samarkand", "16", "17"], ["Bukhara", "18", "19"]]
    .map(([city, a, b]) => ({ city, first_day: `2027-03-${a}`, last_day: `2027-03-${b}` })) }).stops
    .flatMap(({ offers }) => offers).reduce((total, offer) => total + offer.total.amount, 0);
  console.log(`# main scenario, USD: cheapest ${sum(cheapest) + fun}, first choices ${sum(first) + fun}, dearest ${sum(dearest) + fun}`);
  assert.ok(sum(first) + fun <= 1200);
  assert.ok(sum(dearest) + fun <= 1200);
});
