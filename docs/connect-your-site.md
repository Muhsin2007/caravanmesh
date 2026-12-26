# Connect your travel site

This is for someone who runs a small hotel, a guide service, a transfer company or anything else a traveller books. You publish one file with your offers and a small assistant next to it. Any planner that follows the Open Agentic Web can then ask your site, after its visitor agrees. You keep your site, your prices and your booking page.

You need Node.js 22 or newer, a text editor and a place for static files. You do not need a server or a database.

We tried these steps on 27 December 2026 with a made-up two-room hotel on a local server: the catalog passed the schema, the build and the partner check passed, and a copy of our planner accepted its offers. We did not try them with a real company.

## 1. Copy a site that sells the same kind of thing

| You offer | Start from |
| --- | --- |
| rooms | `sites/staylocal` |
| flights | `sites/airlink` |
| trains, cars, transfers | `sites/movearound` |
| tours, guides, food, workshops | `sites/experiences` |

Put [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) next to this repository. The commands below are for a hotel copied to `my-hotel`, one folder below this repository's root, in a Unix shell such as Git Bash.

```bash
cp -r sites/staylocal my-hotel
cd my-hotel
mv caravanmesh_staylocal.hocon my_hotel.hocon
rm caravanmesh_staylocal.network.json
grep -rl caravanmesh_staylocal . --exclude-dir=runtime | xargs sed -i 's/caravanmesh_staylocal/my_hotel/g'
```

The network's name, here `my_hotel`, is the last part of your agent's address. Leave `runtime/` as it is.

## 2. Write your offers

Replace the contents of `offers.json`. The rules are in [`schemas/offer.schema.json`](../schemas/offer.schema.json). One room looks like this:

```json
{
  "offer_id": "MH-GARDEN-DBL",
  "provider": "my_hotel",
  "category": "stay",
  "title": "Garden room",
  "room": "Double room",
  "city": "Samarkand",
  "level": "mid-range",
  "price": { "amount": 62, "currency": "USD", "basis": "per_room_per_night" },
  "max_guests": 2,
  "check_in_from": "14:00",
  "check_out_until": "12:00",
  "languages": ["en", "uz"],
  "tags": ["quiet courtyard"],
  "terms": "Free cancellation up to 48 hours before check-in.",
  "source_url": "./#MH-GARDEN-DBL",
  "last_updated": "2026-12-27",
  "data_status": "UNVERIFIED"
}
```

- `provider` is the same as `provider.id` at the top of the file: small letters, digits and `_`.
- `offer_id` has capital letters, digits and hyphens. Keep it when the price changes.
- `source_url` must stay on your own site. A planner drops an offer that links elsewhere.
- `data_status` says how sure the price is. `DEMO` is for made-up data. Our planner ranks `UNVERIFIED` offers last and shows a warning, so use `LIVE_RESULT` when the file really comes from your booking system.
- Update `last_updated` when you check a price. After 180 days our planner warns about it.

Check the file from the repository's root:

```bash
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { schemaProblems } from "./tests/schema.mjs";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
console.log(schemaProblems(read("schemas/offer.schema.json"), read("my-hotel/offers.json")).join("\n") || "OK");'
```

## 3. Make the texts yours

- `my_hotel.hocon`: the description, the sample questions and the assistant's instructions. Say what you sell and what you do not.
- `index.html` and `404.html`: name, text, pictures. The demo notices and the photo belong to our fictional company, so replace them.
- `js/stay-catalog.js`: the name in the messages, and `data_status: "DEMO"`, which is there twice.
- `agent-manifest.json`: `brand` and the description.

`bridge/bridge-actions.js` lists what other sites may call. The two reads there return only what your public page shows, and they are open to every site. If you add an action that books or changes something, do not share it this way: read section 5 of the [specification](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) first.

## 4. Build and check

```bash
SKILL=../../agentic-web/skills/agentify-website
node $SKILL/scripts/build_network.mjs my_hotel.hocon --manifest agent-manifest.json
node $SKILL/scripts/serve_site.mjs . --port 8090
```

In a second terminal, in the same folder, ask whether a planner could call you:

```bash
SKILL=../../agentic-web/skills/agentify-website
node $SKILL/scripts/check_partner.mjs http://127.0.0.1:8090/my_hotel --origin https://caravanmesh-planner.pages.dev
```

The last line should start with `OK`. Run the build again after every change to the `.hocon` file or the manifest, and never edit `my_hotel.network.json` by hand.

## 5. Publish

Upload the folder to any static host with HTTPS. Other sites read these files from the visitor's browser, so they need the header `Access-Control-Allow-Origin: *`:

`agent-manifest.json`, `my_hotel.network.json`, `links.json`, `agent-mcp.json`, `offers.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`

On Cloudflare Pages this goes in a file called `_headers`. If you add your site to `config/sites.json` and put the folder in `sites/`, `npm run release` writes that file for you, with a Content-Security-Policy. Then run the official check on the published address:

```bash
node ../../agentic-web/conformance/check_site.mjs https://your-site.example/
```

## 6. Get into a planner

Send the planner's owner your address, such as `https://your-site.example/my_hotel`. A planner has a closed list on purpose: its visitors should know which sites may be asked.

If you run your own copy of our planner, replacing one provider with another of the same kind changes these files:

| File | What to change |
| --- | --- |
| `config/sites.json` | the site's name and addresses |
| `sites/planner/js/providers.js` | id, name, cities, link, network name |
| `sites/planner/agent-manifest.json` | `allowed_peers` |
| `sites/planner/caravanmesh_planner.hocon` | `link_labels`, `tools` and the name in the instructions |
| `sites/planner/js/brief.js` | the id in `partnerRequests` |

Then run `npm run build` and search `sites/planner` for the old id: the icons, pictures and the map use it too.

The runtime allows four partner calls in one message. With a fifth partner in the list, one of them has to wait for the visitor's next message.
