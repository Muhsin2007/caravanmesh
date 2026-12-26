// Demo replies for the time when the provider's account is empty. A fixed script stands in
// for the model: it calls the same tools, so consent cards, prices and plans are real, but
// nothing here understands language. The model's name is one that the runtime recognizes as a
// mock. With it each page shows the badge "Demo replies, no AI model connected". The badge is
// the only sign that no model answers, so keep it (nameDemo in every site.js).
// "DEMO_REPLIES" in wrangler.jsonc turns it off.
import { addDays, briefIn, interestsIn, legsIn, levelIn, peopleIn, stopsIn } from "./demo-words.js";

export const DEMO_MODEL = "neuro-san-mock-demo-script";
const EXAMPLE = "Tashkent, Samarkand and Bukhara, 5 days from 15 March, two people, about $1,200";
const OFFER_ID = /\b[A-Z]{2}(?:-[A-Z0-9]+){2,}\b/g;
const PARTNERS = { airlink: /\b(?:flights?|fly|plane)\b/i, staylocal: /\b(?:hotels?|stays?|rooms?)\b/i, movearound: /\b(?:trains?|transport|transfers?|cars?)\b/i, experiences: /\b(?:tours?|experiences?|guides?|food|things to do)\b/i };

const say = (...lines) => ({ content: lines.filter(Boolean).join("\n\n") });
const call = (...calls) => ({ calls });
const bullets = (items) => items.map((item) => `- ${item}`).join("\n");
const short = (date) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const money = ({ amount, currency }) => `${currency} ${amount}`;

/** A tool's answer: the value of a website action, or a partner's text as it is. */
function resultOf({ name, content }) {
  try {
    const data = JSON.parse(content);
    return { name, text: content, data: data?.result ?? null };
  } catch {
    return { name, text: content, data: null };
  }
}

// The planner ---------------------------------------------------------------------------

const othersText = (plan) => plan.other_plans.length > 0 && `Other plans in your trip: ${plan.other_plans.map(({ name, total }) => `${name}, ${total}`).join("; ")}.`;

function planText({ plan, partners_missing: missing = [], rejected_offers: rejected = [] }, partners = []) {
  const left = plan.over_budget_by ? `That is ${plan.over_budget_by} over your budget.` : plan.remaining_budget && `You have ${plan.remaining_budget} left.`;
  const days = Object.entries(plan.days).map(([day, items]) => `**${day}**: ${items.map((item) => item.replace(/ \[[^\]]*\]/, "")).join("; ")}`);
  const links = partners.filter(({ visitor_answer: answer }) => answer !== "declined").map(({ name, link }) => `[${name}](${link})`);
  return say(
    `The "${plan.name}" plan costs ${plan.total} in total. ${left || ""}`.trim(),
    bullets(days),
    plan.problems.length > 0 && `Please check:\n${bullets(plan.problems.map((problem) => problem.replace(/^note: /, "")))}`,
    missing.length > 0 && `Missing from the plan:\n${bullets(missing)}`,
    rejected.length > 0 && `Offers that don't fit this trip: ${rejected.length}.`,
    othersText(plan),
    links.length > 0 && `Sites: ${links.join(", ")}. The offers are demo data, and nothing is booked.`,
  );
}

/** What to do first with a visitor's message, once the state of the trip is known. */
function firstStep(said, state, has) {
  const { plan, partners, today } = state;
  if (/\b(?:clear|delete|start over|forget)\b/i.test(said) && has("website_clear_trip") && state.trip) return call(["website_clear_trip", {}]);
  if (plan && /\b(?:swap|replace|cheaper)\b/i.test(said)) {
    const [removeId, addId] = said.match(OFFER_ID) ?? [];
    if (addId) return call(["website_swap_offer", { remove_id: removeId, add_id: addId }]);
    if (plan.cheaper_swap) return call(["website_swap_offer", { remove_id: plan.cheaper_swap.remove_id, add_id: plan.cheaper_swap.add_id }]);
    return say("To change one item, press Swap next to it in your trip.", othersText(plan));
  }
  if (/\b(?:which|what|who)\b.*\b(?:sites?|partners?)\b/i.test(said)) {
    return say(`I can ask these sites, and only after you agree:\n${bullets(partners.map(({ name, offers, link }) => `[${name}](${link}): ${offers}`))}`);
  }
  const brief = briefIn(said, today);
  if (Object.keys(brief).length) return call(["website_set_trip_brief", brief]);
  if (/\b(?:book|pay|buy|reserve)\b/i.test(said)) return say("I can't book or pay for anything here. The plan links to each site's own page.");
  if (plan) return planText({ plan }, partners);
  return say(`I can only read simple trip requests. For example: "${EXAMPLE}".`);
}

function plannerStep(said, results, has) {
  const last = results.at(-1);
  const state = results.find(({ name }) => name === "website_get_trip_state")?.data;
  if (!last) return call(["website_get_trip_state", {}]);
  if (!state) return say("I couldn't read your trip on this page. Please try again.");
  if (last.name === "website_get_trip_state") return firstStep(said, state, has);

  if (last.name.startsWith("website_") && !last.data?.ok) {
    return say(last.data?.reason ?? (last.name === "website_clear_trip" ? "Nothing was deleted." : "That didn't work, so nothing changed."));
  }
  if (last.name === "website_clear_trip") return say("Your trip draft is deleted.");
  if (last.name === "website_swap_offer") return planText(last.data, state.partners);
  if (last.name === "website_build_itinerary") {
    const answered = new Set(results.map(({ name }) => name));
    return planText(last.data, state.partners.filter(({ tool }) => answered.has(tool)));
  }
  if (last.name === "website_set_trip_brief") {
    const { missing, partner_requests: requests, plan } = last.data;
    if (missing.length) return say(`Please also tell me ${missing.map((each) => each.ask_for).join(", ")}. For example: "${EXAMPLE}".`);
    const details = Object.keys(briefIn(said, state.today));
    if (plan && details.every((field) => field === "budget" || field === "currency")) return planText({ plan }, state.partners);
    const named = Object.keys(PARTNERS).filter((id) => PARTNERS[id].test(said));
    const only = /\bplan\b|\btrip\b/i.test(said) || !named.length ? Object.keys(PARTNERS) : named;
    const asks = Object.entries(requests).filter(([tool]) => has(tool) && only.some((id) => tool.includes(id)));
    if (asks.length) return call(...asks.map(([tool, inquiry]) => [tool, { inquiry }]));
    return say("None of the connected sites covers this trip.");
  }
  // The partners have answered. Only the IDs are taken from their text: the page reads the
  // prices from the sites' own lists.
  const ids = [...new Set(results.filter(({ name }) => !name.startsWith("website_")).flatMap(({ text }) => text.match(OFFER_ID) ?? []))].slice(0, 80);
  if (ids.length) return call(["website_build_itinerary", { offer_ids: ids }]);
  return say("No site gave me an offer, so there is no plan. A site you declined got nothing from us. Send your request again to ask them once more.");
}

// The partners' assistants ----------------------------------------------------------------

const RULES = /\b(?:rules?|polic\w*|baggage|luggage|cancel\w*|refund\w*|child(?:ren)?|check-?in|boarding|wear)\b/i;
const wantsIds = (said) => /\bIDs?\b/.test(said);

const flights = (said, today) => {
  let legs = legsIn(said, today);
  const [place] = stopsIn(said, today);
  if (!legs.length && place && place.city !== "Samarkand") {
    const other = place.city === "Tashkent" ? "Bukhara" : "Tashkent";
    legs = [new RegExp(`from\\s+${place.city}`, "i").test(said) ? { from: place.city, to: other, date: place.from } : { from: other, to: place.city, date: place.from }];
  }
  return { ready: legs.length && legs.every(({ date }) => date), query: { legs: legs.slice(0, 6) }, count: "passengers", most: 20 };
};

const stays = (said, today) => {
  const stops = stopsIn(said, today).slice(0, 6).map(({ city, from, to }) => ({ city, check_in: from, check_out: to ?? (from && addDays(from, 1)) }));
  return { ready: stops.length && stops.every((stop) => stop.check_in), query: { stops }, count: "guests", most: 8 };
};

const transport = (said, today) => {
  const legs = legsIn(said, today).slice(0, 6);
  const transfers = new Map();
  const add = (city, point, date) => { if (!transfers.has(city + point)) transfers.set(city + point, { city, point, date }); };
  const points = ["station", "airport"].filter((point) => legs.length === 0 ? new RegExp(point, "i").test(said) : /\btransfers?\b/i.test(said));
  const places = legs.length ? legs.flatMap(({ from, to, date }) => [{ city: from, from: date }, { city: to, from: date }]) : stopsIn(said, today);
  for (const { city, from } of places) for (const point of points) add(city, point, from);
  const all = [...legs, ...transfers.values()];
  const mode = wantsIds(said) || !legs.length ? null : /\bcar\b/i.test(said) ? "car" : /\btrains?\b/i.test(said) ? "train" : null;
  return {
    ready: all.length && all.every(({ date }) => date),
    query: { ...(legs.length && { legs: legs.map((leg) => ({ ...leg, ...(mode && { mode }) })) }), ...(transfers.size && { transfers: [...transfers.values()].slice(0, 8) }) },
    count: "passengers", most: 20,
  };
};

const experiences = (said, today) => {
  const stops = stopsIn(said, today).slice(0, 6).map(({ city, from, to }) => ({ city, first_day: from, last_day: to ?? from }));
  const interests = [...(/\bguides?\b/i.test(said) ? ["private guide"] : []), ...interestsIn(said)];
  const language = Object.entries({ fr: /\bfrench\b/i, de: /\bgerman\b/i, ru: /\brussian\b/i, uz: /\buzbek\b/i }).find(([, word]) => word.test(said))?.[0];
  return { ready: stops.length && stops.every((stop) => stop.first_day), query: { stops, ...(interests.length && { interests }), ...(language && { language }) }, count: "guests", most: 20 };
};

const SITES = {
  website_search_flights: { rules: "website_get_flight_details", read: flights, level: true, example: "Flights from Bukhara to Tashkent on 19 March 2027 for two people" },
  website_search_stays: { rules: "website_get_stay_policy", read: stays, level: true, example: "Hotels in Samarkand for two people, 16 to 18 March 2027" },
  website_search_transport: { rules: "website_get_transport_details", read: transport, level: true, example: "Trains from Tashkent to Samarkand on 16 March 2027 for two people" },
  website_search_experiences: { rules: "website_get_experience_policy", read: experiences, level: false, example: "Food experiences for two people in Bukhara on 18 March 2027" },
};

const LANGUAGES = new Intl.DisplayNames("en", { type: "language" });

function offerLine(offer) {
  const starts = offer.slots?.map(({ date, starts: times }) => `${short(date)} ${times.join(", ")}`).join("; ");
  const when = offer.departure ? `${offer.departure}-${offer.arrival}` : offer.room ?? starts;
  const languages = offer.offer_id?.startsWith("LE-") && offer.languages?.length && `in ${offer.languages.map((code) => LANGUAGES.of(code)).join(", ")}`;
  return [`**${offer.title}**`, when, languages, `${money(offer.total)} in total`, `[${offer.offer_id}](${offer.link})`].filter(Boolean).join(", ");
}

function offersText(data, said) {
  const groups = [...(data.legs ?? []), ...(data.stops ?? []), ...(data.transfers ?? [])].map((group) => {
    const place = group.city ? [group.city, group.point].filter(Boolean).join(" ") : `${group.from} to ${group.to}`;
    const from = group.date ?? group.check_in ?? group.first_day;
    const to = group.check_out ?? group.last_day;
    const head = `${place}, ${short(from)}${to && to !== from ? ` to ${short(to)}` : ""}`;
    if (!group.offers?.length) return `${head}: ${group.reason ?? "nothing fits."}`;
    if (wantsIds(said)) return `${head}: ${group.offers.map(({ offer_id: id, title }) => `${id} (${title})`).join(", ")}`;
    return `${head}\n${bullets(group.offers.map(offerLine))}`;
  });
  const people = data.passengers ?? data.guests;
  return say(...groups, wantsIds(said) ? null : `Prices are for ${people} ${people === 1 ? "person" : "people"}. These are demo offers, and nothing can be booked here.`);
}

function siteStep(said, results, search, site, today) {
  const last = results.at(-1);
  if (last && !last.data?.ok) return say(last.data?.reason ?? `I couldn't read this site's list. For example, ask: "${site.example}".`);
  if (last?.name === site.rules) {
    const rules = Object.entries(last.data.rules ?? last.data).filter(([name, value]) => typeof value === "string" && !["today", "data_status", "valid_from", "valid_to"].includes(name));
    return say(`The rules on this site:\n${bullets(rules.map(([name, value]) => `**${name.replaceAll("_", " ")}**: ${value}`))}`);
  }
  if (last) return offersText(last.data, said);

  const { ready, query, count, most } = site.read(said, today);
  if (!ready) {
    if (RULES.test(said)) return call([site.rules, {}]);
    const booking = /\b(?:book|buy|pay|reserve)\b/i.test(said) && "I can't book or sell anything here.";
    return say(booking, `Please tell me the city and the date. For example: "${site.example}".`);
  }
  const people = peopleIn(said) ?? 1;
  if (people > most) return say(`This site takes at most ${most} people at a time.`);
  const level = site.level && levelIn(said);
  return call([search, { ...query, [count]: people, ...(level && { level }) }]);
}

/** The script's next step for a checked request: tool calls, or a text for the visitor. */
export function demoStep({ messages, tools = [] }, today = new Date().toISOString().slice(0, 10)) {
  const names = tools.map((tool) => tool.function.name);
  const asked = messages.findLastIndex(({ role }) => role === "user");
  const said = messages[asked]?.content ?? "";
  const results = messages.slice(asked + 1).filter(({ role }) => role === "tool").map(resultOf);
  if (names.includes("website_get_trip_state")) return plannerStep(said, results, (name) => names.includes(name));
  const search = names.find((name) => Object.hasOwn(SITES, name));
  return search ? siteStep(said, results, search, SITES[search], today) : say("I can't help with this here.");
}

/** The step as the stream that the runtime reads from a provider. */
export function demoReply(body) {
  const { content, calls } = demoStep(body);
  const delta = calls
    ? { tool_calls: calls.map(([name, args], index) => ({ index, id: `demo-${crypto.randomUUID()}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) }
    : { content };
  const chunk = (part, reason) => `data: ${JSON.stringify({ object: "chat.completion.chunk", model: DEMO_MODEL, choices: [{ index: 0, delta: part, finish_reason: reason }] })}\n\n`;
  return new Response(`${chunk({ role: "assistant", ...delta }, null)}${chunk({}, calls ? "tool_calls" : "stop")}data: [DONE]\n\n`, {
    headers: { "Content-Type": "text/event-stream" },
  });
}
