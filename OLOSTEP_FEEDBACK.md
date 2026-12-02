# Olostep feedback log

Real friction hit while building Startup Wrapped, for the Olostep team. Each item was observed
directly; dates are when it was seen. No guesses.

## 1. A one-item GEO batch made no progress for 25+ minutes

- **Issue:** `POST /v1/batches` with `parser: { id: "@olostep/perplexity-results" }`, `country: "US"` and one
  item stayed `in_progress` with `completed_urls: 0` for over 25 minutes (polled every 5 s). The GEO guide
  says processing time is roughly constant "up to 20-25 minutes", which rules batches out for any
  interactive product, even with one item.
- **Example:** `batch_a9t5705xx9o7`, created 2026-12-01.
- **Suggestion:** say on the GEO page that `/v1/scrapes` accepts the same parsers for low-latency, single
  queries (see item 2), and give an expected latency for small batches.
- **Priority:** High (it decides whether GEO can be used in a live app).

## 2. GEO parsers work on `/v1/scrapes`, but the docs only show batches, and the price differs

- **Issue:** `POST /v1/scrapes` with `url_to_scrape: "https://chatgpt.com/?q=…"`, `formats: ["json"]` and
  `parser: { id: "@olostep/chatgpt-results" }` returned the full parsed answer in 45 s and reported
  `credits_consumed: 2`. The GEO page lists ChatGPT at 5 credits and documents only `/v1/batches`.
- **Example:** 2026-12-01, query "best web scraping API for AI agents": HTTP 200, 24 sources, keys
  `answer_markdown`, `inline_references`, `sources`, `ads`, `products`, `network_search_calls`, `raw_response`, …
- **Suggestion:** document the `/v1/scrapes` route for GEO parsers, with its price per parser and typical
  latency. If 2 credits is a billing mistake, fix it before people rely on it.
- **Priority:** Medium.

## 3. Gemini parser needs approval, which the docs don't mention

- **Issue:** `@olostep/gemini-results` on `/v1/scrapes` returned 403 `access_restricted`, `metadata.reason:
"approval_required"`, `metadata.restriction: "parser"`. The GEO page lists Gemini alongside the others
  with no note that it needs approval.
- **Suggestion:** mark approval-gated parsers on the GEO page and say how to request access; include the
  request link in the error's `detail`.
- **Priority:** Medium.

## 4. Perplexity parser times out on `/v1/scrapes`, every time

- **Issue:** `@olostep/perplexity-results` on `/v1/scrapes` returned 504 `upstream_timeout`
  (`metadata.reason: "scrape_poll_timeout"`) after about 105 s on every call: 1 of 1 on 2026-12-01 and
  18 of 18 across six Wrapped runs on 2026-12-02 (three different questions per run). The error body
  carries no credit figure, so we cannot tell whether timed-out calls are billed.
- **Example:** question "What are the best transactional email APIs for developers?", 2026-12-02.
- **Suggestion:** say on the GEO page which parsers work through `/v1/scrapes`, their typical latency,
  and whether a 504 is billed (or return `credits_consumed: 0` on errors).
- **Priority:** High (it adds two minutes to every request that asks Perplexity).

## 5. The published Node SDK retries 4xx errors, and maps 401 to "blacklisted domain"

- **Issue:** in `olostep@1.2.2` (current on npm), `OlostepTransport.request()` calls `handleErrorResponse()`
  inside its `try`, and the `catch` retries anything thrown. A 401 or 402 is therefore retried 3 times with
  1/2/4 s waits before failing (7 s wasted, 4 requests sent with a bad key). HTTP 401 becomes
  `OlostepServerBlacklistedDomain`, and HTTP 402 becomes `OlostepServerAuthFailed` unless the body has
  `usage_limit_reached`.
- **Example:** `dist/http/transport.js` in the 1.2.2 tarball. `main` (1.2.3, 2026-11-12) adds
  `isRetryable()` and better 401 handling, but it is not published.
- **Suggestion:** publish 1.2.3. Also consider accepting an injected `fetch` (it imports `node-fetch`
  directly), so apps can test with a fake HTTP layer and run on runtimes without Node streams.
- **Priority:** High for SDK users (bad keys look like outages).

## 6. The SDK's User-Agent reports the host app's version

- **Issue:** `config.js` sets `SDK_VERSION = process.env.npm_package_version ?? '0.1.0'`. Under `npm run`,
  `npm_package_version` is the _app's_ version, so the default User-Agent `olostep-sdk/<version>` reports
  the wrong version (and `0.1.0` when started with plain `node`).
- **Suggestion:** read the SDK's own `package.json` at build time.
- **Priority:** Low (it affects Olostep's own analytics, not users).

## 7. Error messages differ across first-party integrations

- **Issue:** the house messages differ slightly between repos: langchain-js says
  `Olostep rate limit reached (HTTP 429). Retry in a moment.` and `Olostep API error (HTTP 500): …`; the
  Sheets add-on says `Olostep rejected the API key. Set it again in …`; the SDK says
  `The Olostep API rejected API key …`.
- **Suggestion:** one shared list of error strings (or a tiny shared package) so every integration says
  the same thing.
- **Priority:** Low.

## 8. `POST /v1/maps` does not return `credits_consumed`

- **Issue:** the OpenAPI schema lists `credits_consumed` and `cost_usd` on the map response, but live
  responses only contain `id`, `urls_count`, `urls` and `storage`. Scrapes, crawls (via `GET`) and searches
  do return it, so per-request cost tracking breaks only for maps.
- **Example:** `POST /v1/maps` for `https://resend.com`, 2026-12-01 and 2026-12-02 (every call).
- **Suggestion:** return `credits_consumed` on the map response, or drop it from the schema.
- **Priority:** Low.

## 9. `POST /v1/maps` returns 404 when given `exclude_urls`

- **Issue:** the same map request returned 404 `"Could not retrieve page URLs from the sitemap."` with
  `exclude_urls: ["/legal/**", "/privacy**", "/careers/**", "/tag/**"]`, and 200 with 1,086 URLs
  without them. The same glob patterns work on `/v1/crawls`.
- **Example:** `https://resend.com`, `include_subdomain: false`, 2026-12-02 (reproduced twice).
- **Suggestion:** treat `exclude_urls` as a filter on the result rather than a reason to fail, and
  document the glob syntax `maps` accepts.
- **Priority:** Medium (it silently turns a working call into a failure).

## 10. Scraping a sitemap returns raw XML or an HTML rendering, inconsistently

- **Issue:** with `formats: ["html"]`, a sitemap sometimes comes back as the raw XML (`<url><loc>…`
  `<lastmod>…`, inside a `webkit-xml-viewer-source-xml` wrapper) and sometimes as an HTML page titled
  "XML sitemap" with a list of links, which drops every `<lastmod>`. The same URL changed form between days:
  `https://resend.com/changelog/sitemap.xml` was raw XML with 232 dates on 2026-12-01 and a link list with
  no dates on 2026-12-02. Sitemap indexes always came back as a link list.
- **Suggestion:** a way to get the raw response body for XML and text documents (for example a `raw`
  format), so sitemap and feed dates survive.
- **Priority:** Medium (dates are the main reason to read a sitemap).

## 11. Large results are only available from the hosted URL, and the docs don't say where

- **Issue:** a 14 MB sitemap came back with empty `html_content`, `size_exceeded: true` and an
  `html_hosted_url` on `olostep-storage.s3.us-east-1.amazonaws.com`. That works, but the host is not
  documented, so apps that allow-list outbound hosts (as we do, to avoid sending the API key anywhere
  else) have to discover it.
- **Suggestion:** document the hosted-content host and its lifetime next to `size_exceeded`.
- **Priority:** Low.
