# Architecture

How Startup Wrapped is put together, for someone about to change it. Decisions and the alternatives
we rejected are in [adr/](adr/).

## Layers

```
app/, components/          UI and HTTP routes (Next.js App Router)
        │
lib/jobs/                  Application: start a Wrapped, reuse/limit/lock, run it in the background
        │
lib/pipeline/              Domain: the steps and the orchestrator (run.ts), pure parsers in parse/
        │
lib/olostep/ lib/llm/      Integrations behind interfaces: Olostep client, LLM provider,
lib/store/ lib/limits/     store (memory | Upstash), rate limiter (memory | Upstash)
lib/validation/            URL and SSRF checks
lib/config/                Env and limits, validated with zod
```

Dependencies only point down. Steps receive a `StepContext` (Olostep client, LLM, logger, clock,
limits, an abort signal and a usage ledger) and never import an implementation, so every step runs in
tests with fakes. `lib/jobs/container.ts` is the one place that picks real implementations.

## A request, end to end

1. `POST /api/wrapped` (`app/api/wrapped/route.ts`) checks the body, hashes the client IP and calls
   `startWrapped` (`lib/jobs/service.ts`).
2. `startWrapped` validates the URL (`lib/validation/url.ts`: shape, scheme, suffix, blocklist, DNS),
   then returns a fresh or running Wrapped for the same domain if there is one (free, unlimited).
   Otherwise it checks the per-IP limit, takes a per-domain lock, reserves a slot in the daily cap,
   stores a `running` record and schedules the job with `after()`. The response is `202 { slug }`.
3. The browser opens `/w/<slug>`, which renders `ProgressView` and polls `GET /api/wrapped/<slug>`
   every 1.5 s.
4. The job (`executeJob`) runs `runWrapped` (`lib/pipeline/run.ts`) and writes each step's state to the
   record as it changes. Steps run in parallel where they can:
   - homepage and discovery start together; the profile (LLM) waits for the homepage;
   - crawl, AI engines and mentions start after the profile;
   - listing pages start after discovery; "shipped" and "words" are pure and run when their inputs are ready;
   - the roast runs last, with whatever time is left.
5. When the record turns `complete`, the page refreshes and renders the cards. The share images are
   rendered on request by `app/api/og/[slug]/route.tsx`.

## Failure model

- Every step returns `Result<T, StepFailure>`; a failed step becomes a card with a friendly note.
- A bad Olostep key or an empty credit balance stops the run (every later call would fail the same way).
- A homepage with almost no text, or a page the LLM says is not a company site, stops the run before
  the expensive steps.
- The pipeline aborts in-flight calls at its deadline (240 s by default) and finishes with what it has.
- The Olostep client retries only 429/502/503/504 and network failures (twice: 1 s, 2 s). Each AI-engine
  question also has a total budget of 120 s, so one slow engine cannot hold the Wrapped.
- The roast fails closed: if moderation cannot run, a fact-only fallback line is used.

## Data

`WrappedRecord` (`lib/store/types.ts`) holds the status, step states, input and, when done, the
`Wrapped` (`lib/pipeline/types.ts`): profile, five cards (each `ok` with data or `unavailable` with a
note), the share hook, every source URL, credits per call and LLM tokens per task. Records live 90 days;
the per-domain pointer that enables reuse lives 7 days.

In production everything is in Upstash Redis under a key prefix (`STORE_PREFIX`): records, the
pointer, locks, rate-limit windows, per-day counters, and a sorted set per year of each domain's
shipped count (for "more than N% of startups we've wrapped", `lib/compare.ts`). Records are validated with zod when read.

## Observability

- Structured JSON logs with the job id on every line, step timings and credits per Wrapped. Keys and
  raw IPs are never logged.
- `GET /api/health`: version, store type, demo mode, and whether keys are configured (never their values).
- `GET /api/admin/usage`: per-day Wrapped started/completed/failed, credits and LLM cost (needs `ADMIN_SECRET`), and new Wrapped by
  channel (`sources`) and first page (`entries`), from `lib/usage/source.ts`.
  `views` counts visits that landed on a Wrapped page, by channel, whether or not they made one
  (`POST /api/views`, sent once per visit by `components/SourceTracker.tsx`; at most
  `WRAPPED_VIEWS_PER_IP_PER_DAY` per visitor, by salted IP hash). It shows whether a DM or post was opened.
  `shares` counts share clicks by button (`POST /api/shares` from `components/ShareBar.tsx`; at most
  `WRAPPED_SHARES_PER_IP_PER_DAY` per visitor), so the share rate is share clicks ÷ runs.
- The shipped board (`shipped:<year>`, one score per domain) also feeds the home page's "Top
  shippers" list: `topShippers` in `lib/compare.ts` reads the top scores and the slug kept with
  each entry (falling back to the domain's latest pointer for older entries).
- `POST /api/claims`: claims the share reward (1,000 credits, first 100 claims, until 31 January
  2027, one per Olostep account; `lib/claims/reward.ts`). Claims are checked and credited by hand.
- `GET /api/admin/claims[?status=pending]` lists claims; `POST /api/admin/claims {"id","status"}`
  marks one `granted` or `rejected` (rejecting gives the place back). Needs `ADMIN_SECRET`.

## Testing

| Layer                  | How                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| Olostep client         | Fake `fetch`: exact messages per status, retry rule, timeouts, headers                                 |
| Pure logic             | Plain unit tests (`tests/unit/parse.test.ts`, `cards.test.ts`)                                         |
| Steps and orchestrator | Fake client and fake LLM (`tests/helpers/fakes.ts`)                                                    |
| Contract               | Real recorded Olostep responses and LLM outputs replayed through the real pipeline (`tests/contract/`) |
| README                 | Every TypeScript example runs against a fake HTTP layer                                                |
| End to end             | Playwright on the production build in demo mode (`e2e/`)                                               |
| Live                   | A couple of real API calls behind an approval step (`tests/live/`)                                     |
