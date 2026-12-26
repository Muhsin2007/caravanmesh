// Mounts AirLink's assistant inside the page. Trimmed from the official template:
// this site has no irreversible action and calls no partner, so it needs no dialogs.
export class AssistantMount {
  static GREETING = "Hi! Give me a date and I'll compare our demo flights between Tashkent and Bukhara. I can also explain baggage and cancellation, and I'll say so if the train is a better choice.";

  static FREE_NOTE = "You don't need a key: we pay for the assistant, up to a daily limit. Your messages and the data on this page go through our server to an AI provider, and our server doesn't keep them.";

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
      engine.trace.addEventListener("event", ({ detail }) => AssistantMount.nameDemo(detail));
      if (AssistantMount.needsKey(engine)) {
        status.textContent = "To use the assistant, add a key from your AI provider under AI model settings. The page works without it.";
      } else {
        status.textContent = "The assistant is ready.";
        if (engine.publisherFundedLLM) document.querySelector(".assistant-note").textContent = AssistantMount.FREE_NOTE;
        AssistantMount.greet();
      }
      return engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant didn't load. The list below still works.";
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
    badge.textContent = "Demo replies, no AI model connected";
    badge.title = "";
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) first.textContent = AssistantMount.GREETING;
  }
}

// Boot only in a browser: Node tests import this file too.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
