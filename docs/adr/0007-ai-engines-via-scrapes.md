# ADR 0007: Ask AI engines through `/v1/scrapes` with a parser, not batches

- Status: accepted, 2026-12-02

## Context

Olostep's GEO parsers (`@olostep/chatgpt-results`, `@olostep/perplexity-results`,
`@olostep/gemini-results`) are documented with `/v1/batches`, whose processing time is "roughly
constant, up to 20-25 minutes".

## Decision

One `POST /v1/scrapes` per engine and question, with `formats: ["json"]` and `parser: { id }`, all in
parallel, each with a total budget of 120 s including retries (`WRAPPED_AI_TIMEOUT_SECONDS`). Engines
succeed or fail independently; the card names the ones that did not answer.

## Evidence (2026-12-01 and 2026-12-02)

- ChatGPT parser via scrapes: answered 18 of 18 calls across 6 Wrapped runs, 2 credits each; the one
  call we timed took 45 s.
- A one-item Perplexity batch: still 0 of 1 after 25 minutes.
- Perplexity parser via scrapes: HTTP 504 after about 105 s on 18 of 18 calls.
- Gemini parser: HTTP 403 `approval_required` on 18 of 18 calls (access requested from Olostep).

## Consequences

- Measured: a Wrapped takes 138-156 s while Perplexity times out (its 120 s budget is the critical path).
  Estimated without Perplexity: about 75 s (crawl finishes at 40-65 s; ChatGPT at about 45-60 s).
- If batches become fast for small jobs, this can move back without changing the card.

## Update 2026-12-05

Olostep confirmed that the Gemini parser (`@olostep/gemini-results`) is enabled only on
`/v1/batches`, not on `/v1/scrapes`, for every account; the advice is to start a batch of one. That
explains the 403 `approval_required`.

Gemini is now called through `/v1/batches` (`ENGINES.gemini.via = 'batch'`): one batch per run with
every question (`custom_id` q1, q2, …), polled every 5 s within the AI budget, then each item's JSON
read with `/v1/retrieve`. A started batch is always counted in the credits, even if we stop waiting.

Measured on 2026-12-05: a one-question batch took 91 s (3 credits); a three-question batch took about
2.5 to 3 minutes (9 credits), so it did not finish inside the 120 s AI budget. Gemini therefore stays
off by default. It can be turned on with `WRAPPED_AI_ENGINES=chatgpt,gemini` and
`WRAPPED_AI_TIMEOUT_SECONDS=200`, at the cost of slower Wrappeds. The other option, filling Gemini's
answers in after the Wrapped is ready, is not built.
