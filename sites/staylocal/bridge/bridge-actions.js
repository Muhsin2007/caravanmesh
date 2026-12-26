// The reads StayLocal shares with other sites' assistants, through its action bridge.
// They return only what the public page shows, so every site may call them.
import { STAY_ACTIONS } from "../js/stay-actions.js";

export function registerActions(actions) {
  for (const action of STAY_ACTIONS) {
    actions.register({ ...action, availability: "bridge", callerOrigins: ["*"] });
  }
}
