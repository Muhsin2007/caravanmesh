// Money: what an offer costs this party, and a plan's total against the budget.
// Sums are made in cents, so 0.1 + 0.2 is 0.3.
const cents = (amount) => Math.round(amount * 100);
const money = (total) => total / 100;

/**
 * What one use of an offer costs the whole party: a price for one person counts once for
 * each traveller, a room price once for each night, a group price once.
 */
export function offerTotal({ price }, { travellers, nights = 1 }) {
  const times = { per_person: travellers, per_room_per_night: nights, per_group: 1 }[price.basis];
  return { amount: money(cents(price.amount) * times), currency: price.currency };
}

/** "USD 36", "USD 36.50" */
export const showMoney = ({ amount, currency }) => `${currency} ${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;

/**
 * Add up a plan's items. An amount in another currency joins the total only when
 * `rates` has its rate and the rate's date; otherwise it is listed apart.
 * @param {{category: string, total: {amount: number, currency: string}}[]} items
 * @param {{budget?: number, currency: string}} brief
 * @param {Record<string, {rate: number, date: string}>} rates Units of the budget's
 *   currency for one unit of the other currency.
 */
export function budgetFor(items, { budget, currency }, rates = {}) {
  const byCategory = {};
  const apart = {};
  const used = {};
  let total = 0;
  for (const { category, total: cost } of items) {
    let amount = cents(cost.amount);
    if (cost.currency !== currency) {
      const known = rates[cost.currency];
      if (!(known?.rate > 0) || !known.date) {
        apart[cost.currency] = (apart[cost.currency] ?? 0) + amount;
        continue;
      }
      amount = Math.round(amount * known.rate);
      used[cost.currency] = known;
    }
    byCategory[category] = (byCategory[category] ?? 0) + amount;
    total += amount;
  }
  const difference = budget === undefined ? null : cents(budget) - total;
  return {
    currency,
    total: money(total),
    by_category: Object.fromEntries(Object.entries(byCategory).map(([name, sum]) => [name, money(sum)])),
    limit: budget ?? null,
    remaining: difference === null ? null : money(Math.max(difference, 0)),
    over: difference === null ? null : money(Math.max(-difference, 0)),
    not_added: Object.entries(apart).map(([code, sum]) => ({ currency: code, amount: money(sum) })),
    rates_used: used,
  };
}
