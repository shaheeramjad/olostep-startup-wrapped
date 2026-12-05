# ADR 0001: Next.js (App Router) + TypeScript, on Vercel

- Status: accepted, 2026-12-01
- Deciders: maintainers

## Context

Startup Wrapped is a small public web app: a landing page, a long-running job (about two minutes),
public result pages with Open Graph images, and a few JSON endpoints. It must be cheap to host,
easy to fork, and familiar to the engineers Olostep wants to reach.

## Decision

Next.js App Router with TypeScript in strict mode and Tailwind CSS, deployed on Vercel. All Olostep and
LLM calls run server-side (route handlers), so API keys never reach the browser. Share images use
`@vercel/og`.

## Alternatives considered

- **Remix / React Router**: equally capable; smaller audience among the developers we target.
- **Astro + a separate API**: great for static pages, but the job, polling and OG images need a server anyway.
- **A Python backend** (like Olostep's Python examples): a second language and deployment for a UI-first project.

## Consequences

- One repo, one deploy, `Deploy to Vercel` button in the README.
- Function duration limits shape the job model (ADR 0003).
