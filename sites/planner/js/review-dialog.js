// The confirmation dialog before something that cannot be undone. The markup and focus
// rules follow the official template. The assistant and the page's own button share it.
export const DIALOGS = {
  clear_trip: {
    title: "Delete this trip draft?",
    sentence: "This deletes the trip, its offers and every plan from this browser. You can't undo it.",
    confirm: "Delete the draft",
    decline: "Keep the draft",
  },
};

const element = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text, ...props });

/**
 * Open the dialog.
 * @param {{title: string, sentence: string, confirm: string, decline: string, details: object, exact?: string}} content
 * @returns {Promise<boolean>} True when the visitor confirms.
 */
export function openDialog(content) {
  return new Promise((resolve) => {
    const dialog = element("dialog", "", { className: "assistant-review" });
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    // Start on the heading, which Enter cannot press, so a stray Enter confirms nothing.
    const heading = element("h2", content.title, { id: "assistant-review-title", tabIndex: -1, autofocus: true });
    dialog.append(heading, element("p", content.sentence));
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = element("dl", "");
      for (const [label, value] of entries) list.append(element("dt", label), element("dd", String(value)));
      dialog.append(list);
    }
    if (content.exact) {
      const exact = element("details", "", { open: !entries.length });
      exact.append(element("summary", "Technical details"), element("pre", content.exact));
      dialog.append(exact);
    }
    const confirm = element("button", content.confirm, { type: "button" });
    confirm.addEventListener("click", () => dialog.close("confirm"));
    const decline = element("button", content.decline, { type: "button", className: "assistant-decline" });
    decline.addEventListener("click", () => dialog.close("decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    dialog.append(confirm, decline);
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** What the visitor would lose, or the reason why there is nothing to delete. */
export function clearTripDetails(trip) {
  if (!trip.brief) return { refusal: "There is no trip draft to delete." };
  const { brief, plan } = trip;
  return {
    Cities: brief.cities?.map(({ city }) => city).join(", ") ?? "not set",
    "Start date": brief.start_date ?? "not set",
    Plan: plan ? `${plan.name}, ${plan.budget.currency} ${plan.budget.total}` : "none yet",
    ...(trip.savedPlan ? { "Saved plan": "deleted too" } : {}),
  };
}
