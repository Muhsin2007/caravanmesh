// StayLocal's read-only operations as agent actions. site-actions.js gives them to this
// page's assistant, and bridge/bridge-actions.js shares the same ones with other sites.
import { StayCatalog } from "./stay-catalog.js";

export const STAY_ACTIONS = [
  {
    name: "search_stays",
    description: "Search StayLocal's hotels. Put every city and its dates into one call. Returns up to 3 options per city with offer IDs, room, prices in USD, hours and terms, or the reason a city has none. Reserves nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["stops", "guests"],
      properties: {
        stops: {
          type: "array",
          minItems: 1,
          maxItems: 6,
          description: "One entry for each city, in travel order.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["city", "check_in", "check_out"],
            properties: {
              city: { type: "string", minLength: 2, maxLength: 40, description: "City name in English, such as Samarkand." },
              check_in: { type: "string", format: "date", description: "First night, YYYY-MM-DD." },
              check_out: { type: "string", format: "date", description: "Day of leaving, YYYY-MM-DD." },
            },
          },
        },
        guests: { type: "integer", minimum: 1, maximum: 8, description: "Number of people in one room." },
        level: {
          type: "string",
          enum: ["budget", "mid-range", "upscale"],
          description: "Preferred comfort level, listed first. Leave it out if none was given.",
        },
      },
    },
    execute: async (query) => (await StayCatalog.load()).search(query),
  },
  {
    name: "get_stay_policy",
    description: "Read StayLocal's cities, the dates its offers are valid for, and its rules on check-in, cancellation, children and payment.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => (await StayCatalog.load()).policy(),
  },
];
