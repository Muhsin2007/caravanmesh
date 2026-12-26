# CaravanMesh

![A model of Samarkand, Bukhara and Tashkent with a train and a plane](art/canva/link-card.png)

You write one message about a trip through Uzbekistan. The planner asks four separate travel websites, each only after you agree, and builds a plan for every day. Each site has its own AI assistant, prices and terms, and the planner's code reads every price from the site that sells the offer.

Open it here: https://caravanmesh-planner.pages.dev

We made it for the Cognizant Open Agentic Web Challenge. The four travel companies are fictional, and all 96 offers are demo data. Nothing can be booked.

| Site | What it has | Address |
| --- | --- | --- |
| Planner | the chat, the plan, the budget | https://caravanmesh-planner.pages.dev |
| AirLink | flights | https://caravanmesh-airlink.pages.dev |
| StayLocal | small hotels and guesthouses | https://caravanmesh-staylocal.pages.dev |
| MoveAround | trains, cars, station and airport transfers | https://caravanmesh-movearound.pages.dev |
| Local Experiences | tours, guides, food, workshops | https://caravanmesh-experiences.pages.dev |

## Try it

You do not need an account or a key. Send this in the chat:

> Plan a 5-day trip for two from Tashkent to Samarkand and Bukhara, starting 15 March 2027. Budget USD 1,200. Comfortable hotels, convenient transport, history and authentic local food.

The planner then shows a consent card for each site. Refuse one and see what happens: that site gets no request, and the plan says what is missing.

If the chat shows "Demo replies, no AI model connected", the account that pays for the model has no money, and a script answers in place of the model. The consent cards, the requests between the sites and the price checks are the same. You can also enter your own provider key in the settings.

## How it works

The sites follow the [Open Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) and use its official browser runtime without changes. The planner's agent calls the four partner agents from your browser. A partner answers with offer IDs. The planner's code then looks the IDs up in that partner's public `offers.json`, adds up the cost and checks the times. The model never sets a price.

- [Architecture](docs/architecture.md)
- [Connect your own travel site](docs/connect-your-site.md)
- [Decisions and trade-offs](docs/decisions.md)

## Use it for your own site

Two parts are meant to be reused:

- [`schemas/offer.schema.json`](schemas/offer.schema.json) describes a stay, flight, train, car, transfer or experience, with its price, terms and how sure the price is.
- `sites/staylocal` and the other three partner sites are templates. [The guide](docs/connect-your-site.md) goes from copying one to a published site that a planner can call.

## Run it on your computer

You need Node.js 22 or newer and the official toolkit in a folder next to this repository:

```bash
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
npm run build
npm run serve
```

Open http://127.0.0.1:8080 (this address, not `localhost`). There are no packages to install. A local copy needs your own provider key in the settings, or the proxy described in [decisions.md](docs/decisions.md#free-access-for-the-judges).

| Command | What it does |
| --- | --- |
| `npm test` | runs the tests |
| `npm run build:check` | checks that the generated agent files are up to date |
| `npm run release` | makes the folders to publish, in `dist/production` |

## Folders

| Folder | Content |
| --- | --- |
| `sites/` | the five websites |
| `proxy/` | the Cloudflare Worker that pays for visitors' model calls |
| `schemas/` | the offer format |
| `scripts/` | build, release and Blender scripts |
| `tests/` | tests |
| `art/` | the 3D model's source and pictures |

## License

Apache License 2.0, see [LICENSE](LICENSE). Some parts come from others and keep their own terms:

- `sites/*/runtime/` is the official agentic-web runtime, Apache-2.0.
- Three.js, MIT, in `sites/planner/assets/vendor/three/`.
- Young Serif and Instrument Sans, SIL Open Font License, in `sites/*/assets/fonts/`.
- The photos are from Unsplash, under the Unsplash License. Each site names the photographers.
