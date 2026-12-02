# AGENTS.md

Rules for coding agents (and humans) working in this repository.

## Commands

- `npm test`: unit, contract and README-example tests. No network, no credits. Run before finishing.
- `npm run lint && npm run typecheck && npm run format:check`
- `npm run test:e2e`: Playwright against the production build in demo mode (run `npm run build` first).
- `npm run dev:demo`: the app on recorded runs, no keys needed.
- `npm run wrapped:replay -- <domain>`: rebuild a recorded Wrapped with the current code.
- `npm run wrapped -- <url>` and `npm run test:live` **spend real Olostep credits**. Do not run them
  unless a maintainer asks.

## Architecture rules

- Layers: `app/` and `components/` (UI) → `lib/jobs` (application) → `lib/pipeline` (steps) →
  `lib/olostep`, `lib/llm`, `lib/store` (integrations). Imports only go down this list.
- All Olostep HTTP goes through `lib/olostep/client.ts`. ESLint blocks `fetch(` in `lib/` and `app/`.
- Steps receive dependencies (`StepContext`), never import implementations. Keep pure logic pure
  (`lib/pipeline/parse/`, `shipped.ts`, `themes.ts`).
- External data (Olostep, LLM, env, stored records) is validated with zod at the boundary. No `any`.
- Limits and numbers live in `lib/config/limits.ts` and `lib/olostep/defaults.ts`; do not invent new ones.
- Design values live in `lib/theme/tokens.ts`; follow `docs/design.md`.

## Product rules

- Every fact on a card keeps its source URL. Estimates say "about". Never present an estimate as exact.
- User-facing text says "credits", never "requests", and never names an Olostep competitor (a user's own
  competitors on their "How AI sees you" card are their data and are fine).
- Never fetch social profiles. Never log API keys, raw IPs or page content.
- The roast stays kind: deterministic checks and moderation are not optional.

## UI conventions (olostep-website's AGENTS.md, as given in the project brief; not verified against that repo)

- Modals render in a portal with `z-[9999]`; transitions use `duration-200`; clickable elements get
  `cursor-pointer`.
- Icons: Lucide, 16 or 20 px, stroke width 1.75.
- Check every UI change at 390 px and 1440 px.

## Git

- Conventional commits, small and focused. Never commit `.env*` files (except `.env.example`), keys,
  or fixtures that contain account identifiers.
- Do not use `git mv` in agent sessions that leave committing to a human: it stages the rename with
  the old content, and later edits can be left out of the commit.
