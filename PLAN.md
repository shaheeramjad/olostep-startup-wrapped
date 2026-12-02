# Startup Wrapped: plan

Status: Phase 4 done 2026-12-02 (limits, Upstash store, usage, security headers, CI, README and repo docs); decisions in section 9.
Written 2026-12-01. Section 4 and docs/cost-model.md hold the numbers measured on live runs.

## 1. What we are building, and for whom

A founder types their startup's URL and, about two minutes later, gets a "Wrapped 2026": five swipeable
cards plus a summary image they can post on X or LinkedIn. Every fact comes from live public web data
fetched with the Olostep API, and every fact links to its source.

Two goals decide every feature:

- **The founder:** a fun, _accurate_ Wrapped that is worth sharing. Accuracy matters more than volume:
  one wrong number in a public post is worse than a smaller card.
- **Olostep:** developers see what the API can do and try it. The "How we made this" panel and the
  "Build this yourself" call to action show the exact endpoints and credits behind each card.

Not in scope: scraping X, LinkedIn or other social profiles (a handle is shown only, never fetched);
accounts and logins; editing a Wrapped; languages other than English.

## 2. Architecture

```
Browser ──► Next.js (App Router) on Vercel
              │
              ├─ app/ (UI)              landing, progress, /w/[slug] result, share
              ├─ app/api/ (route handlers, server only)
              │     wrapped/            POST: validate, check cache & limits, create job, run it with after()
              │     wrapped/[id]/       GET: job status + partial cards (polled)
              │     og/[slug]/          share images (1200x630, 1080x1920)
              │     health/             liveness + dependency checks
              │     admin/usage/        credits per Wrapped / per day (Bearer ADMIN_SECRET)
              │
              ▼
         lib/pipeline/  (application layer: pure step functions + an orchestrator)
              │   depends only on interfaces ↓ (injected)
              ▼
   lib/olostep/client.ts   lib/llm/ (provider interface, Claude impl)   lib/store/ (Upstash | memory)
   lib/limits/             lib/validation/ (URL, SSRF, blocklist)       lib/config/ (env + limits, zod)
```

Layer rule: `app/` calls `lib/pipeline` and `lib/store`; pipeline steps receive a `Deps` object
(`olostep`, `llm`, `store`, `clock`, `logger`) and never import an implementation. Every step can run in
a test with fakes.

### Job model

A Wrapped takes about 1.5 to 2.5 minutes (the AI-engine answers set the pace; see section 4). The options:

| Option                                                                                                                                   | Verdict                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`POST` starts the job with Next's `after()`, progress is written to the store, the browser polls `GET /api/wrapped/[id]` every 1.5 s** | **Chosen.** No extra service; survives a closed tab (the result is still saved and the link still works); polling responses are tiny. Needs a function duration of up to 300 s (Vercel Fluid Compute). |
| One long SSE response                                                                                                                    | Work dies with the connection; a refresh restarts it and spends credits again.                                                                                                                         |
| Queue service (QStash, Inngest, Vercel Workflow)                                                                                         | Most robust, but one more account and service for a job that fits in one function run. Kept as the upgrade path in ADR 0003.                                                                           |

The pipeline has a hard deadline of 240 s. Any step still running then is marked `timed_out`, and the
Wrapped completes without it (section 5).

### Data flow

```
POST /api/wrapped { url, name?, handle? }
  1. validate: zod shape → normalise URL → scheme http(s) only → public suffix + registrable domain
     → DNS resolve, reject private/loopback/link-local/metadata IPs → blocklist (social sites, etc.)
  2. cache: result for this domain < 7 days old?  → 200 { slug, cached: true }  (no credits, no limits)
  3. in-flight lock for this domain (SET NX, 5 min)  → already running? return that job's id
  4. limits: 3 new Wrapped per IP per hour, 100 new per day (global)  → 429 with a friendly page
  5. create job, 202 { jobId, slug }, then after(): runPipeline(job)

runPipeline:   t≈0s                      t≈5-10s                        t≈60-120s
  homepage ─── scrape (1 credit) ──► profile (LLM: name, category, 3 buyer questions)
                                         ├─► aiVisibility: 3 questions × 3 engines, parser scrapes in parallel
                                         └─► mentions: 2 searches
  discover ─── map + sitemap scrape ──► shipped (pure: classify URLs, read dates)
  crawl ────── crawl, ≤50 pages, 90 s cap ──► themes (pure: word counts) + shipped highlights
                                                     all of the above ──► roast (LLM) ► moderation ► assemble
```

Each step writes its status to the job record as it finishes, so the progress screen fills in cards as
they arrive: mentions (about 15 s) and "What you shipped" (about 90 s) usually appear before the AI answers.

## 3. Olostep endpoints we use

All checked against the OpenAPI specs at `docs.olostep.com/openapi/*.json` on 2026-12-01.

| Purpose                  | Endpoint                                                                                  | Key parameters                                                                   | Fields we read                                                                | Cost (docs)                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Homepage for the profile | `POST /v1/scrapes`                                                                        | `url_to_scrape`, `formats: ["markdown"]`                                         | `result.markdown_content`, `result.page_metadata.title`, `credits_consumed`   | 1 credit                                                                                          |
| All site URLs            | `POST /v1/maps`                                                                           | `url`, `include_subdomain: false`, `exclude_urls` (careers, legal, tags)         | `urls`, `urls_count`, `cursor`, `credits_consumed`                            | 1 credit (+1 per extra 1,000 URLs)                                                                |
| Sitemap dates            | `POST /v1/scrapes` on `/sitemap.xml`                                                      | `formats: ["html"]` (raw XML)                                                    | `<lastmod>` per URL                                                           | 1 credit; whether XML comes back intact is a Phase 2 check                                        |
| Page content             | `POST /v1/crawls`, `GET /v1/crawls/{id}`, `GET /v1/crawls/{id}/pages`, `GET /v1/retrieve` | `start_url`, `max_pages: 50`, `include_urls` / `exclude_urls`, `timeout: 90`     | `status`, `pages[].retrieve_id`, `markdown_content`                           | 1 credit per page; `/retrieve` free                                                               |
| AI engines               | `POST /v1/scrapes` with a parser                                                          | `url_to_scrape: https://chatgpt.com/?q=…`, `formats: ["json"]`, `parser: { id }` | `result.json_content` → `answer_markdown`, `sources[]`, `inline_references[]` | ChatGPT: **2 credits measured** (the GEO page lists 5, for batches); Perplexity, Gemini: 3 listed |
| Mentions and press       | `POST /v1/searches`                                                                       | `query`, `limit: 10`, `exclude_domains: [own domain]`                            | `result.links[]` (`url`, `title`, `description`)                              | 15 credits per search, whatever the limit                                                         |

Parsers (from `docs.olostep.com/examples/geo`): `@olostep/chatgpt-results`, `@olostep/perplexity-results`,
`@olostep/gemini-results`.

**Why parser scrapes instead of batches (a departure from the brief).** Measured 2026-12-01:

| Call                                                | Result                                                                                    |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `/scrapes` + `@olostep/chatgpt-results`             | 200 in **45 s**, 2 credits, 24 sources                                                    |
| `/batches` (1 item) + `@olostep/perplexity-results` | **0 of 1 done after 25 minutes**                                                          |
| `/scrapes` + `@olostep/perplexity-results`          | 504 `upstream_timeout` after 108 s                                                        |
| `/scrapes` + `@olostep/gemini-results`              | 403 `access_restricted`, reason `approval_required` (parser not enabled for this account) |

A live product cannot wait on a batch, so each engine question is one parser scrape. Each engine
succeeds or fails on its own (open question 3).

Not used: `/v1/answers` (20 credits, and it is not one of the three AI engines the card is about);
`/v1/batches` (latency, above).

## 4. Credits and cost per Wrapped

**Measured in Phase 2** (2026-12-02, three startups, default limits): **92-98 credits, 138-146 s and
about $0.0015 of LLM per new Wrapped.** Breakdown by step, levers and per-day totals are in
[docs/cost-model.md](docs/cost-model.md). The Phase 1 estimate was ~108; the difference is that
Perplexity and Gemini currently return errors instead of answers (ADR 0007). With all three engines
working, expect about 113.

### Changes made in Phase 2 (measured, see OLOSTEP_FEEDBACK.md)

- **Discovery** reads `robots.txt` first for the real sitemap list, then up to 4 sitemaps (changelog and
  blog first). Oversized sitemaps are downloaded from Olostep's hosted storage. Map is called without
  `exclude_urls` (it returned 404 with them).
- **"What you shipped"** also scrapes the `/changelog` and `/blog` listing pages (2 credits) and counts
  their dated entries, because many sites date posts only there. Each section is counted one way only.
- **AI engines** get a 120 s budget per question, retries included, so a timing-out engine cannot hold
  the Wrapped to its deadline.
- **Translated pages** (`/de/…`, `/pt-BR/…`) are excluded from the crawl and from counts.

## 5. The cards: data, method, honesty rules

| Card                           | Built from                                   | Method                                                                                                                                                                                                                                                                     | Rules                                                                                                                                                                                                      |
| ------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. What you shipped            | map URLs + sitemap `lastmod` + crawl content | Classify URLs (`/changelog`, `/blog`, `/docs`, `/releases`, product pages) with path rules; date each from, in order: a date in the page (`datePublished`, "March 3, 2026"), a date in the URL (`/2026/03/`), sitemap `lastmod`                                            | Count only 2026 dates. A count that relies on `lastmod` says "updated", and the card says "about" and "estimated" whenever any date is inferred. Highlights: up to 3 titled 2026 pages, each with its URL. |
| 2. Your year in words          | crawl markdown                               | Pure: tokenise, drop stopwords, nav/footer boilerplate and the startup's own name, count unigrams and bigrams; the profile step names 3 themes                                                                                                                             | Words shown are real counts ("'workflow' appears 212 times across 38 pages").                                                                                                                              |
| 3. How AI sees you             | 9 parser scrapes                             | Questions come from the profile ("best {category} for {audience}"). Mentioned = the name or domain appears in `answer_markdown` or `sources`. Competitors = brand names that the LLM extracts from the answers, kept only if the name literally appears in the answer text | Shows "Mentioned in 2 of 6 answers", the engines that answered, and a link to every answer's sources. Engines that failed are listed as "didn't answer this time".                                         |
| 4. Around the web              | 2 searches                                   | Exclude the startup's own domain; drop social sites; dedupe by URL                                                                                                                                                                                                         | Every item is a link with its title. "No press found" is a valid, friendly state.                                                                                                                          |
| 5. The roast + 2027 prediction | facts from cards 1-4 only                    | LLM with a fixed system prompt and only the collected facts as input; structured output; moderation (blocklist + an LLM check); one regenerate; then a safe fallback line                                                                                                  | About the product and the website only. No people, no profanity, no sensitive topics, no invented numbers.                                                                                                 |
| 6. Summary image               | assembled result                             | `@vercel/og`, 1200x630 and 1080x1920; one hook number or line, the roast, "Made with Olostep"                                                                                                                                                                              | Readable at 600 px wide.                                                                                                                                                                                   |

**Partial results.** Each step returns `Result<T, StepError>`. Cards whose step failed show a short,
specific note ("Your site didn't let us read the changelog this time") and the Wrapped still completes.
A Wrapped with fewer than two working cards is not cached, so the founder can try again tomorrow.

**Tiny or empty sites.** If the homepage scrape returns almost no text, or the map finds fewer than 3
URLs, we stop before spending more credits and show a "We couldn't find enough on this site" state.

## 6. Safety, abuse and cost controls

- URL validation and SSRF protection, as in the data flow. Our server never fetches the user's URL
  itself (Olostep does), but we still block private targets, and unit-test the validator against a list
  of tricky inputs (IPv6, decimal IPs, `0x7f.1`, `localhost.`, DNS rebinding to private ranges).
- Blocklist: social networks (X, LinkedIn, Facebook, Instagram, TikTok), URL shorteners and adult
  domains. Configurable.
- Rate limits: `@upstash/ratelimit` sliding window per IP (hashed with a server salt, never stored raw);
  a daily counter for new Wrapped; per-domain in-flight lock. In-memory versions for local development.
- Cap reached: a friendly "Come back tomorrow" page with the GitHub link and how to run your own copy.
- Credits logged per step, per Wrapped and per day; `GET /api/admin/usage` behind `ADMIN_SECRET`.
- Headers: CSP (no third-party scripts), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`.
- Logs: structured JSON with `jobId`; keys, IPs and full page content are never logged.

## 7. Stack decisions (ADRs in [docs/adr/](docs/adr/))

| #    | Decision                                                                                                               | Alternatives considered                |
| ---- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 0001 | Next.js App Router + TypeScript strict + Tailwind CSS v4, on Vercel                                                    | Remix, Astro + API                     |
| 0002 | Own Olostep client (fetch, injected) instead of the SDK                                                                | `olostep` SDK (CONVENTIONS.md)         |
| 0003 | `after()` + store + polling job model                                                                                  | SSE; queue services                    |
| 0004 | Store adapter: Upstash Redis + in-memory, behind one interface                                                         | Vercel KV (now Upstash), Postgres      |
| 0005 | Rate limiting with `@upstash/ratelimit` + daily counter                                                                | Vercel WAF rules, edge middleware only |
| 0006 | LLM provider interface, Claude (`@anthropic-ai/sdk`, `claude-haiku-5-5`) default, structured output validated with zod | Direct calls in steps; other providers |
| 0007 | Parser scrapes instead of batches for AI engines                                                                       | Batches + webhook (latency)            |

Testing: Vitest (units, contract tests on recorded fixtures, coverage ≥ 80% for `lib/`), Playwright (one
happy path against fakes). The recorded fixtures come from the Phase 2 runs.

## 8. Phases

1. **This document**, CONVENTIONS.md, `lib/theme/tokens.ts`, OLOSTEP_FEEDBACK.md.
2. `lib/` (client, pipeline steps, LLM, store, validation, config) with tests and a CLI
   (`npm run wrapped -- https://example.com`) run on 3 real startups. Deliverables: raw JSON and measured
   credits per Wrapped, ADRs, `docs/cost-model.md`.
3. `docs/design.md` first, then the UI: landing, progress, cards, result page, share images; screenshots at
   390 px and 1440 px for every state; a design critique and before/after.
4. Limits, caching, safety, CI, README and the rest of the repo files.
5. Final run on 10 real startups, screenshots, known issues.

Credit budget for the build: Phase 2 runs 3 Wrapped (~330 credits), Phase 5 runs 10 (~1,100). No more
than 10 real generations at a time without asking.

## 9. Decisions (answered 2026-12-02)

| #   | Question       | Decision                                                                                                                                                                                                                        |
| --- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Primary colour | Blue `#1369E6` as the only accent; purple `#635BFF` is not used.                                                                                                                                                                |
| 2   | Logo           | The official olostep.com files: `public/brand/olostep-wordmark.svg` (navy) and `public/brand/olostep-icon-256.png` (blue icon). Never redrawn or recoloured.                                                                    |
| 3   | AI engines     | Build ChatGPT, Perplexity and Gemini, each succeeding or failing on its own. Gemini parser access has been requested from Olostep; until it is approved the card shows the engines that answered.                               |
| 4   | Olostep client | Our own small client in `lib/olostep/client.ts`, following the house rules; method names mirror the SDK. ADR 0002.                                                                                                              |
| 5   | Keys           | Existing local keys copied into the git-ignored `.env.local`.                                                                                                                                                                   |
| 6   | GitHub         | `github.com/shaheeramjad/olostep-startup-wrapped`, to be transferred to the `olostep-api` org later.                                                                                                                            |
| 7   | Credit budget  | Defaults kept: 50 pages, 2 searches, 3 questions per engine (~108 credits per new Wrapped).                                                                                                                                     |
| 8   | Links          | `/w/<domain>-<6 chars>`, kept 90 days; a repeat request within 7 days returns the same Wrapped.                                                                                                                                 |
| 9   | Hosting        | Vercel Hobby (free) for now, possibly Olostep's plan later. Function `maxDuration` 300 s with Fluid Compute, to be confirmed on Hobby in Phase 4; the pipeline deadline is configurable via env so it can be lowered if needed. |
| 10  | AI engines     | (2026-12-02, Phase 3) ChatGPT and Gemini by default; Perplexity off until its parser stops timing out. `WRAPPED_AI_ENGINES` turns it back on.                                                                                   |
