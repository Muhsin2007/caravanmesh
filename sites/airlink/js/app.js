// Shows the catalog. It works without the assistant.
import { FlightCatalog } from "./flight-catalog.js";
import { CatalogPage, duration, weekdays } from "./page.js";

await new CatalogPage({
  name: "AirLink",
  load: () => FlightCatalog.load(),
  groups: (catalog) => catalog.routes().map((route) => ({
    title: route,
    offers: catalog.data.offers.filter((offer) => `${offer.from} to ${offer.to}` === route),
  })),
  row: ({ schedule: { days, starts: [departure] }, duration_min }) => ({
    lead: `${departure} – ${FlightCatalog.arrival(departure, duration_min)}`,
    leadNote: `${duration(duration_min)}, direct`,
    lines: [`${weekdays(days)}.`],
    basis: "per person",
  }),
}).start();
