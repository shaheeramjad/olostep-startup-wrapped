# Security

## Reporting a problem

Please report security problems privately by opening a
[private security advisory](https://github.com/shaheeramjad/olostep-startup-wrapped/security/advisories/new),
with steps to reproduce. Please do not open a public issue.

## What the app does to stay safe

- **SSRF:** a submitted URL must be a public http(s) website: no other schemes, IP literals (in any
  notation), ports, credentials, local or unknown suffixes, or blocked domains; its DNS answer must
  not include private, loopback, link-local or metadata addresses. Our server never fetches the URL
  itself: Olostep does. Tests: `tests/unit/validation.test.ts`.
- **Scope:** only the startup's own website, public search results and AI-engine answers are read.
  X, LinkedIn and other social profiles are never fetched; a handle is display text only.
- **Secrets:** API keys come from environment variables only, are never sent to the browser, and are
  redacted from logs. The client refuses to send a request without a key (no `Bearer undefined`).
  Olostep's hosted large results are downloaded without the API key, from Olostep's storage host only.
- **Abuse and cost:** per-IP rate limit, a global daily cap, a per-domain lock, and a 7-day cache.
  IPs are stored only as salted hashes.
- **LLM output:** page text and AI answers are passed to the model as fenced data; the roast is checked
  deterministically and by a moderation call that fails closed, with a safe fallback line.
- **Headers:** a Content Security Policy that allows no other origins, HSTS, `X-Frame-Options: DENY`,
  `nosniff`, a strict referrer policy and a restrictive permissions policy (`next.config.ts`). The CSP
  allows inline scripts because Next's bootstrap scripts are inline on prerendered pages; there are no
  third-party scripts and user input is never rendered as HTML.
- **Admin endpoint:** `/api/admin/usage` does not exist unless `ADMIN_SECRET` is set, and compares the
  bearer token in constant time.
- **CI:** read-only token, actions pinned to commit SHAs, `pull_request` only, secrets only in an
  environment that needs a reviewer, `npm ci --ignore-scripts`, and a dependency audit.

## Supported versions

The latest release on `main`.
