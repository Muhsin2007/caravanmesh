// Registers AirLink's reads with the assistant on this page.
import { FLIGHT_ACTIONS } from "./js/flight-actions.js";

export function registerActions(actions) {
  for (const action of FLIGHT_ACTIONS) actions.register(action);
}
