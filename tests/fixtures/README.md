# Test fixtures

`recorded/<domain>/` holds one real Wrapped run, made with `npm run wrapped -- <url> --record`:

- `olostep.json`: every Olostep request and response, in order. The API key is never recorded; team ids
  that appear in some error messages are replaced with `team_REDACTED`.
- `llm.json`: each LLM task's structured output and token usage (never the prompts, which contain pages).
- `meta.json`: the URL, the time it was recorded, and the limits used.

Two things are trimmed to keep the files small. Neither changes what the pipeline sees:

- GEO parser output drops `raw_response`, a large field we never read.
- Sitemaps drop `hreflang` alternate links and translated URLs (`/de/…`, `/pt-BR/…`), which the
  pipeline skips. cal.com's sitemap went from 14 MB to under 2 MB.

`tests/contract/recorded-runs.test.ts` replays each recording through the real pipeline (no network,
no credits) and snapshots the key results. `npm run wrapped:replay -- <domain>` writes the full Wrapped.
