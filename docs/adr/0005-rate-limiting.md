# ADR 0005: Rate limits and a daily cap in the app, on the same store

- Status: accepted 2026-12-01; implemented in Phase 4 (`lib/limits/`, `lib/usage/`)

## Context

Every new Wrapped costs about 95 Olostep credits (measured). Defaults: 3 new Wrapped per IP per hour,
100 new per day in total; cached results are free and unlimited.

## Decision

`@upstash/ratelimit` sliding window per hashed IP, a daily counter keyed by UTC date, and the per-domain
in-flight lock, all through the store interface (memory versions locally). Limits come from
`lib/config/limits.ts` and env.

## Alternatives considered

- **Vercel WAF rules**: coarse, plan-dependent, and cannot express "new Wrapped only" (cache hits are free).
- **Middleware-only limits**: run before we know whether the request is a cache hit.

## Consequences

- The cap counts only jobs that will spend credits.
- IPs are hashed with a server salt and never stored or logged raw.
