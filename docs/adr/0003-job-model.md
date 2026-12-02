# ADR 0003: Background job with `after()`, progress in the store, polling

- Status: accepted 2026-12-01; implemented in Phase 3 (`lib/jobs/`)

## Context

A Wrapped takes 1.5 to 2.5 minutes, measured (most of it waiting for AI-engine answers). The page must
show live progress, survive a closed tab (the shared link should still work), and never run the same
expensive job twice.

## Decision

`POST /api/wrapped` validates, checks the cache and limits, creates a job and returns `202 { jobId, slug }`;
Next's `after()` runs the pipeline, which writes each `ProgressEvent` and partial card to the store. The
browser polls `GET /api/wrapped/[id]` every 1.5 s. The pipeline enforces its own deadline (240 s by
default, `WRAPPED_DEADLINE_SECONDS`), so it finishes inside a 300 s function limit.

## Alternatives considered

- **One long SSE response**: work dies with the connection; a refresh restarts it and spends credits again.
- **A queue service (QStash, Inngest, Vercel Workflow)**: most robust, one more account. The upgrade path
  if runs outgrow one function.

## Consequences

- Needs a function `maxDuration` of 300 s. Vercel's docs (updated 2026-08-24) give Hobby a 300 s default and maximum with Fluid Compute, which is on by default for new projects; `after()` work shares that limit.
- An in-flight lock per domain stops duplicate jobs.
