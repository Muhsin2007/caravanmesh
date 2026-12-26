# Decisions

## Source of truth

- Official repository: `cognizant-ai-labs/agentic-web`, commit `287d599e180256b79786e30e5a435ef6de88050e` (2026-12-23). It wins over the project brief on technical matters.
- **MVP Profile 0.3.** Profile 0.2 was in force when submissions opened on 11 November 2026; 0.3 followed on 18 November. The repository's FAQ accepts both and says they differ only in fixed links and typos, and the diff confirms it. A site that meets 0.3 meets 0.2.
- Protocol names come from the reference runtime: `nsdeploy-agent-mcp/v1` and `nsdeploy-link/v1`.
- `runtime/` in each site is an unchanged copy. `*.network.json`, `agent-mcp.json`, `.well-known/` and the bridge page and manifest are build output, never edited by hand.

## Constraints found in the code

| Constraint | Where | What it means here |
| --- | --- | --- |
| 4 partner calls per message, 1 per partner, 24 agent calls, 90 s | `runtime/engine.js` | One request to a provider covers every city and date. The clock stops while a consent card is open. |
| The consent card shows the first 140 characters of a request | official network template | Requests stay under 140 characters, without names or contacts. |
| A partner runs on the visitor's key and model | `runtime/engine.js` | Partner calls cost the visitor tokens. A partner cannot change the router. |
| The consent callback gets the partner's host, not its full origin | `runtime/engine.js` | `js/trip.js` maps the host to an origin through our own provider list. |
| "Always allow" lasts until the page reloads | `runtime/engine.js` | Every new visit asks again. |
| `http` partners work only on `localhost`, `127.0.0.1` and `[::1]` | official build and check scripts | Local sites use these hosts, each with its own port, so each is its own origin. |
| The saved AI key is mirrored to a cookie shared by all ports of one local host | `runtime/byok.js` | Local only. In production each site has its own domain. |
| The local server sends CORS headers for agent files only | `serve_site.mjs` | `offers.json` needs its own header: `_headers` sets it in production; `npm run preview` sends it locally. |

## Differences from the brief

- **Writes run without a question.** Spec 3.1 asks for a dialog before a write, but the reference runtime opens one only for `irreversible` actions. The planner's writes therefore change only the draft in this browser, and the page has an Undo button. `clear_trip` is irreversible and opens this page's own dialog.
- **One agent per site for now.** Spec section 6 describes a two-agent network. The official check reports this as information and passes a single agent. The planner and the provider together already form a two-agent path.
- **`trip_composer` is not an agent.** Building and checking a plan is plain code (`js/composer.js`), so the same offers always give the same plan.

## Choices

- All site addresses live in `config/sites.json`. Files that must repeat one (manifest, network, `js/providers.js`) are compared with it in `tests/planner.test.mjs`.
- On each provider site the page, the assistant and the bridge share one set of actions (`js/*-actions.js`), so partners and visitors get the same answers.
- Each provider has two reads. They are open to every site (`callerOrigins: ["*"]`), because they return only what the public page shows.
- StayLocal's search ranks the smallest room that fits first, then the requested level, then the price. An unknown city gets a reason and does not hide the other cities.
- All four catalogs follow `schemas/offer.schema.json`. `tests/schema.mjs` checks the keywords that the schema uses and fails on any other, so the project needs no package for it.
- AirLink flies only between Tashkent and Bukhara. For Tashkent to Samarkand and Samarkand to Bukhara it returns no flight and says why the train is better (`advice` in its `offers.json`).
- MoveAround takes legs between cities and transfers inside a city in one call. A car's price is for the vehicle, a train's is for one person; each result also has the total for the party.
- Local Experiences takes one offer for each interest in turn, so "history, food" does not return three walks. Start times come from a weekly schedule: they do not mean that places are free.
- For a whole trip the planner calls all four partners in one step. The runtime then asks for consent one card at a time, and runs each partner as soon as the visitor allows it.
- `js/brief.js` writes the request for each partner from the trip: every city and date, under 140 characters, no names. `get_trip_state` and `set_trip_brief` return it.

## The itinerary

- **The model passes only offer IDs.** `js/catalog.js` reads prices, times and links from the partner's own `offers.json`, checks each field and accepts a link only to that partner's site. An ID that is not in the list of a site the visitor allowed is rejected with a reason.
- The planner requests a partner's `offers.json` only after the visitor allowed that partner on the card. After a refusal nothing is sent there, and the plan names the gap.
- `js/schedule.js` allows 45 minutes before a train, 120 before a flight and 30 inside a city, then checks the finished timeline again. Early arrival before check-in becomes a luggage note.
- Scores use fixed weights (`PROFILES` in `js/composer.js`). In the balanced plan one level of comfort counts for more than the whole price range, so a low price alone does not replace the hotel level the visitor asked for. "Why this" is written from the same scores.
- Up to three plans. "Cheaper" appears only if it costs less than "Balanced", "More comfortable" only if its offers are of a higher level.
- A total never mixes currencies. Another currency is added only with a rate and its date; the project has no source of rates, so today it is shown apart.
- An offer that is `UNVERIFIED`, claims `BOOKING_CONFIRMED`, or is older than 180 days ranks below every other and carries a warning.
- Text in an offer is copied, never interpreted. A test puts commands into titles and terms and gets the same plan.
- The draft in `localStorage` holds the trip, the received offers and the swaps. Plans are computed from them again on every load. It holds no names or contacts.

## The planner page

- What the page and the picture show comes from three sources only: the runtime's trace events, the visitor's answers on the consent cards, and the result of `js/composer.js`. No timer imitates work.
- `js/agent-activity.js` turns the events into the state of each site and into the log. The log shows the requests that were sent. It keeps no reply text and no error text.
- `js/scene-model.js` turns a trip into plain data for the picture. `js/route-map.js` draws it in SVG and has the same five functions as the 3D scene: `setAgentState`, `setPlan`, `focusDay`, `setQuality`, `dispose`. The SVG is the fallback. The picture is `aria-hidden`; the text next to it says the same.
- There is one message field, the runtime's. The trip form only prepares a request in it, and the visitor sends it. The page changes the label of the runtime's send button to "Plan my trip" while there is no trip.
- Notes are advice, so they are folded under "Good to know" above the days. Problems and missing parts are always open. The checks under the budget list all of them.
- "Save this plan" keeps one copy in `localStorage` (`caravanmesh.saved.v1`) next to the draft. "Delete the draft" removes both.
- Page texts are in `i18n/en.json`. The messages of the checks and of the trip form stay in `composer.js`, `schedule.js` and `brief.js`, because the assistant reads the same sentences.
- Fonts are local files under the SIL Open Font License (`assets/fonts`), so the page policy has `font-src 'self'`.
- `theme.primary` in the manifest is the page's cobalt, `#12357A`.
- The look follows the examples that the project owner chose: a picture over the whole first screen, a plain heading on it, few quiet controls and much empty space. This replaces the place of the 3D scene in the brief: the first screen is a picture, and the live 3D map is in the Trip section next to the plan (the owner's choice, 2026-12-26).
- The third version of the look (2026-12-26) removes what made the pages look generated: a thin heading across the screen, slogans, three notes in a row, identical cards, pill buttons with arrows, big soft shadows and a line of filler under each heading. Headings are Young Serif at a size a person would set, text and lines are neutral greys, corners are small, and each section has the layout its content needs.
- Page texts say what the site does in everyday words: who asks whom, about what, and what the visitor gets. No slogans, no lists of three for effect, no dashes in place of a full stop.
- The backgrounds (the first screen, the caravan, the Registan at night, the three cities, the provider cards and scenes) are renders of the same model with Cycles. `scripts/caravan/backdrops.py` makes them inside Blender and `scripts/caravan/pictures.py` turns them into WebP, each under 200 KB.
- Photos of the real places stand next to the renders and replace none of them (the owner's choice, 2026-12-26): four under the city cards of the planner, one for each city in the plan, and one on each provider site above the company. They come from Unsplash under the Unsplash License, cropped and saved as WebP under 200 KB, with the photographers named in the planner's footer and on the photo of each provider site:
  - planner: Registan `JRpE5XBwlg0`, Tilya-Kori `0-HrnkWTYYI`, Kalyan `v9ZBig1I_j4`, Chorsu `0wIGn9TojCU`
  - AirLink `KB9r_hTzyeQ`, StayLocal `cKBg2lao-k8`, MoveAround `n1C6-Ojrz80`, Local Experiences `P0fElPeUd0M` (each at `https://unsplash.com/photos/<id>`)
- The AI model settings are made by the runtime and stay complete: the key field, the Connect buttons, the links to providers and the advanced settings. `assistant.css` only lays them out more quietly and hides text that is said twice. The greeting of the assistant repeats the setup text, so it is hidden until the first message.

## The 3D model

The planner shows the model in the Trip section (see "The 3D picture on the page"). Each provider site shows one picture of its own object (see "The provider pages").

- `scripts/caravan_scene.py` builds the whole model inside Blender 5.x from the parts in `scripts/caravan/`: `build(project)` returns the scene and the parts. `stage.shoot` renders a view, `stage.mood` sets day or dusk, `stage.portraits` renders the provider objects, `export.write` writes `sites/planner/assets/caravan.glb`. Then `python -B scripts/caravan/pictures.py` makes the WebP files. `art/caravan.blend` is the result; change the scripts, not the file.
- Everything is drawn by these scripts. No downloaded model, texture or logo is used.
- East is +X and north is +Y, as on a map: Tashkent is on the right, Bukhara on the left. The left third of the first screen stays empty for the title and the request.
- One object per thing the site moves: `base`, `road`, `rail`, `tashkent`, `samarkand`, `bukhara`, `windows_*`, `caravan`, `train`, `plane`, `lantern`. The brief names no object for Local Experiences, so `guide` (a guide with a lantern) is added.
- `caravan.glb` has 47,388 triangles (limit 80,000), 21 draw calls (limit 40) and 1.38 MB (limit 3 MB), without Draco or Meshopt. `tests/model.test.mjs` checks the limits, the names and the pictures of the first screen.
- All ornament and plain colours are in one 1024-pixel texture, `art/atlas.png`, inside the file. Soft shadows between shapes are vertex colours, so they cost nothing on a phone.
- The windows of each city have their own material, exported lit. The site turns them off with `emissiveIntensity = 0`.
- `road` and `rail` carry their centre line as `extras.path` (x, y, z, x, y, z, ... in glTF axes). `caravan` and `train` carry `extras.shares`: the place of each child on that line.
- The first screen has `hero.webp` (2000 px) and, for narrow screens, `hero-tall.webp` (1000 px).

## The 3D picture on the page

- Three.js 0.188.0 is a local copy in `sites/planner/assets/vendor/three/` with its MIT license. `three.core.js` and `three.module.js` are the files from npm. In `GLTFLoader.js`, `BufferGeometryUtils.js` and `SkeletonUtils.js` only the five import lines are changed, to relative addresses, so no import map is needed. To update, copy the files again and change the same lines.
- `js/picture.js` decides what is shown. After the page has loaded and is idle, it imports `js/scene.js` and the model. Without WebGL 2, with reduced motion, after a loading error or a lost WebGL context, the SVG map stays, with the same states. `data-view` on `#scene-trip` says which one is on: `drawn` or `model`.
- `js/scene.js` knows nothing of the runtime, the trip or the model. `js/scene-line.js` holds the arithmetic of the road and the rail, to keep both files under 500 lines.
- One WebGL renderer draws the view and copies it into a 2D canvas. It draws only while something changes, and stops when the picture is off the screen or the tab is hidden. `devicePixelRatio` is at most 1.75; a weak phone gets the low level, without shadows.
- A problem on a road changes its colour and its pattern (stripes for a conflict), so colour is not the only sign.
- "Turn left" and "Turn right" do the same as dragging. They are shown only with the live model.
- The policy has `img-src 'self' blob: data:` only for a site with `assets/caravan.glb`, the planner. The texture inside the file needs it.

## When something fails

Tests: `tests/trip.test.mjs`, `tests/partners.test.mjs`, `tests/composer.test.mjs`. The partner replies in them are scripted, because no trip has been planned with a real model yet.

| Failure | What happens |
| --- | --- |
| A site's assistant does not load, or sends nothing for 8 seconds | The card says "Didn't answer". The plan uses the other sites and names the gap. |
| A price list is late, broken or too large | The same gap in the plan. With no plan at all, the trip section names the sites that gave no prices. |
| The visitor declines a site | That site gets no request, not even for its manifest or prices. |
| An empty reply | Counts as no answer. |
| Over budget | The plan stays, with the exact amount over. |
| Two items overlap, or there is too little time between them | Marked as a problem in the plan and in the checks. |
| An unknown offer ID | Left out, and the assistant is told why. |
| A command in a partner's reply or offer | Shown as plain text at most. Even an assistant that obeys it cannot delete the trip without the visitor's click, change a price or ask a declined site. |
| An old price | A note says how many days ago it was updated. |
| Another currency | The price is shown but not added to the total. There are no exchange rates. |
| Missing trip details | The assistant is told what to ask for. |
| No key, or a wrong one | The page works without the assistant and points to the settings. |
| The model does not answer in 90 seconds | The runtime stops the message. The trip so far stays. |

The runtime loads a partner's public files without a time limit, and its 90 seconds do not stop such a request: in the browser, a site that accepted the connection and sent nothing held the message for longer. The runtime must stay unmodified, so `limitPartners` in `js/catalog.js` wraps the page's `fetch` and gives requests to the four partner sites 8 seconds.

## The provider pages

- Each provider has its own origin, so shared files are copied, not linked: `styles.css`, `assistant.css` and `js/page.js` must stay identical in the four folders. `tests/provider-pages.test.mjs` fails if one differs. Change all four together.
- `look.css` holds what is different: colours, title weight, sizes, the place of the picture and the layout of the catalog. AirLink has a ruled list, StayLocal cards, MoveAround a striped timetable, Local Experiences two columns. AirLink is cobalt, StayLocal night blue, MoveAround deep turquoise, Local Experiences turquoise. `theme.primary` in the manifest is the accent that is readable on white, so for Local Experiences it is cobalt.
- One picture element per site, `assets/object.webp`, a render of that site's object, and one background, `assets/scene.webp`, behind the first screen and the 404 page. No Three.js.
- While an offer from the address is marked, the first screen is not a scroll anchor (`overflow-anchor`). Otherwise the settings that open above the catalog would push the offer off the screen.
- The catalog is on the page without the assistant. It has its own states for loading, for an empty catalog and for an error with "Try again".
- `#<offer id>` in the address opens the page at that offer and marks it. The links in the planner's plan use this.

## Canva graphics

- One Canva design holds all five pictures. It is not shared publicly.
- Pages and files in `art/canva/`: 1 `video-intro.png` (1920x1080), 2 `video-end.png` (1920x1080), 3 `devpost-cover.png` (1500x1000, 3:2), 4 `link-card.png` (1200x630), 5 `architecture.png` (1500x1000).
- `sites/planner/assets/link-card.jpg` is page 4 saved as JPEG (1200x630, 134 KB). The planner page names it in its `og:image` and `twitter:card` tags; the release script swaps the local address for the published one.
- To update one: edit the page in Canva, download that page as PNG at size 1x and replace the file.
- The pictures are our own Blender renders. The rest is text, rectangles and lines, so no paid element is used. There are no logos of other companies.
- Canva has neither Young Serif nor Instrument Sans. The pictures use Yeseva One and DM Sans instead, so their headings differ a little from the site.

## Publishing

- `npm run release` makes `dist/production/<site>`: a copy with the pages.dev addresses, rebuilt by the official script, plus `_headers`. It stops if a local address is left. The sources in `sites/` keep the local addresses.
- `npm run release:local` and `npm run preview` serve the same headers here, with Cloudflare's rules for joining headers, `.html` redirects and `404.html`.
- The page policy has no `unsafe-inline` or `unsafe-eval`. The styles that the runtime writes into the page are allowed by hash, computed from the runtime at release time.
- `connect-src` lists the AI providers in the settings panel (`llm_origins` in `config/sites.json`). **A custom provider URL is therefore blocked**, although the panel lets a visitor type one.
- Only the page has `frame-ancestors 'none'`. The bridge has none, because partner sites must frame it.
- Each site has a `404.html`. Without one, Cloudflare answers a missing file with the home page and status 200.
- All five sites have been on Cloudflare Pages since 2026-12-24, one project per site. The version with stages 4 to 7 has been published since 2026-12-26, and the badge for demo replies since 2026-12-27, and every published file was compared with the local build. Publish the providers first and the planner last. To publish a new version: `npm run release`, then `wrangler pages deploy dist/production/<site> --project-name caravanmesh-<site> --branch main` for each site.
- A new project is created with `wrangler pages project create caravanmesh-<site> --production-branch main --force`. When an AI agent runs wrangler 4.177, it tries to make a Workers project unless `--force` is given.

## Free access for the judges

The Worker in `proxy/` pays for visitors' model calls, as "Paying for visitors' model calls" in the official skill describes. It has been on Cloudflare since 2026-12-26, at the address in `proxy.production` in `config/sites.json`. The sites must not be published with that address before the proxy has its key: without one it answers 503.

- **Who may call it.** The five addresses in `config/sites.json`, by `Origin`. A program can fake that header, so the limits below are the real protection.
- **What it sends.** A request written again from known fields: one model, streaming, at most 4,096 tokens in an answer. The browser's headers, including any `Authorization`, are dropped.
- **Limits.** 150 KB for a request. 300 calls a day for one visitor and 1,500 for everybody, both until midnight UTC. A trip takes about 20 calls. A visitor is one IPv4 address or one IPv6 /64, so judges behind one office address share the 300. The numbers are in `proxy/wrangler.jsonc`.
- **Money.** At OpenRouter's price for this model on 2026-12-26 ($0.15 and $0.47 for a million tokens), a day with 1,500 calls of the usual size (about 15 KB) costs about $1 to $3, and a day of the largest requests about $15. The hard limit is the spending cap on the key itself, at the provider.
- **What it keeps.** Counts for the current day, under a hash of the address. The random value in the hash is deleted with the counts when the next day starts. The log has the provider's status when it refuses, and nothing else.
- **Refusals.** Plain text that the chat shows as it is, with the way out: add your own key. The provider's own error text is never passed on.
- **Demo replies.** While the provider refuses the key or the account cannot pay (401, 402, 403), or no key is set, a script in `proxy/demo.js` answers instead. It is no AI model. The badge above the chat says "Demo replies, no AI model connected", and it is the only sign of this in the chat, so it must stay. In the developer log the model name contains `neuro-san-mock`. The script reads simple English requests with regular expressions, and uses the same tools, consent cards and offers as a model would. A paid account takes over by itself. To switch the script off, set `DEMO_REPLIES` to `off` in `proxy/wrangler.jsonc` and deploy the proxy. A pass in the official check while the script answers says nothing about a real model.
- **The visitor's own key.** Still works, and goes to `byok_router`, never to the proxy.
- The counter is a Durable Object with SQLite storage, which Cloudflare's free plan includes. It counts before the call, so a call that fails also counts.

To try it here: put `PROVIDER_KEY=...` in `proxy/.dev.vars` (ignored by git), then run `npm run proxy`, `node scripts/release.mjs --local --proxy` and `npm run preview`.

To publish it:

1. At the provider, create a key only for this and set a spending cap on it. The key must be from Otari's EU region (it starts with `otk_v1_eu_`), because `PROVIDER_URL` is the EU address. Each region refuses the other's keys.
2. `wrangler deploy --config proxy/wrangler.jsonc`. It prints the address. Without a key the proxy answers that the free assistant isn't available.
3. `wrangler secret put PROVIDER_KEY --config proxy/wrangler.jsonc`, in your own terminal. Wrangler asks for the key.
4. Put the address, without a path, in `proxy.production`. Run `npm test` and `npm run release`, then publish the five sites.
5. On each site the first line of the settings says "paid for by this site, no key needed", and the chat answers without a key. Run `check_site.mjs` on the published address.

To go back to visitors' keys, empty `proxy.production` and publish the sites again. Keep the proxy and the key working until 18 January 2027, 17:00 PST.

Checked on 2026-12-26 in Cloudflare's local simulator with a stand-in for the provider: a plan with a partner, all refusals, and a visitor who leaves early (the provider's reply is stopped). The official check passes the planner and Local Experiences without a key when the page and the proxy share one address. It refuses other local addresses, so for the rest it has to be repeated after publishing.

## Left for later stages

| Item | Stage |
| --- | --- |
| Money on the Otari account behind the proxy | the key is set, but on 2026-12-26 Otari answered 402 (payment required). Until the account can pay, visitors get the demo replies |
| A whole trip with a real model (so far: one short request, answered; Otari named the model `openai/gpt-oss-120b`, although the proxy asks for `alibaba/qwen3.8-flash`) | needs money on the account |
