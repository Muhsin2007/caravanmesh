// The list of checks for the budget section, from the problems js/composer.js found.
const CHECKS = {
  overlap: ["overlap", "no_time"],
  buffer: ["buffer"],
  place: ["place"],
  journey: ["journey", "transfer"],
  stay: ["stay", "luggage"],
  activity: ["activity"],
  budget: ["budget"],
  currency: ["currency"],
  data: ["data"],
};
const ORDER = ["note", "gap", "conflict"];

/** Each check with its result: "ok", or the worst kind of problem found, and the messages. */
export function checksFor(plan) {
  return Object.entries(CHECKS).map(([id, types]) => {
    const found = plan.issues.filter(({ type }) => types.includes(type));
    const worst = Math.max(-1, ...found.map(({ kind }) => ORDER.indexOf(kind)));
    // Without a limit there is nothing to compare the total with.
    const skipped = id === "budget" && plan.budget.limit === null;
    return { id, result: skipped ? "skipped" : ORDER[worst] ?? "ok", messages: found.map(({ message }) => message) };
  });
}
export const CHECKED_TYPES = Object.values(CHECKS).flat();
