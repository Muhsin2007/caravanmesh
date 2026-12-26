// The reads Local Experiences shares with other sites' assistants, through its action bridge.
// They return only what the public page shows, so every site may call them.
import { EXPERIENCE_ACTIONS } from "../js/experience-actions.js";

export function registerActions(actions) {
  for (const action of EXPERIENCE_ACTIONS) {
    actions.register({ ...action, availability: "bridge", callerOrigins: ["*"] });
  }
}
