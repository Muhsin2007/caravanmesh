import assert from "node:assert/strict";
import test from "node:test";
import { importFrom, readJson } from "./helpers.mjs";

const { StayCatalog } = await importFrom("staylocal", "js/stay-catalog.js");
const data = await readJson("staylocal", "offers.json");
const catalog = new StayCatalog(data, "https://stay.example/offers.json", "2026-12-24");
const STOPS = [
  { city: "Tashkent", check_in: "2027-03-15", check_out: "2027-03-16" },
  { city: "Samarkand", check_in: "2027-03-16", check_out: "2027-03-18" },
  { city: "Bukhara", check_in: "2027-03-18", check_out: "2027-03-19" },
];

test("one search covers all cities, with up to three fitting offers and exact totals", () => {
  const result = catalog.search({ stops: STOPS, guests: 2, level: "mid-range" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.stops.map((stop) => [stop.city, stop.nights]), [["Tashkent", 1], ["Samarkand", 2], ["Bukhara", 1]]);
  for (const stop of result.stops) {
    assert.ok(stop.offers.length >= 1 && stop.offers.length <= 3);
    assert.equal(stop.offers[0].level, "mid-range");
    assert.ok(stop.offers.every((option) => option.max_guests === 2), "a couple gets rooms for two first");
    for (const option of stop.offers) {
      const source = data.offers.find((offer) => offer.offer_id === option.offer_id);
      assert.equal(source.city, stop.city);
      assert.ok(source.max_guests >= 2);
      assert.equal(option.total.amount, source.price.amount * stop.nights);
      assert.equal(option.link, `https://stay.example/#${option.offer_id}`);
    }
  }
});

test("an unknown city gets a reason and does not hide the other cities", () => {
  const result = catalog.search({ stops: [STOPS[0], { ...STOPS[1], city: "Khiva" }], guests: 2 });
  assert.equal(result.ok, true);
  assert.match(result.stops[1].reason, /no stays in Khiva/);
  assert.deepEqual(result.stops[1].offers, []);
});

test("bad dates and too many guests are refused with a reason", () => {
  const refuse = (stop, guests = 2) => {
    const result = catalog.search({ stops: [{ ...STOPS[0], ...stop }], guests });
    assert.equal(result.ok, false);
    return result.reason;
  };
  assert.match(refuse({ check_out: "2027-03-15" }), /after check-in/);
  assert.match(refuse({ check_in: "2026-12-01", check_out: "2026-12-02" }), /in the past/);
  assert.match(refuse({ check_in: "2028-01-05", check_out: "2028-01-06" }), /valid from/);
  assert.match(refuse({}, 8), /no room sleeps 8/);
});
