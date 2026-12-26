// Registers StayLocal's reads with the assistant on this page.
import { STAY_ACTIONS } from "./js/stay-actions.js";

export function registerActions(actions) {
  for (const action of STAY_ACTIONS) actions.register(action);
}
