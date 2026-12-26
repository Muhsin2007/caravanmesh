// Mounts the planner's assistant inside the page, after the official template. It keeps
// the visitor's answer to each consent card, and shows this page's own dialog before
// clear_trip.
import { activity } from "./js/agent-activity.js";
import { limitPartners } from "./js/catalog.js";
import { DIALOGS, clearTripDetails, openDialog } from "./js/review-dialog.js";
import { t } from "./js/text.js";
import { trip } from "./js/trip.js";

export class AssistantMount {
  static GREETING = t("assistant.greeting");

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const { engine } = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.defaultReview = engine.onActionConfirm;
      engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = engine.onConsent;
      engine.onConsent = AssistantMount.consent;
      engine.trace.addEventListener("event", ({ detail }) => activity.trace(detail));
      AssistantMount.nameSend();
      AssistantMount.openLogForDeveloper();
      engine.trace.addEventListener("event", ({ detail }) => AssistantMount.nameDemo(detail));
      if (AssistantMount.needsKey(engine)) {
        status.textContent = t("assistant.needs_key");
      } else {
        status.textContent = t("assistant.connected");
        if (engine.publisherFundedLLM) document.querySelector('[data-text="page.note"]').textContent = t("assistant.free_note");
        AssistantMount.greet();
      }
      return engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = t("assistant.failed");
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /** The same test as the runtime's "API key required" badge in runtime/ui.js. */
  static needsKey(engine) {
    return !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Our server marks replies that its script wrote while no AI model is connected. The
   * runtime would call that a routing error, so say plainly what it is.
   */
  static nameDemo({ kind, phase, mock }) {
    const badge = document.querySelector("#agent-app .ns-llmbadge");
    if (kind !== "model_call" || phase !== "end" || !mock || !badge) return;
    badge.className = "ns-llmbadge mock";
    badge.textContent = t("assistant.demo");
    badge.title = "";
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }

  /**
   * The first request is sent with "Plan my trip". The runtime writes "Send" and "Update"
   * on its button itself, so this follows it and changes only "Send".
   */
  static nameSend() {
    const send = document.querySelector("#ns-send");
    const name = () => {
      const words = trip.brief ? "Send" : t("assistant.plan");
      if (send.textContent !== words && [t("assistant.plan"), "Send"].includes(send.textContent)) send.textContent = words;
    };
    new MutationObserver(name).observe(send, { childList: true });
    trip.onChange(name);
    name();
    document.querySelector("#ns-input").setAttribute("aria-describedby", "assistant-hint");
  }

  /** The runtime's technical trace is inside the log, so its button opens the log. */
  static openLogForDeveloper() {
    document.querySelector("#ns-devtoggle")?.addEventListener("click", ({ currentTarget }) => {
      if (currentTarget.classList.contains("on")) document.querySelector("#agent-log").open = true;
    });
  }

  /**
   * Ask the visitor, with the runtime's own card, whether to contact a partner site.
   * The answer goes back unchanged: "allow", "always" or "decline". The trip keeps it,
   * because the planner reads a partner's price list only after the visitor allowed it.
   */
  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    activity.waiting(info.peerOrigin, info.requestText);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    activity.decided(info.peerOrigin, decision);
    trip.recordConsent(info.peerOrigin, decision);
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Ask the visitor to confirm actions before they run. This page's own irreversible
   * action gets this page's dialog, and anything else the runtime's dialog.
   */
  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    const own = items.filter((item) => item.origin === pageOrigin && Object.hasOwn(DIALOGS, item.action));
    if (own.length && items.length > 1) {
      // One dialog explains one action, so a form that bundles it with others runs nothing.
      throw new Error(t("assistant.one_action", { action: DIALOGS[own[0].action].confirm }));
    }
    let confirmed;
    if (own.length) {
      const details = clearTripDetails(trip);
      // The runtime runs nothing and gives the assistant this reason.
      if (details.refusal) throw new Error(details.refusal);
      const [{ action, origin, effect, arguments: args }] = own;
      confirmed = await openDialog({ ...DIALOGS[action], details, exact: `${action} on ${origin} (${effect})\n${JSON.stringify(args, null, 2)}` });
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /** A closed card or dialog removes its buttons, so focus may fall to the page body. */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }

  /** Name the newest card for screen readers and focus its title, which Enter cannot press. */
  static focusConsentCard() {
    const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1);
    const title = card?.querySelector(".ns-consent-title");
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing elsewhere on the page keeps focus.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }
}

// Boot only in a browser: Node tests import this file too.
if (typeof window !== "undefined") {
  window.fetch = limitPartners(window.fetch.bind(window));
  await AssistantMount.start();
}
