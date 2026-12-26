// What each partner site is doing now, and the log of what happened. Both come only from
// the runtime's own events and the visitor's answers. No page, no timers, no network.
import { showMoney } from "./budget.js";
import { PROVIDERS } from "./providers.js";
import { plural, t } from "./text.js";

const LOG_LINES = 200;
const byHost = (host) => PROVIDERS.find(({ link }) => new URL(link).host === host);

export class AgentActivity {
  /** @param {{now?: () => Date}} options Replaced in tests. */
  constructor({ now = () => new Date() } = {}) {
    Object.assign(this, { now, listeners: [], log: [], checkedAt: null });
    this.states = new Map(PROVIDERS.map(({ id }) => [id, "idle"]));
  }

  onChange(listener) { this.listeners.push(listener); }

  /** "idle", "waiting", "working", "answered", "declined" or "unavailable". */
  stateOf(id) { return this.states.get(id); }

  /** A consent card is open. `requestText` is the text the card shows. */
  waiting(host, requestText) {
    this.note("consent", host, t("log.waiting", { request: requestText }));
    this.set(host, "waiting");
  }

  decided(host, decision) {
    const allowed = decision === "allow" || decision === "always";
    this.note("consent", host, t(allowed ? "log.allowed" : "log.declined"));
    this.set(host, allowed ? "working" : "declined");
  }

  /**
   * One event of the runtime's trace. The log keeps no reply text and no error text of
   * the runtime, because either could repeat something private.
   */
  trace({ phase, kind, status, peerOrigin: host, requestPayload, network, durationMs, responsePreview }) {
    if (kind === "run" && phase === "end") return this.settle();
    if (!byHost(host) || !["remote_fetch", "remote_call"].includes(kind)) return;
    // An empty reply is no answer, although the call itself went well.
    const failed = status === "error" || (kind === "remote_call" && phase === "end" && responsePreview?.trim() === "");
    if (kind === "remote_fetch") {
      if (phase === "start") this.note("discovery", host, t("log.discovery"));
      if (phase === "end") this.note("discovery", host, failed ? t("log.discovery_failed") : t("log.discovered", { network: network ?? "" }));
      this.set(host, failed ? "unavailable" : "working");
    } else if (phase === "start") {
      this.note("request", host, requestPayload?.user_message?.text ?? "");
      this.set(host, "working");
    } else if (phase === "end") {
      this.note("answer", host, t(failed ? "log.no_answer" : "log.answered", { seconds: ((durationMs ?? 0) / 1000).toFixed(1) }));
      this.set(host, failed ? "unavailable" : "answered");
    }
  }

  /** The message is over, so nobody waits or works any more. */
  settle() {
    for (const [id, state] of this.states) if (state === "waiting" || state === "working") this.states.set(id, "idle");
    this.emit();
  }

  /** Add the check and its result when the trip has new prices. */
  followTrip({ state, plan, rejected = 0 }) {
    if (!plan || !state.checked_at || state.checked_at === this.checkedAt) return;
    this.checkedAt = state.checked_at;
    this.note("check", null, plural("log.checked", state.offers.length) + (rejected ? ` ${plural("log.rejected", rejected)}` : ""));
    this.note("result", null, t("log.result", { plan: plan.name, total: showMoney({ amount: plan.budget.total, currency: plan.budget.currency }), status: t(`trip.status.${plan.status}`) }));
    this.emit();
  }

  note(kind, host, text) {
    this.log = [...this.log, { time: this.now(), kind, host, text }].slice(-LOG_LINES);
  }

  set(host, state) {
    const provider = byHost(host);
    if (provider) this.states.set(provider.id, state);
    this.emit();
  }

  emit() { for (const listener of this.listeners) listener(this); }
}

/** The page's own record. */
export const activity = new AgentActivity();
