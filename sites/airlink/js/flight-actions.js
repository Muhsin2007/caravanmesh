// AirLink's read-only operations as agent actions. site-actions.js gives them to this
// page's assistant, and bridge/bridge-actions.js shares the same ones with other sites.
import { FlightCatalog } from "./flight-catalog.js";

export const FLIGHT_ACTIONS = [
  {
    name: "search_flights",
    description: "Search AirLink's flights. Put every leg and its date into one call. Returns up to 3 options per leg with offer IDs, times, prices in USD and terms, or the reason a leg has none, such as a train being the better choice. Reserves nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["legs", "passengers"],
      properties: {
        legs: {
          type: "array",
          minItems: 1,
          maxItems: 6,
          description: "One entry for each leg, in travel order.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["from", "to", "date"],
            properties: {
              from: { type: "string", minLength: 2, maxLength: 40, description: "City of departure in English, such as Bukhara." },
              to: { type: "string", minLength: 2, maxLength: 40, description: "City of arrival in English, such as Tashkent." },
              date: { type: "string", format: "date", description: "Day of the flight, YYYY-MM-DD." },
            },
          },
        },
        passengers: { type: "integer", minimum: 1, maximum: 20, description: "Number of people." },
        level: {
          type: "string",
          enum: ["budget", "mid-range", "upscale"],
          description: "Preferred fare, listed first: budget is Economy Light, mid-range is Economy with a bag, upscale is Business. Leave it out if none was given.",
        },
      },
    },
    execute: async (query) => (await FlightCatalog.load()).search(query),
  },
  {
    name: "get_flight_details",
    description: "Read one AirLink flight in full by its offer ID, with the baggage, check-in, change and cancellation rules. Without an ID it returns the routes and the rules only.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { offer_id: { type: "string", minLength: 3, maxLength: 60, description: "An offer ID exactly as a search returned it." } },
    },
    execute: async (query) => (await FlightCatalog.load()).details(query),
  },
];
