// Fills the page and connects its parts. Contacts no partner.
import { activity } from "./agent-activity.js";
import { AgentsView } from "./agents-view.js";
import { BudgetView } from "./budget-view.js";
import { element } from "./dom.js";
import { girihBand } from "./girih.js";
import { PROVIDERS } from "./providers.js";
import { RouteView } from "./route-view.js";
import { fillMarkup } from "./text.js";
import { TripForm } from "./trip-form.js";
import { TripView } from "./trip-view.js";
import { trip } from "./trip.js";

const find = (selector) => document.querySelector(selector);

fillMarkup();
const plan = new TripView(find("#trip"), trip);
new TripForm({ form: find("#trip-form"), details: find("#trip-details"), trip });
new BudgetView(find("#budget-body"), trip);
new AgentsView({ list: find("#providers"), log: find("#log-lines"), empty: find("#log-empty"), activity, trip });
new RouteView({ map: find("#scene-trip"), days: find("#day-switch"), note: find("#day-note"), trip, activity, onDay: (day) => plan.showDay(day) });

activity.checkedAt = trip.state.checked_at;
trip.onChange(() => activity.followTrip(trip));

find("#addresses").replaceChildren(...[
  { name: "CaravanMesh", address: new URL("caravanmesh_planner", document.baseURI).href },
  ...PROVIDERS.map(({ name, link, tool }) => ({ name, address: new URL(tool, link).href })),
].map(({ name, address }) => element("li", [element("span", name), element("code", address)])));
find("#girih").append(girihBand());
