# ADR 0004: One storage interface, Upstash Redis in production, memory locally

- Status: accepted 2026-12-01; implemented in Phases 3 and 4 (`lib/store/`)

## Context

We store finished Wrapped results (90 days), a per-domain cache pointer (7 days), job progress, rate
limit counters and daily credit totals. Local development and tests must work with no external service.

## Decision

A small `Store` interface in `lib/store/` with two implementations: Upstash Redis (REST, works on
serverless) and in-memory. Values are zod-validated when read.

## Alternatives considered

- **Postgres**: relational features we don't need, plus migrations and a connection pool on serverless.
- **Vercel Blob / KV only**: KV is Upstash underneath; Blob does not do counters or TTLs.

## Consequences

- About 20 KB per Wrapped; the Upstash free tier holds thousands.
- Swapping storage means one new adapter.
