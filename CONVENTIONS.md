# Conventions

The Olostep house conventions this project follows, checked against Olostep's own
repositories, and where (and why) we depart from them.

**Repos read on 2026-12-01** (shallow clones of the default branch):

| Repo                                                                                                                                         | Last push          | Why it matters here                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------- |
| `olostep-api/olostep-langchain-js`                                                                                                           | 2026-11-24         | The reference TypeScript client: key resolution, error messages, retries, shared defaults |
| `olostep-api/olostep-js` (the Node SDK, `olostep` on npm)                                                                                    | 2026-11-12         | Whether to use the SDK (see "SDK decision")                                               |
| `olostep/olostep-mcp-server`                                                                                                                 | 2026-11-25         | CI security model, User-Agent from `package.json`                                         |
| `olostep-api/olostep-mastra`, `olostep-ai-sdk`, `olostep-cli`, `olostep-sheets`, `olostep-lead-enrichment`, `olostep-hallucination-detector` | 2026-07 to 2026-11 | Cross-checks: package metadata, tests, User-Agent                                         |

`olostep-website` (the source of the modal rules and its `AGENTS.md`) is not public, so those rules are
taken from the brief as written and are marked **unverified** below.

When a repo and the brief disagree, the brief wins unless the repo clearly reflects a newer decision.
Every such case is listed under "Departures".

## Talking to the API

| Rule                                                                                                                                       | Where it was verified                                                                         | How we follow it                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| One client file; nothing else calls `fetch` for Olostep                                                                                    | langchain-js `src/client.ts` (`call()`)                                                       | `lib/olostep/client.ts`. A lint rule bans `fetch(` outside it and `lib/llm/` |
| Base URL `https://api.olostep.com/v1`, overridable                                                                                         | langchain-js `API_URL` + `apiBaseUrl` option                                                  | `OLOSTEP_API_BASE_URL` env, then the default                                 |
| `Authorization: Bearer <key>`                                                                                                              | all repos                                                                                     | Same                                                                         |
| Key: argument, then `OLOSTEP_API_KEY`; fail before any network call with `Olostep API key is missing. Set OLOSTEP_API_KEY or pass apiKey.` | langchain-js `apiKeyOf()`, identical string                                                   | Same string, same order. A test asserts no request is made                   |
| 401 -> `Olostep rejected the API key (HTTP 401). Check OLOSTEP_API_KEY.`                                                                   | langchain-js `messageFor()`, identical                                                        | Same                                                                         |
| 402 -> `The Olostep account is out of credits (HTTP 402).`                                                                                 | langchain-js, identical                                                                       | Same                                                                         |
| 429 -> `Olostep rate limit reached (HTTP 429).`                                                                                            | langchain-js says `... (HTTP 429). Retry in a moment.`                                        | **Brief's string** (see Departures)                                          |
| Other status -> `HTTP <status>: <detail \| message \| title>`, max 300 chars                                                               | langchain-js uses `Olostep API error (HTTP <status>): ...` and `.slice(0, 300)` on the detail | **Brief's format**, same field order and 300 limit                           |
| Retry only 429, 502, 503, 504 and network failures; 2 retries, 1 s then 2 s                                                                | langchain-js `RETRY_STATUS`, `RETRIES = 2`, `1000 * 2 ** attempt`                             | Same                                                                         |
| User-Agent `olostep-startup-wrapped/<version>`, version read from `package.json`                                                           | mcp-server reads `package.json` with `createRequire`; langchain-js and mastra hard-code it    | Read from `package.json` (brief + mcp-server)                                |
| Timeouts on every call                                                                                                                     | Not in langchain-js (no `AbortSignal`)                                                        | Added: `AbortSignal.timeout` per call (brief's engineering standard)         |

The API's error body is a problem-details object (observed live 2026-12-01):
`{ "object": "error", "code": "upstream_timeout", "status": 504, "title": "Scrape timed out", "detail": "...", "metadata": {...} }`.
So `detail | message | title` picks the most specific text available.

## Shared defaults (`lib/olostep/defaults.ts`)

All verified in langchain-js `src/client.ts` and its option docs:

| Setting                 | Value                                       | langchain-js name                                                   |
| ----------------------- | ------------------------------------------- | ------------------------------------------------------------------- |
| Max characters per page | 20,000 (keep `full_text_url` / hosted URLs) | `DEFAULT_MAX_CHARACTERS`                                            |
| Pages per call          | 20 default, 100 max                         | `DEFAULT_PAGES_PER_CALL`, `MAX_PAGES_PER_CALL`                      |
| Crawl / batch wait      | 300 s timeout, poll every 5 s               | `DEFAULT_TIMEOUT_SECONDS`, `POLL_SECONDS`                           |
| Batch size limit        | `MAX_BATCH_URLS = 100_000`                  | identical                                                           |
| Search limit            | 1-25, default 5                             | API schema: `limit` min 1, max 25 (API default 12; house default 5) |
| JSON output             | never truncated                             | `truncate()` is applied to markdown only                            |

Startup Wrapped's own per-Wrapped caps live in `lib/config/limits.ts` and are checked at load time
to sit inside these limits.

## Testing

| Rule                                                                     | Where verified                                                                                          | How we follow it                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Fake HTTP layer + `OLOSTEP_API_KEY=test-key`                             | olostep-js `tests/transport.test.ts` (local stub server), mastra `test/tools.test.ts` (stubbed `fetch`) | The client takes an injected `fetch`; tests pass a fake                                             |
| Parametrized status -> exact message (401, 402, 429, 500) and retry rule | langchain-js `test/tools.test.ts` checks messages; olostep-js tests retries                             | `test.each` over the status table, plus retry counts and waits with fake timers                     |
| Live tests separate, small, main / manual only                           | mcp-server `pr-test.yml` + `verify-pr.yml`                                                              | `tests/live/`, run by `live.yml` on push to main or manual dispatch, behind an approval Environment |
| README examples run against the fake layer                               | brief (no repo does this yet)                                                                           | `tests/readme-examples.test.ts` extracts fenced `ts` blocks and runs them                           |
| Runner                                                                   | langchain-js: `node:test`; olostep-js: Jest                                                             | **Vitest** (brief)                                                                                  |

## CI and security

Verified in `olostep-mcp-server/.github/workflows/pr-test.yml` and `verify-pr.yml`:

- `pull_request`, never `pull_request_target`, with the comment explaining why. We copy the comment's reasoning.
- `permissions: contents: read`.
- `concurrency` with `cancel-in-progress: true`, commented as saving credits on force-pushes.
- Secrets only in a GitHub Environment with required reviewers (`prod-smoke` there; `live-api` here).
- `npm ci --ignore-scripts` when fork code runs with a key present.

Not yet followed in the repos, but required by the brief (we do them):

- Actions pinned to full commit SHAs (mcp-server and langchain-js use tags like `@v5`).
- Node and npm versions pinned (mcp-server uses `lts/*`; langchain-js uses a 20/22/24 matrix).
- Dependency audit in CI.
- New checks start as non-blocking `:warn` scripts.

## Packaging and release

| Rule                                                                                                                        | Where verified                                                         | How we follow it                                                          |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| npm with a committed `package-lock.json`                                                                                    | every TypeScript repo                                                  | npm (pinned via `packageManager` and `engines`)                           |
| MIT licence                                                                                                                 | langchain-js, mastra, sheets, cli `LICENSE`; olostep-js `package.json` | MIT                                                                       |
| `package.json`: `keywords`, `homepage: https://www.olostep.com`, `repository`, `bugs`, `author: Olostep <info@olostep.com>` | langchain-js `package.json`                                            | Same fields; `repository` points at the user's account until the transfer |
| CHANGELOG in Keep a Changelog format with an "Upgrade note"                                                                 | langchain-js uses `## 0.1.0 (date)` + bullets                          | **Keep a Changelog** (brief)                                              |
| English only                                                                                                                | all repos                                                              | Same                                                                      |

## Website and UI

| Rule                                                                                          | Source                                                                                   | Status                                                |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Modals render in a portal, `z-[9999]`, `duration-200`, `cursor-pointer` on clickable elements | olostep-website `AGENTS.md` (via the brief)                                              | **Unverified** (repo not public). Followed as written |
| `AGENTS.md` with project rules, no personal or machine paths                                  | brief; mcp-server has none                                                               | Added                                                 |
| Light theme only                                                                              | olostep.com has no dark theme (no `prefers-color-scheme` rules in `olostep.webflow.css`) | Light only                                            |
| Palette, type, radii                                                                          | olostep.com CSS                                                                          | `lib/theme/tokens.ts`, every value with its selector  |

## Product copy

- "credits", never "requests".
- No limit is stated unless it is in this file or the docs.
- **No Olostep competitor is named** in UI copy, README, user-facing comments, fixtures used in docs, or share
  cards. The "How AI sees you" card shows the _user's_ competitors, which is their data.
  Our own test queries and README examples therefore use startups and categories with no overlap with
  web-data APIs.

## Departures

| Departure                                                                                                             | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No SDK: our own small client in `lib/olostep/client.ts`** (the brief says to use the official JS SDK if one exists) | The SDK cannot meet the rules the brief says to keep. In `olostep@1.2.2` (the current npm release) the transport retries _every_ error, 401 and 402 included: `handleErrorResponse()` throws inside the `try` and the `catch` retries it (3 retries, 1/2/4 s). It maps HTTP 401 to `OlostepServerBlacklistedDomain`. It imports `node-fetch` directly, so there is no HTTP layer to inject for tests. Its key error and status messages differ from the house strings. `main` (1.2.3, unreleased) fixes the retries but still hard-imports `node-fetch` and wraps errors in its own text. The first-party TypeScript integrations (langchain-js, mastra) also use a small `fetch` client rather than the SDK, which matches the brief's rules. We keep the SDK's resource names (`maps.create`, `crawls.create`, `searches.create`, `scrapes.create`) so switching later is mechanical. ADR 0002 records this. |
| 429 message without "Retry in a moment."                                                                              | The brief gives the exact string; the extra sentence is wrong for us anyway because the client has already retried.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `HTTP <status>: ...` instead of `Olostep API error (HTTP <status>): ...`                                              | Brief's exact format.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| AI-engine answers via `/v1/scrapes` with `parser`, not `/v1/batches`                                                  | The brief says batches. Measured 2026-12-01: a 1-item Perplexity batch made no progress in 25 minutes; a ChatGPT-parser scrape returned in 45 s. A live Wrapped cannot wait on a batch. See PLAN.md and `OLOSTEP_FEEDBACK.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Primary colour `#1369E6`, not `#635BFF`                                                                               | The brief calls `#635BFF` the logo purple. The current olostep.com uses `#1369E6` for its primary buttons and its app icon (sampled pixel: rgb(19, 105, 230)), and `#635BFF` only for tab borders. The site reflects the newer decision. PLAN.md open question 1 asks for confirmation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A total time budget on AI-engine calls                                                                                | The retry rule is unchanged (429/502/503/504 and network, 2 retries, 1 s then 2 s). The AI step passes an `AbortSignal` that ends each question after 120 s, retries included, because Perplexity's 504 arrives after about 105 s and a retry can never finish in time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `hosted()` downloads large results                                                                                    | Not in other repos. Only `https` URLs on Olostep's storage host are allowed, the API key is never sent there, and downloads are capped at 25 MB.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
