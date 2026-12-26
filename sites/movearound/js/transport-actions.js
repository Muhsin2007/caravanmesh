// MoveAround's read-only operations as agent actions. site-actions.js gives them to this
// page's assistant, and bridge/bridge-actions.js shares the same ones with other sites.
import { TransportCatalog } from "./transport-catalog.js";

const CITY = { type: "string", minLength: 2, maxLength: 40, description: "City name in English, such as Samarkand." };
const DATE = { type: "string", format: "date", description: "Day of travel, YYYY-MM-DD." };

export const TRANSPORT_ACTIONS = [
  {
    name: "search_transport",
    description: "Search MoveAround's trains, private cars and short transfers. Put every leg between cities and every transfer into one call. Returns up to 3 options for each with offer IDs, times, prices in USD and terms, or the reason one has none. Reserves nothing.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["passengers"],
      properties: {
        legs: {
          type: "array",
          maxItems: 6,
          description: "Journeys between two cities, in travel order.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["from", "to", "date"],
            properties: {
              from: CITY,
              to: CITY,
              date: DATE,
              mode: { type: "string", enum: ["train", "car"], description: "Leave it out to see both." },
            },
          },
        },
        transfers: {
          type: "array",
          maxItems: 8,
          description: "Short rides between a station or an airport and a hotel in the same city, either way.",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["city", "point", "date"],
            properties: {
              city: CITY,
              point: { type: "string", enum: ["station", "airport"] },
              date: DATE,
            },
          },
        },
        passengers: { type: "integer", minimum: 1, maximum: 20, description: "Number of people." },
        level: {
          type: "string",
          enum: ["budget", "mid-range", "upscale"],
          description: "Preferred comfort between cities, listed first: budget is a regular train, mid-range is economy class on a fast train, upscale is business class or a private car. Leave it out if none was given.",
        },
      },
    },
    execute: async (query) => (await TransportCatalog.load()).search(query),
  },
  {
    name: "get_transport_details",
    description: "Read one MoveAround offer in full by its offer ID, with the boarding, baggage, change and cancellation rules. Without an ID it returns the routes and the rules only.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { offer_id: { type: "string", minLength: 3, maxLength: 60, description: "An offer ID exactly as a search returned it." } },
    },
    execute: async (query) => (await TransportCatalog.load()).details(query),
  },
];
