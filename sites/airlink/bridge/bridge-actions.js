// The reads AirLink shares with other sites' assistants, through its action bridge.
// They return only what the public page shows, so every site may call them.
import { FLIGHT_ACTIONS } from "../js/flight-actions.js";

export function registerActions(actions) {
  for (const action of FLIGHT_ACTIONS) {
    actions.register({ ...action, availability: "bridge", callerOrigins: ["*"] });
  }
}
