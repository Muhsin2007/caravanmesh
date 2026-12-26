# Architecture

CaravanMesh is five websites on five origins. One plans the trip. The other four are travel companies (fictional, with demo catalogs), and each has its own assistant and its own price list. The sites share no database and no application server. The planner's agent calls the others from the visitor's browser, over the Open Agentic Web MVP Profile 0.3.

```mermaid
flowchart LR
  V[Visitor] --> P[Planner<br>caravanmesh-planner.pages.dev]
  P -- "consent card, then request" --> A[AirLink<br>flights]
  P -- "consent card, then request" --> S[StayLocal<br>hotels]
  P -- "consent card, then request" --> M[MoveAround<br>trains, cars, transfers]
  P -- "consent card, then request" --> E[Local Experiences<br>tours and food]
  A -- "offer IDs" --> P
  S -- "offer IDs" --> P
  M -- "offer IDs" --> P
  E -- "offer IDs" --> P
  P -- "offers.json, read by code" --> C[Checked plan]
```

## One request, step by step

1. The visitor writes a request in the chat. The planner's agent stores it as a trip brief: cities, dates, people, budget, comfort, interests.
2. `sites/planner/js/brief.js` writes one request for each partner. Each has every city and date that partner needs, fits in the 140 characters that a consent card shows, and names nobody.
3. The runtime opens a consent card for each partner, with the site and the text. A site that was declined gets no request at all, not even for its public files.
4. The partner's agent runs in the visitor's browser with the partner's own instructions. It searches the partner's catalog through that site's action bridge and answers with offer IDs.
5. The planner's agent passes the IDs to `build_itinerary`. `js/catalog.js` then downloads the `offers.json` of each allowed partner and looks the IDs up there. Prices, times, terms and links come from that file, never from the text of a reply.
6. `js/composer.js` builds up to three plans, and `js/schedule.js` checks each day for overlaps and short connections. This part is ordinary code without a model.
7. The page shows the days, the budget, the reason for each choice and a link to the offer on the partner's site. Nothing is booked or paid for.

## Who is trusted with what

| Part | May do | May not do |
| --- | --- | --- |
| The model | choose partners, pass on offer IDs, explain the plan | set a price, a time or a total |
| A partner's reply | name offer IDs, say why there are none | call the planner's actions or another partner |
| A partner's `offers.json` | give prices, times and terms | link outside its own origin; every field is checked and copied one by one |
| The planner's code | read prices, build and check plans | contact a site the visitor did not allow |

A command hidden in a partner's reply is shown as text at most. `tests/partners.test.mjs` tries one with an assistant that obeys it: the trip is not deleted, the price does not change and no other site is reached.

## Limits

The runtime allows 4 partner calls (one for each partner), 24 agent calls and 90 seconds for one message. The planner adds a limit of 8 seconds for each request to a partner site, because a site that accepts a connection and then sends nothing would otherwise hold the whole message.

When a site does not answer, the plan is made from the others and names the gap. The full table of failures is in [decisions.md](decisions.md#when-something-fails).

## The model

The sites call an OpenAI-compatible provider. There are two ways:

- Without a key, the call goes through a small Cloudflare Worker in `proxy/`, which holds the site's key. It accepts requests from the five sites, allows one model, and limits a visitor to 300 calls a day and all visitors together to 1,500. It keeps counts and no messages.
- With the visitor's own key, the browser calls the provider directly and the Worker sees nothing.

If the provider account has no money, or no key is set, a script in the Worker (`proxy/demo.js`) answers instead of a model. It uses the same tools, consent cards and offers, and the badge above the chat says "Demo replies, no AI model connected".

## The page

The sites are plain HTML, CSS and ES modules, without a framework or a bundler. `runtime/` in each site is an unchanged copy of the official runtime.

The Trip section has a 3D map made with Three.js. We built its model in Blender with the scripts in `scripts/`. It changes on real events: a consent answer, a partner's reply, a finished plan. If the browser has no WebGL 2 or the visitor asks for less motion, an SVG map shows the same states. The catalogs, prices and links work without the map and without the assistant.

## Security

- Every site has a strict Content-Security-Policy: no inline scripts, no `eval`, no scripts from other domains, and a fixed list of addresses to connect to.
- Text from catalogs and partners is written with `textContent`.
- There are no analytics. The draft of a trip stays in the browser's `localStorage` and has no names or contacts.
- The only irreversible action is deleting the draft, and it opens a dialog first.

More reasons and trade-offs are in [decisions.md](decisions.md).
