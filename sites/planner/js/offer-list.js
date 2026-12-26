// Sorts and filters the received offers. Pure functions.
import { offerTotal } from "./budget.js";

/** The time a visitor would compare: departure, start or check-in. */
export const offerTime = (offer) => offer.schedule?.starts[0] ?? offer.on_demand?.from ?? offer.check_in_from ?? "";

const BY = {
  // Amounts in different currencies are not compared: each currency is sorted apart.
  price: (a, b) => a.total.currency.localeCompare(b.total.currency) || a.total.amount - b.total.amount,
  time: (a, b) => a.time.localeCompare(b.time),
  provider: (a, b) => a.offer.provider_name.localeCompare(b.offer.provider_name),
};
export const SORTS = Object.keys(BY);

/** @returns {{offer: object, total: {amount: number, currency: string}, time: string}[]} */
export function arrangeOffers(offers, { travellers, sort = "price", provider = "" }) {
  return offers
    .filter((offer) => !provider || offer.provider === provider)
    .map((offer) => ({ offer, total: offerTotal(offer, { travellers, nights: 1 }), time: offerTime(offer) }))
    .sort((a, b) => BY[sort](a, b) || BY.price(a, b) || a.offer.title.localeCompare(b.offer.title));
}
