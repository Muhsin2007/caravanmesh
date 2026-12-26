// Shows the catalog. It works without the assistant.
import { CatalogPage, label } from "./page.js";
import { StayCatalog } from "./stay-catalog.js";

await new CatalogPage({
  name: "StayLocal",
  load: () => StayCatalog.load(),
  groups: (catalog) => catalog.cities().map((city) => ({
    title: city,
    offers: catalog.data.offers.filter((offer) => offer.city === city),
  })),
  row: (offer) => ({
    lead: offer.room,
    leadNote: `${label(offer.level)}, up to ${offer.max_guests} ${offer.max_guests === 1 ? "guest" : "guests"}`,
    lines: [`Check-in from ${offer.check_in_from}, check-out until ${offer.check_out_until}.`],
    basis: "per room per night",
  }),
}).start();
