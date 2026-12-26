// Shows the catalog. It works without the assistant.
import { ExperienceCatalog } from "./experience-catalog.js";
import { CatalogPage, duration, weekdays } from "./page.js";

const LANGUAGES = new Intl.DisplayNames("en", { type: "language" });

await new CatalogPage({
  name: "Local Experiences",
  load: () => ExperienceCatalog.load(),
  groups: (catalog) => catalog.cities().map((city) => ({
    title: city,
    offers: catalog.data.offers.filter((offer) => offer.city === city),
  })),
  row: ({ schedule: { days, starts }, duration_min, max_guests, meeting_point, languages, price }) => ({
    lead: starts.join(" or "),
    leadNote: duration(duration_min),
    lines: [
      `${weekdays(days)}, up to ${max_guests} people.`,
      `Meet at: ${meeting_point}. Languages: ${languages.map((code) => LANGUAGES.of(code)).join(", ")}.`,
    ],
    basis: price.basis === "per_person" ? "per person" : "for the group",
  }),
}).start();
