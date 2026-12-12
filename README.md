# Startup Wrapped

Your startup's year, wrapped. Enter a website and get five shareable cards built from live public
web data: what you shipped this year, the words your site uses most, what ChatGPT says when
a buyer asks for your category, who wrote about you, and a kind-hearted roast. Plus an image sized for
X, LinkedIn and stories.

Built on the [Olostep](https://www.olostep.com) web data API. Open source (MIT), so you can run your
own copy or lift the parts you need.

**Live demo:** [olostep-startup-wrapped.vercel.app](https://olostep-startup-wrapped.vercel.app) · **Docs:** [docs.olostep.com](https://docs.olostep.com)

| Landing                                          | A card                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| ![Landing page](docs/images/landing-desktop.png) | ![The "How AI sees you" card on a phone](docs/images/ai-card-phone.png) |

## How it works

```mermaid
flowchart LR
  U[Founder enters a URL] --> V[Validate URL<br/>SSRF checks, blocklist]
  V --> C{Fresh Wrapped<br/>for this domain?}
  C -- yes --> R[Result page /w/slug]
  C -- no --> L[Limits: per IP,<br/>daily cap, lock]
  L --> J[Background job]
  J --> H[Homepage<br/>/v1/scrapes]
  H --> P[Profile<br/>Claude]
  J --> D[Site map + sitemaps<br/>/v1/maps, /v1/scrapes]
  P --> K[Crawl<br/>/v1/crawls + /v1/retrieve]
  P --> A[AI engines<br/>/v1/scrapes + parser]
  P --> M[Mentions<br/>/v1/searches]
  D & K --> S[What you shipped]
  K --> W[Your year in words]
  S & W & A & M --> X[Roast<br/>Claude + checks]
  X --> R
  R --> O[Share images<br/>next/og]
```

Each card comes from one or two Olostep endpoints:

| Card               | How                                                                                                                                                                                                     | Olostep                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| What you shipped   | Classifies your URLs (changelog, blog, docs) and dates them from the URL, the page, your sitemap, or your changelog and blog listing pages. Estimates say "about".                                      | `/v1/maps`, `/v1/crawls`, `/v1/scrapes`       |
| Your year in words | Counts words and phrases across up to 50 pages, after removing navigation and footers.                                                                                                                  | `/v1/crawls`, `/v1/retrieve`                  |
| How AI sees you    | Asks ChatGPT three buyer questions for your category, then checks whether you are named or cited, and which products are named instead.                                                                 | `/v1/scrapes` with `@olostep/chatgpt-results` |
| Around the web     | Two web searches, keeping only results that name you, not your own site or social profiles.                                                                                                             | `/v1/searches`                                |
| The roast          | Written by Claude from the facts above only, then checked: no invented numbers, no other company names, no people, no sensitive topics, plus a moderation pass. A safe fallback line if anything fails. |                                               |

The cards play as a story (with optional sound), followed by a one-screen summary with a month-by-month
chart of what shipped and how the startup compares with the others wrapped this year. A "Wrap a
rival" button runs the same receipt for a competitor.

Every Wrapped can also be turned into a **reel**: a 28-second vertical video with music that loops
cleanly, for Instagram Reels, TikTok, YouTube Shorts and LinkedIn. It is made in the visitor's
browser (WebCodecs), so it costs no server time and no credits.

Every number links to where it came from ("How we made this" on each result page). A step that fails
becomes a card that says why; the rest of the Wrapped still completes.

More detail: [docs/architecture.md](docs/architecture.md).

## Why Olostep

A Wrapped needs four kinds of web data that usually mean four different tools: a site's full URL list,
the content of many pages, live web search, and what AI assistants answer. Olostep does all four
behind one API key and one credit balance, returns clean markdown or parsed JSON, and handles the
JavaScript rendering, proxies and retries. The AI-engine answers are the part that is hardest to get
anywhere else: one request to `/v1/scrapes` with a parser returns ChatGPT's answer, its sources and the
products it recommended, as JSON.

## Quickstart

You need Node.js 22 and an [Olostep API key](https://www.olostep.com/dashboard/api-keys). New accounts
get 500 free credits, enough for about five Wrapped.

```bash
git clone https://github.com/shaheeramjad/olostep-startup-wrapped.git
cd olostep-startup-wrapped
npm ci
cp .env.example .env.local   # add OLOSTEP_API_KEY and ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

No keys yet? Demo mode replays three recorded runs (resend.com, cal.com, plausible.io) with no network
calls and no credits:

```bash
npm run dev:demo
```

From the command line, one Wrapped with credits per step:

```bash
npm run wrapped -- https://your-startup.com
```

### Use the Olostep client in your own code

The client in `lib/olostep/client.ts` follows Olostep's house rules (exact error messages, retries only
on 429/502/503/504, a timeout on every call). This is the call behind "How AI sees you":

```ts
import { createOlostepClient } from './lib/olostep/client';

const olostep = createOlostepClient(); // reads OLOSTEP_API_KEY
const response = await olostep.scrapes.create({
  url: 'https://chatgpt.com/?q=best+email+api+for+developers',
  formats: ['json'],
  parser: '@olostep/chatgpt-results',
});
const answer = JSON.parse(response.result.json_content ?? '{}');
console.log(answer.answer_markdown, `(${response.credits_consumed} credits)`);
```

And the URL check every request goes through (scheme, IP literals, private suffixes, blocklist):

```ts
import { parseStartupUrl } from './lib/validation/url';

const site = parseStartupUrl('https://www.Acme.dev/pricing', ['x.com']);
console.log(site.ok ? site.value.domain : site.error.message); // acme.dev
```

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fshaheeramjad%2Folostep-startup-wrapped&env=OLOSTEP_API_KEY,ANTHROPIC_API_KEY,UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN,IP_HASH_SALT&envDescription=API%20keys%20and%20storage%20for%20Startup%20Wrapped&envLink=https%3A%2F%2Fgithub.com%2Fshaheeramjad%2Folostep-startup-wrapped%23environment-variables)

1. Create a free [Upstash Redis](https://upstash.com) database and copy its REST URL and token. On
   Vercel, results, progress and limits must live in Redis: each function instance has its own memory.
2. Click the button and fill in the variables below.
3. A Wrapped runs for up to about 4 minutes in the background. The route sets `maxDuration = 300`,
   which Vercel's Hobby plan allows with Fluid Compute (on by default for new projects).

## Environment variables

Every variable is in [`.env.example`](.env.example).

| Variable                                             | Required      | Default            | What it does                                                                |
| ---------------------------------------------------- | ------------- | ------------------ | --------------------------------------------------------------------------- |
| `OLOSTEP_API_KEY`                                    | yes           |                    | Olostep API key                                                             |
| `ANTHROPIC_API_KEY`                                  | yes           |                    | For the profile, competitor list and roast                                  |
| `LLM_MODEL`                                          |               | `claude-haiku-5-5` | Any Claude model                                                            |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | on Vercel     |                    | Shared store for results, progress and limits                               |
| `IP_HASH_SALT`                                       | in production | dev salt           | Salt for hashing client IPs (raw IPs are never stored)                      |
| `ADMIN_SECRET`                                       |               |                    | Enables `/api/admin/usage` and `/api/admin/claims`; 16+ characters          |
| `NEXT_PUBLIC_SITE_URL`                               |               | Vercel URL         | Public URL for share links and images                                       |
| `NEXT_PUBLIC_REPO_URL`                               |               | this repo          | Where "Read the code" points                                                |
| `WRAPPED_DAILY_CAP`                                  |               | `100`              | New Wrapped per day (UTC). `0` turns the cap off                            |
| `WRAPPED_PER_IP_PER_HOUR`                            |               | `3`                | New Wrapped per IP per hour. `0` turns the limit off                        |
| `WRAPPED_MAX_PAGES`                                  |               | `50`               | Pages crawled (1 credit each)                                               |
| `WRAPPED_SEARCH_QUERIES`                             |               | `2`                | Web searches (15 credits each)                                              |
| `WRAPPED_AI_QUESTIONS_PER_ENGINE`                    |               | `3`                | Buyer questions per AI engine                                               |
| `WRAPPED_AI_ENGINES`                                 |               | `chatgpt`          | Any of `chatgpt`, `perplexity`, `gemini`                                    |
| `WRAPPED_CACHE_DAYS`                                 |               | `7`                | A repeat request within this many days returns the same Wrapped             |
| `WRAPPED_RETENTION_DAYS`                             |               | `90`               | How long result links work                                                  |
| `WRAPPED_VIEWS_PER_IP_PER_DAY`                       |               | `30`               | Wrapped page views counted per visitor a day (`0` turns view counting off)  |
| `WRAPPED_SHARES_PER_IP_PER_DAY`                      |               | `30`               | Share clicks counted per visitor a day (`0` turns share counting off)       |
| `WRAPPED_SHARE_RANK_MIN_PERCENT`                     |               | `50`               | Lowest rank (percent) shown on share images and share text                  |
| `WRAPPED_BOARD_SIZE`                                 |               | `20`               | Startups on the home page "Top shippers" board (`0` hides it)               |
| `WRAPPED_BOARD_HIDE`                                 |               | (none)             | Comma-separated domains kept off the board                                  |
| `WRAPPED_COMPARE_MIN`                                |               | `25`               | Other startups needed before "more than N% of startups we’ve wrapped" shows |
| `WRAPPED_DEADLINE_SECONDS`                           |               | `240`              | The Wrapped finishes within this, with whatever cards are ready             |
| `BLOCKED_DOMAINS`                                    |               |                    | Extra domains to refuse, comma-separated                                    |
| `WRAPPED_DEMO`                                       |               |                    | `1` replays recorded runs. Local development only                           |
| `STORE_PREFIX`                                       |               | `sw`               | Key prefix in Redis, so one database can serve several deployments          |
| `OLOSTEP_API_BASE_URL`                               |               | Olostep's API      | Override the API base URL                                                   |
| `LOG_LEVEL`                                          |               | `info`             | `debug`, `info`, `warn` or `error`                                          |

All limits live in [`lib/config/limits.ts`](lib/config/limits.ts) and are checked against Olostep's
shared limits at startup. A few finer ones (crawl and AI timeouts, sitemaps read, search results,
characters per page) can be overridden there too; each has its environment variable next to it.

## Cost per Wrapped

Measured on real runs (2026-12-02, default limits): **92 to 98 Olostep credits** and **about $0.0015 of
Claude Haiku**. Cached repeats cost nothing.

| Step                              | Credits |
| --------------------------------- | ------: |
| Crawl (50 pages)                  |      50 |
| Web search (2 queries)            |      30 |
| Site map, robots.txt and sitemaps |     3-9 |
| AI engines (ChatGPT, 3 questions) |       6 |
| Homepage and listing pages        |     1-3 |

With the default cap of 100 new Wrapped a day, that is at most about 10,000 credits a day. Breakdown,
levers and caveats: [docs/cost-model.md](docs/cost-model.md).

**Timing.** Real runs took 138 to 146 s, most of it waiting for an AI engine that times out
(Perplexity, now off by default); the crawl finishes at 40 to 65 s. Demo mode runs in about 16 s.

## Customise the cards

- **Limits and engines:** environment variables above.
- **The look:** every colour, size and radius is in [`lib/theme/tokens.ts`](lib/theme/tokens.ts),
  shared by the UI and the share images. Design rules: [docs/design.md](docs/design.md).
- **A card's logic:** each card is a function in [`lib/pipeline/steps/`](lib/pipeline/steps). Pure
  steps (`shipped.ts`, `themes.ts`) take data and return a card; I/O steps get the Olostep client and
  LLM by injection. Change one, then run `npm run wrapped:replay -- resend.com` to see the result on a
  recorded run without spending credits.
- **The roast's voice:** [`lib/llm/prompts/roast.ts`](lib/llm/prompts/roast.ts). The deterministic
  checks in [`lib/pipeline/steps/roast.ts`](lib/pipeline/steps/roast.ts) stay on whatever the prompt says.
- **A new card:** add a step, a field in `Wrapped['cards']` (`lib/pipeline/types.ts`), a component in
  [`components/cards/`](components/cards), and a recorded fixture for its contract test.

## Development

```bash
npm test               # unit and contract tests (fakes and recorded responses, no network)
npm run test:coverage  # with coverage (80% minimum for lib/)
npm run test:e2e       # Playwright, against the production build in demo mode
npm run lint && npm run typecheck && npm run format:check
npm run test:live      # a few real API calls (about 1 credit)
```

Architecture decisions are in [docs/adr/](docs/adr), how the pieces fit in
[docs/architecture.md](docs/architecture.md), and what a Wrapped costs in
[docs/cost-model.md](docs/cost-model.md).

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, and report
security problems privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
