// The visitor's trip on this page: the brief, the offers received, the plans and the
// answers given on consent cards. The page and the assistant use the same object.
import { validateData } from "../runtime/actions.js";
import { BRIEF_SCHEMA, isComplete, mergeBrief, missingFields } from "./brief.js";
import { cleanOffer, loadCatalog } from "./catalog.js";
import { composePlans, openTrip, swapOffer } from "./composer.js";
import { localToday } from "./dates.js";
import { PROVIDERS } from "./providers.js";

const DRAFT_KEY = "caravanmesh.trip.v1";
const SAVED_KEY = "caravanmesh.saved.v1";
const UNDO_STEPS = 20;
const EMPTY = { brief: null, offers: [], swaps: [], selected: null, checked_at: null };
const refuse = (field, reason) => ({ ok: false, field, reason });
const nameOf = (id) => PROVIDERS.find((provider) => provider.id === id).name;

export class Trip {
  /**
   * @param {{storage?: Storage|null, fetcher?: typeof fetch, now?: () => Date}} options
   *   Replaced in tests.
   */
  constructor({ storage = null, fetcher, now = () => new Date() } = {}) {
    Object.assign(this, { storage, fetcher, now, listeners: [], history: [], answers: new Map(), failed: new Set() });
    this.rejected = 0;
    this.apply(this.readStored(DRAFT_KEY) ?? EMPTY);
    this.restored = Boolean(this.state.brief);
  }

  get today() { return localToday(this.now()); }
  get brief() { return this.state.brief; }
  get plan() { return this.plans.find((plan) => plan.id === this.state.selected) ?? null; }
  get canUndo() { return this.history.length > 0; }

  onChange(listener) { this.listeners.push(listener); }

  // Consent ---------------------------------------------------------------------------

  /** Record the visitor's answer on a card. The runtime names the partner by host. */
  recordConsent(host, decision) {
    const provider = PROVIDERS.find(({ link }) => new URL(link).host === host);
    if (!provider) return;
    this.answers.set(provider.id, decision === "allow" || decision === "always" ? "allowed" : "declined");
    this.emit();
  }

  /** "allowed", "declined" or "not asked", for this visit only. */
  consentFor(id) { return this.answers.get(id) ?? "not asked"; }

  /** Partners that are missing from the plan, and why. */
  gaps() {
    const used = new Set(this.pool.map((offer) => offer.provider));
    return PROVIDERS.filter(({ id }) => !used.has(id)).map(({ id, name }) => {
      if (this.failed.has(id)) return `${name}: its price list could not be read.`;
      return { declined: `${name}: you declined, so nothing was sent.`, allowed: `${name}: no offers from it in the plan.`, "not asked": `${name}: not asked yet.` }[this.consentFor(id)];
    });
  }

  // Changes ---------------------------------------------------------------------------

  setBrief(input) {
    if (!Object.keys(input).length) return refuse("cities", "Give at least one detail of the trip.");
    const merged = mergeBrief(this.brief, input, this.today);
    if (!merged.ok) return merged;
    this.commit({ ...this.state, brief: merged.brief, swaps: [], selected: null });
    return { ok: true, missing: missingFields(this.brief) };
  }

  /**
   * Check offers by ID against the partners' own price lists and build plans from them and
   * from the offers already received. It asks no partner that the visitor has not allowed.
   */
  async build(offerIds) {
    const { brief } = this;
    if (!isComplete(brief)) {
      const missing = missingFields(brief ?? {}).map(({ ask_for: words }) => words).join(", ");
      return refuse("brief", `The trip still needs ${missing}. Set them first.`);
    }
    const allowed = PROVIDERS.filter(({ id }) => this.consentFor(id) === "allowed");
    const received = new Map(this.state.offers.map((offer) => [offer.offer_id, offer]));
    if (!allowed.length && !received.size) {
      return refuse("offer_ids", "No partner site has been asked and allowed yet, so there are no prices to check. Ask the partners first.");
    }

    const failed = new Set();
    const catalogs = await Promise.all(allowed.map(async (provider) => {
      try {
        return await loadCatalog(provider, this.fetcher);
      } catch (error) {
        console.warn(`Could not read ${provider.name}'s price list.`, error);
        failed.add(provider.id);
        return new Map();
      }
    }));
    // The visitor may have changed or deleted the trip while the lists were loading.
    if (this.brief !== brief) return refuse("brief", "The trip changed while prices were being checked. Build the plan again.");

    const rejected = [];
    const found = [];
    for (const id of new Set([...received.keys(), ...offerIds])) {
      const matches = catalogs.map((catalog) => catalog.get(id)).filter(Boolean);
      const old = received.get(id);
      if (matches.length > 1) rejected.push({ offer_id: id, reason: `Two sites use the ID ${id}, so its price is unclear.` });
      else if (matches.length) found.push(matches[0]);
      // An offer checked earlier stays when its list was not read this time.
      else if (old && (failed.has(old.provider) || this.consentFor(old.provider) !== "allowed")) found.push(old);
      else rejected.push({ offer_id: id, reason: this.whyUnknown(id, failed) });
    }
    const { pool, rejected: unsuitable } = openTrip(brief, found, { today: this.today });
    // Report the IDs asked for now; older ones that no longer suit the trip just leave it.
    const report = [...rejected, ...unsuitable].filter(({ offer_id: id }) => offerIds.includes(id));
    this.failed = failed;
    // The page also says which sites did not answer when there is no plan to show.
    if (!pool.length) {
      this.emit();
      return { ...refuse("offer_ids", "None of these offers can be used, so the plan did not change."), rejected: report };
    }
    this.rejected = report.length;
    this.commit({ brief, offers: pool, swaps: [], selected: null, checked_at: this.now().toISOString() });
    return { ok: true, rejected: report };
  }

  /** Names of the sites whose price list was not read: "A", "A and B", "A, B and C". */
  silentSites(failed = this.failed) {
    return new Intl.ListFormat("en-GB", { type: "conjunction" }).format([...failed].map(nameOf));
  }

  whyUnknown(id, failed) {
    if (failed.size) return `${id} could not be checked: ${this.silentSites(failed)} did not give a price list.`;
    return `${id} is not in the price list of any site you allowed.`;
  }

  /** Replace one offer in the selected plan with another received one. No network. */
  swap(removeId, addId) {
    if (!this.plan) return refuse("remove_id", "There is no plan yet. Build one first.");
    const result = swapOffer(this.plan, removeId, addId, this.openTrip());
    if (!result.ok) return result;
    this.commit({ ...this.state, swaps: [...this.state.swaps, { plan: this.plan.id, remove_id: removeId, add_id: addId }] });
    return { ok: true };
  }

  select(id) {
    if (!this.plans.some((plan) => plan.id === id) || id === this.state.selected) return;
    this.apply({ ...this.state, selected: id });
    this.save();
    this.emit();
  }

  undo() {
    if (!this.canUndo) return;
    this.apply(this.history.pop());
    this.save();
    this.emit();
  }

  /** Keep a copy of this plan in the browser. The draft goes on changing without it. */
  savePlan() {
    if (!this.plan) return refuse("trip", "There is no plan to save yet.");
    const ok = this.store(SAVED_KEY, this.state);
    this.emit();
    return ok ? { ok } : refuse("trip", "The browser did not save the plan.");
  }

  /** The saved copy, or null. A copy whose dates have passed cannot be opened. */
  get savedPlan() { return this.readStored(SAVED_KEY); }

  /** Put the saved copy back on the page. Undo returns to the trip before it. */
  openPlan() {
    const saved = this.savedPlan;
    if (!saved) return refuse("trip", "There is no saved plan.");
    this.commit(saved);
    return { ok: true };
  }

  /** Delete the draft and the saved copy for good, with the undo steps. */
  clear() {
    if (!this.brief) return refuse("trip", "There is no trip draft to delete.");
    this.history = [];
    this.failed = new Set();
    this.apply(EMPTY);
    this.store(SAVED_KEY, null);
    this.save();
    this.emit();
    return { ok: true };
  }

  // State -----------------------------------------------------------------------------

  openTrip() { return openTrip(this.brief, this.state.offers, { today: this.today }); }

  commit(next) {
    this.history = [...this.history, this.state].slice(-UNDO_STEPS);
    this.restored = false;
    this.apply(next);
    this.save();
    this.emit();
  }

  /** Plans are never stored: they are worked out again from the brief, offers and swaps. */
  apply(next) {
    let plans = [];
    this.pool = [];
    const trip = isComplete(next.brief) && next.offers.length ? openTrip(next.brief, next.offers, { today: this.today }) : null;
    if (trip?.pool.length) {
      this.pool = trip.pool;
      plans = composePlans(trip);
      for (const { plan: id, remove_id: removeId, add_id: addId } of next.swaps) {
        const at = plans.findIndex((plan) => plan.id === id);
        const result = at < 0 ? { ok: false } : swapOffer(plans[at], removeId, addId, trip);
        if (result.ok) plans[at] = { ...result.plan, edited: true };
      }
    }
    const selected = plans.some((plan) => plan.id === next.selected) ? next.selected : plans[0]?.id ?? null;
    this.state = { ...next, selected };
    this.plans = plans;
  }

  emit() { for (const listener of this.listeners) listener(this); }

  // Draft in this browser: the brief and public offers, nothing about the person ------

  save() { this.store(DRAFT_KEY, this.state.brief ? this.state : null); }

  /** @returns {boolean} False when the browser keeps nothing. */
  store(key, state) {
    try {
      if (state) this.storage?.setItem(key, JSON.stringify(state));
      else this.storage?.removeItem(key);
      return Boolean(this.storage);
    } catch (error) {
      console.warn("The trip could not be saved in this browser.", error);
      return false;
    }
  }

  /** Read a stored trip without any network request. Anything malformed is ignored. */
  readStored(key) {
    try {
      const draft = JSON.parse(this.storage?.getItem(key) ?? "null");
      if (!draft?.brief) return null;
      validateData(BRIEF_SCHEMA, draft.brief);
      const merged = mergeBrief(null, draft.brief, this.today);
      if (!merged.ok) return null;
      const offers = draft.offers.map((raw) => {
        const provider = PROVIDERS.find(({ id }) => id === raw.provider);
        return provider && cleanOffer(raw, provider);
      }).filter(Boolean);
      const swaps = draft.swaps.filter((swap) => [swap.plan, swap.remove_id, swap.add_id].every((value) => typeof value === "string"));
      return { brief: merged.brief, offers, swaps, selected: draft.selected, checked_at: Number.isNaN(Date.parse(draft.checked_at)) ? null : draft.checked_at };
    } catch {
      return null;
    }
  }
}

function browserStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // The visitor blocks storage: the trip then lasts until the page closes.
  }
}

/** The page's own trip. */
export const trip = new Trip({ storage: browserStorage() });
