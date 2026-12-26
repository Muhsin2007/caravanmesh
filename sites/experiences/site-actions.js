// Registers Local Experiences' reads with the assistant on this page.
import { EXPERIENCE_ACTIONS } from "./js/experience-actions.js";

export function registerActions(actions) {
  for (const action of EXPERIENCE_ACTIONS) actions.register(action);
}
