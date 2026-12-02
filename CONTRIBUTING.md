# Contributing

Thanks for helping. Issues and pull requests are welcome, from small copy fixes to new cards.

## Setup

```bash
npm ci
cp .env.example .env.local   # keys are optional for most work
npm run dev:demo             # the full app on recorded runs, no keys, no credits
```

Node.js 22 (see `.nvmrc`) and npm.

## Before you open a pull request

```bash
npm run lint && npm run typecheck && npm run format:check
npm test              # unit, contract and README-example tests: no network, no credits
npm run test:e2e      # Playwright against the production build in demo mode
```

- New logic gets tests. Use the fakes in `tests/helpers/fakes.ts` or a recorded fixture; never a live call.
- Changing card logic? `npm run wrapped:replay -- resend.com` shows the result on a real recorded run.
- UI changes: add screenshots at 390 px and 1440 px (`npx tsx scripts/screenshots.ts <dir>` with a
  demo server running), and follow [docs/design.md](docs/design.md).
- Commits follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`,
  `docs:`, `test:`, `refactor:`, `chore:`), small and focused.
- User-facing text says "credits" (never "requests"), says "about" for estimates, and never names an
  Olostep competitor.

## How CI works

- **CI** (every pull request and push to `main`) runs lint, types, formatting, tests with coverage, the
  production build, a dependency audit (non-blocking for now) and the Playwright test. It needs no
  secrets, so it runs on fork pull requests too. It uses `pull_request`, never `pull_request_target`.
- **Live API** runs a couple of real Olostep calls (about 1 credit) on pushes to `main`, or by hand,
  only after a maintainer approves the `live-api` environment. To check a fork's pull request against
  the live API, a maintainer reviews the diff (scripts, tests, workflows, new dependencies) and runs
  the workflow with its number.
- The production build needs no secrets, so CI builds it directly; Vercel's preview deployment is an
  extra check, not the only one.

## Recording new fixtures

`npm run wrapped -- https://site.com --record` runs a real Wrapped (about 95 credits) and saves the
Olostep responses and LLM outputs to `tests/fixtures/recorded/<domain>/`, with the API key never
written and account ids redacted. Check the files before committing them.

## Code of conduct

Be kind and assume good intent. Maintainers may remove comments or contributions that are not.
