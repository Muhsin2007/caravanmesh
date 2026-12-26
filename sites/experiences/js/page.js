// The catalog on the page: its rows, a link to one offer, and the states while it loads,
// when it is empty and when it fails. The four provider sites have the same copy.

const OFFER_ID = /^[A-Z]{2}(-[A-Z0-9]+)+$/;
const DAYS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** The offer that an address like "./#AL-TAS-BUK" asks for, or null for any other address. */
export function linkedOffer(hash, offers) {
  let id = "";
  try { id = decodeURIComponent(hash.slice(1)); } catch { /* a broken escape names no offer */ }
  return OFFER_ID.test(id) ? { id, known: offers.some((offer) => offer.offer_id === id) } : null;
}

/** 135 is "2 h 15 min". */
export function duration(minutes) {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
}

export function weekdays(days) {
  return days.length === 7 ? "Every day" : days.map((day) => DAYS[day]).join(", ");
}

/** "changes_and_cancellation" is "Changes and cancellation". */
export function label(key) {
  const words = key.replaceAll("_", " ");
  return words[0].toUpperCase() + words.slice(1);
}

function element(tag, text = "", className = "") {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function withNote(className, text, note) {
  const node = element("p", text, className);
  if (note) node.append(element("small", note));
  return node;
}

export class CatalogPage {
  /**
   * @param {string} name The company's name.
   * @param {() => Promise<{data: object}>} load Loads the catalog.
   * @param {(catalog: object) => {title: string, offers: object[]}[]} groups
   * @param {(offer: object) => {lead: string, leadNote: string, lines: string[], basis: string}} row
   */
  constructor({ name, load, groups, row }) {
    Object.assign(this, { name, load, groups, row });
    this.list = document.querySelector("#catalog");
  }

  async start() {
    this.list.setAttribute("aria-busy", "true");
    this.list.replaceChildren(element("p", "Loading the catalog…", "state"));
    try {
      this.show(await this.load());
    } catch (error) {
      console.error("Could not load the catalog", error);
      this.fail();
    }
    this.list.removeAttribute("aria-busy");
  }

  show(catalog) {
    const groups = this.groups(catalog).filter(({ offers }) => offers.length);
    this.offers = groups.flatMap(({ offers }) => offers);
    if (!groups.length) this.list.replaceChildren(element("p", `There are no offers right now. Please check back later.`, "state"));
    else this.list.replaceChildren(...groups.map((group, index) => this.#group(group, index)));
    this.#jump(groups);

    const terms = Object.entries(catalog.data.policy).map(([key, text]) => {
      const pair = element("div");
      pair.append(element("dt", label(key)), element("dd", text));
      return pair;
    });
    document.querySelector("#policy").replaceChildren(...terms);
    document.querySelector("#advice")?.replaceChildren(...catalog.data.advice.map(({ reason }) => element("li", reason)));

    // The rows did not exist when the browser first looked for the address's #offer-id.
    this.openLinked();
    window.addEventListener("hashchange", () => this.openLinked());
  }

  fail() {
    const box = element("div", "", "state");
    box.setAttribute("role", "alert");
    const again = element("button", "Try again");
    again.type = "button";
    again.addEventListener("click", () => this.start());
    box.append(element("p", "The list didn't load. Check your connection and try again."), again);
    this.list.replaceChildren(box);
  }

  /** Mark the offer that the visitor came for and say that it cannot be booked. */
  openLinked() {
    this.list.querySelector(".linked .notice")?.remove();
    this.list.querySelector(".linked")?.classList.remove("linked");
    const note = document.querySelector("#offer-note");
    note.textContent = "";
    const linked = linkedOffer(location.hash, this.offers);
    if (!linked) return;
    if (!linked.known) {
      note.textContent = `We don't have offer ${linked.id} any more. The current ones are below.`;
      document.querySelector("#catalog-heading").scrollIntoView();
      return;
    }
    const row = document.getElementById(linked.id);
    row.classList.add("linked");
    row.prepend(element("p", "This is the offer you opened. It's a demo, so you can't book it.", "notice"));
    row.scrollIntoView({ block: "center" });
    row.focus({ preventScroll: true });
  }

  #jump(groups) {
    const nav = document.querySelector("#jump");
    nav.hidden = groups.length < 2;
    const list = element("ul");
    list.append(...groups.map(({ title }, index) => {
      const link = element("a", title);
      link.href = `#group-${index + 1}`;
      const item = element("li");
      item.append(link);
      return item;
    }));
    nav.replaceChildren(list);
  }

  #group({ title, offers }, index) {
    const section = element("section", "", "group");
    section.id = `group-${index + 1}`;
    section.append(element("h3", title), ...offers.map((offer) => this.#offer(offer)));
    return section;
  }

  #offer(offer) {
    const { lead, leadNote, lines, basis } = this.row(offer);
    const node = element("article", "", "offer");
    node.id = offer.offer_id;
    node.tabIndex = -1;
    const what = element("div", "", "what");
    what.append(
      element("h4", offer.title),
      ...lines.map((line) => element("p", line)),
      element("p", offer.terms),
      element("p", `${offer.data_status} data, updated ${offer.last_updated}. Offer ID ${offer.offer_id}. You can't book it.`, "meta"),
    );
    node.append(withNote("lead", lead, leadNote), what, withNote("price", `${offer.price.amount} ${offer.price.currency}`, basis));
    return node;
  }
}
