// Registers MoveAround's reads with the assistant on this page.
import { TRANSPORT_ACTIONS } from "./js/transport-actions.js";

export function registerActions(actions) {
  for (const action of TRANSPORT_ACTIONS) actions.register(action);
}
