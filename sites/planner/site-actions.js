// Registers the planner's own operations with the assistant on this page.
import { BRIEF_SCHEMA } from "./js/brief.js";
import { weekday } from "./js/dates.js";
import { trip as pageTrip } from "./js/trip.js";
import { briefSummary, partnerSummary, planSummary, swapChoices } from "./js/trip-summary.js";

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };
const OFFER_ID = { type: "string", minLength: 4, maxLength: 60 };

/** The planner's actions for one trip. Tests pass their own trip. */
export const actionsFor = (trip) => [
  {
    name: "get_trip_state",
    description: "Read today's date, the trip so far, the current plan, offers for a swap, and the partner sites with each one's link, tool and request. Call it in every turn before answering. Contacts no partner.",
    effect: "read",
    inputSchema: NO_INPUT,
    execute: () => ({
      ok: true,
      today: trip.today,
      weekday: weekday(trip.today),
      trip: briefSummary(trip.brief),
      plan: planSummary(trip),
      swap_choices: swapChoices(trip),
      partners: partnerSummary(trip),
      cannot_do: ["Booking and payment"],
      data_status: "DEMO",
    }),
  },
  {
    name: "set_trip_brief",
    description: "Set or change the trip. Give only what the visitor said; other details keep their value. Returns the required details still missing, or the request to send to each partner. Contacts no partner. The visitor can undo it on the page.",
    effect: "write",
    inputSchema: BRIEF_SCHEMA,
    execute: (input) => {
      const result = trip.setBrief(input);
      if (!result.ok) return result;
      return {
        ok: true,
        trip: briefSummary(trip.brief),
        missing: result.missing,
        partner_requests: result.missing.length ? null
          : Object.fromEntries(partnerSummary(trip).filter(({ request }) => request).map(({ tool, request }) => [tool, request])),
        plan: planSummary(trip),
      };
    },
  },
  {
    name: "build_itinerary",
    description: "Check offers against the partners' own price lists and build up to three day-by-day plans. Give every offer ID from the partners' replies, not only the best ones. Prices and times come from the lists. Call it after the partners answered.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { offer_ids: { type: "array", minItems: 1, maxItems: 80, items: OFFER_ID, description: "Exact IDs, such as MA-TAS-SAM-0730-ECO." } },
      required: ["offer_ids"],
      additionalProperties: false,
    },
    execute: async ({ offer_ids: ids }) => {
      const result = await trip.build(ids);
      if (!result.ok) return result;
      return { ok: true, plan: planSummary(trip), rejected_offers: result.rejected, partners_missing: trip.gaps() };
    },
  },
  {
    name: "swap_offer",
    description: "Replace one offer in the current plan with another received one for the same city or journey, and check the plan again. Take both IDs from swap_choices or cheaper_swap. Contacts no partner. The visitor can undo it on the page.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { remove_id: { ...OFFER_ID, description: "An offer in the current plan." }, add_id: { ...OFFER_ID, description: "The offer to use instead." } },
      required: ["remove_id", "add_id"],
      additionalProperties: false,
    },
    execute: ({ remove_id: removeId, add_id: addId }) => {
      const result = trip.swap(removeId, addId);
      return result.ok ? { ok: true, plan: planSummary(trip) } : result;
    },
  },
  {
    name: "clear_trip",
    description: "Delete the trip draft with its plans. It cannot be undone, and the browser asks the visitor first.",
    effect: "irreversible",
    inputSchema: NO_INPUT,
    execute: () => trip.clear(),
  },
];

export function registerActions(actions) {
  for (const action of actionsFor(pageTrip)) actions.register(action);
}
