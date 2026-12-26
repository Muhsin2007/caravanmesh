// The short form of the trip that the assistant reads. The page shows the full plan.
import { alternatives } from "./composer.js";
import { stopsOf, isComplete, partnerRequests } from "./brief.js";
import { offerTotal, showMoney } from "./budget.js";
import { addDays, clock, dayOf, longDate, dateRange } from "./dates.js";
import { PROVIDERS } from "./providers.js";

export function briefSummary(brief) {
  if (!brief) return null;
  const { cities, budget, currency, return_to_start: returns, ...rest } = brief;
  return {
    ...rest,
    cities: isComplete(brief)
      ? stopsOf(brief).map(({ city, nights, arrive, leave }) => `${city}: ${nights} ${nights === 1 ? "night" : "nights"}, ${dateRange(arrive, leave)}`)
      : cities?.map(({ city }) => city),
    returns_to_start: returns,
    budget: budget === undefined ? null : showMoney({ amount: budget, currency }),
  };
}

function itemLine(item) {
  const time = `${clock(item.start)}-${clock(item.end)}`;
  if (!item.offer) return `${time} no transport from ${item.from} to ${item.to} yet`;
  const { offer, total } = item;
  const when = item.role === "stay" ? `check-in from ${clock(item.start)}, ${item.nights} ${item.nights === 1 ? "night" : "nights"}` : time;
  return `${when} ${offer.title} [${offer.offer_id}] ${showMoney(total)}, ${offer.provider_name}`;
}

const headline = (plan) => ({
  name: plan.edited ? `${plan.name} (edited)` : plan.name,
  status: plan.status,
  total: showMoney({ amount: plan.budget.total, currency: plan.budget.currency }),
  over_budget_by: plan.budget.over ? showMoney({ amount: plan.budget.over, currency: plan.budget.currency }) : null,
});

/** The selected plan day by day, the other plans in one line each, and the problems. */
export function planSummary(trip) {
  const { plan, brief } = trip;
  if (!plan) return null;
  const { currency, by_category: byCategory, remaining } = plan.budget;
  const days = {};
  for (const item of plan.items) {
    const date = longDate(addDays(brief.start_date, dayOf(item.start)));
    (days[date] ??= []).push(itemLine(item));
  }
  return {
    ...headline(plan),
    remaining_budget: remaining === null ? null : showMoney({ amount: remaining, currency }),
    by_category: byCategory,
    days,
    problems: plan.issues.map(({ kind, message }) => `${kind}: ${message}`),
    cheaper_swap: plan.suggestion && {
      remove_id: plan.suggestion.remove_id,
      add_id: plan.suggestion.add_id,
      saves: showMoney({ amount: plan.suggestion.saves, currency }),
      new_total: showMoney({ amount: plan.suggestion.new_total, currency }),
      within_budget: plan.suggestion.within_budget,
    },
    other_plans: trip.plans.filter((other) => other !== plan).map(headline),
  };
}

/** Received offers that swap_offer can put into the selected plan. */
export function swapChoices(trip) {
  if (!trip.plan) return [];
  const open = trip.openTrip();
  const seen = new Map();
  for (const { offer, nights = 1 } of trip.plan.items.filter((item) => item.offer)) {
    for (const other of alternatives(trip.plan, offer, open)) {
      const total = showMoney(offerTotal(other, { travellers: trip.brief.travellers, nights }));
      const entry = seen.get(other.offer_id) ?? { add_id: other.offer_id, title: other.title, total, can_replace: [] };
      if (!entry.can_replace.includes(offer.offer_id)) entry.can_replace.push(offer.offer_id);
      seen.set(other.offer_id, entry);
    }
  }
  return [...seen.values()];
}

/** Each partner with the visitor's answer, and the request to send it for this trip. */
export function partnerSummary(trip) {
  const requests = partnerRequests(trip.brief);
  return PROVIDERS.map(({ id, name, offers, link, tool }) => ({
    name, offers, link, tool, visitor_answer: trip.consentFor(id), request: requests?.[id] || null,
  }));
}
