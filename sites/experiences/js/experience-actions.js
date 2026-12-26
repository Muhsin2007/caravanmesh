// Local Experiences' read-only operations as agent actions. site-actions.js gives them to
// this page's assistant, and bridge/bridge-actions.js shares the same ones with other sites.
import { ExperienceCatalog } from "./experience-catalog.js";

export const EXPERIENCE_ACTIONS = [
  {
    name: "search_experiences",
    description: "Search Local Experiences' tours, guides, food and workshops. Put every city and its days into one call. Returns up to 3 options per city with offer IDs, start times on each day, prices in USD, meeting points and terms, or the reason a city has none. Reserves nothing.",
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
            required: ["city", "first_day", "last_day"],
            properties: {
              city: { type: "string", minLength: 2, maxLength: 40, description: "City name in English, such as Bukhara." },
              first_day: { type: "string", format: "date", description: "First day in the city, YYYY-MM-DD." },
              last_day: { type: "string", format: "date", description: "Last day in the city, YYYY-MM-DD. For one day, the same as first_day." },
            },
          },
        },
        guests: { type: "integer", minimum: 1, maximum: 20, description: "Number of people." },
        interests: {
          type: "array",
          maxItems: 7,
          items: { type: "string", enum: ["history", "architecture", "food", "crafts", "art", "walking", "private guide"] },
          description: "What the visitors like, most important first. Leave it out if they gave none.",
        },
        language: {
          type: "string",
          enum: ["en", "ru", "uz", "fr", "de"],
          description: "Language the guide must speak. Leave it out if none was given.",
        },
      },
    },
    execute: async (query) => (await ExperienceCatalog.load()).search(query),
  },
  {
    name: "get_experience_policy",
    description: "Read Local Experiences' cities, the dates its offers are valid for, and its rules on meeting, cancellation, children, clothing and payment.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => (await ExperienceCatalog.load()).policy(),
  },
];
