# ADR 0002: A small typed Olostep client instead of the `olostep` npm SDK

- Status: accepted, 2026-12-02 (confirmed by the maintainer in Phase 1)

## Context

The house conventions require exact error messages, retries only on 429/502/503/504 and network
failures (2 retries, 1 s then 2 s), a timeout on every call, a User-Agent read from `package.json`,
and unit tests against a fake HTTP layer. The brief says to use the official SDK if it can keep those rules.

## Decision

`lib/olostep/client.ts` is the only code that talks HTTP to Olostep. It takes `fetch` and `sleep` by
injection, validates every response with zod, and exposes the SDK's resource names
(`scrapes.create`, `maps.create`, `crawls.create/get/pages/waitTillDone`, `searches.create`, `retrieve`)
plus `hosted()` for `size_exceeded` results.

## Alternatives considered

- **`olostep@1.2.2` (current npm release)**: retries every error including 401/402 (the error is
  thrown inside the retried `try`), maps HTTP 401 to "blacklisted domain", hard-imports `node-fetch`
  (no fake HTTP layer), and uses its own error strings. Wrapping it would mean fighting each rule.
- **Wait for `olostep@1.2.3`**: fixes the retries but still imports `node-fetch` directly. Blocks the project.

## Consequences

- About 300 lines we own, with 40+ tests on the house rules.
- Switching to the SDK later is mechanical (same method names); `OLOSTEP_FEEDBACK.md` items 5-6 ask for
  the changes that would make it possible.
