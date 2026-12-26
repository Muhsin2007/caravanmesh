// Shows the catalog. It works without the assistant.
import { CatalogPage, duration } from "./page.js";
import { TransportCatalog } from "./transport-catalog.js";

function times({ schedule, on_demand, duration_min, max_guests }) {
  if (!schedule) {
    return {
      lead: "Any time",
      leadNote: `about ${duration(duration_min)}`,
      lines: [`Every day, any start from ${on_demand.from} to ${on_demand.to}. Up to ${max_guests} people.`],
    };
  }
  const [departure] = schedule.starts;
  return {
    lead: `${departure} – ${TransportCatalog.arrival(departure, duration_min)}`,
    leadNote: duration(duration_min),
    lines: ["Every day."],
  };
}

await new CatalogPage({
  name: "MoveAround",
  load: () => TransportCatalog.load(),
  groups: (catalog) => [
    ...catalog.routes().map((route) => ({
      title: route,
      offers: catalog.data.offers.filter((offer) => `${offer.from} to ${offer.to}` === route),
    })),
    ...catalog.transferCities().map((city) => ({
      title: `Transfers in ${city}`,
      offers: catalog.data.offers.filter((offer) => offer.city === city),
    })),
  ],
  row: (offer) => ({ ...times(offer), basis: offer.price.basis === "per_person" ? "per person" : "for the vehicle" }),
}).start();
