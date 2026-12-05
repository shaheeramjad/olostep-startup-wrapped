# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Breaking changes come with an **Upgrade note**.

## [Unreleased]

### Added

- Wrapped pipeline: homepage, profile, site map and sitemaps, crawl, changelog and blog listings,
  "What you shipped", "Your year in words", "How AI sees you" (ChatGPT and Gemini parsers through
  `/v1/scrapes`), "Around the web" and the roast, run in parallel under a deadline.
- Next.js app: landing page, live progress, five swipeable cards, result pages at `/w/<slug>` with
  Open Graph images (1200 × 630 and 1080 × 1920), share to X and LinkedIn, downloads.
- Typed Olostep client following the house rules (key resolution, exact error messages, retry rule,
  timeouts, User-Agent from `package.json`).
- Limits: 3 new Wrapped per IP per hour, 100 new Wrapped per day, a per-domain lock, and a 7-day cache.
- Upstash Redis store for production; in-memory store for local development.
- Credits and LLM cost per day, and `GET /api/admin/usage` behind `ADMIN_SECRET`.
- Security: SSRF-safe URL validation, security headers with a strict CSP, hashed IPs, no secrets in logs.
- Demo mode (`WRAPPED_DEMO=1`) that replays recorded runs, and `npm run wrapped:replay`.
- Tests: unit, contract tests on recorded responses, README examples, a Playwright happy path, and live
  API checks behind an approval step.
- Result page reveals: count-ups, letter and word reveals, growing bars, rank stamps, clippings and
  a confetti finale on the roast. Each card plays once, when it is first shown; reduced motion
  turns them off.
- "Make your reel": a 1080 × 1920 MP4 (about 29 s) of the Wrapped with an original, generated
  soundtrack, made in the visitor's browser with WebCodecs (Mediabunny). H.264 and AAC, ready for
  Reels, TikTok, Shorts and LinkedIn. No server work and no credits.

### Changed

- AI engines default to ChatGPT only. Perplexity's parser times out, and Gemini's parser runs only
  through `/v1/batches` (not `/v1/scrapes`); turn either back on with `WRAPPED_AI_ENGINES`.
- Gemini is asked through one `/v1/batches` batch (all questions, read back with `/v1/retrieve`).
  A 3-question batch takes about 2.5 to 3 minutes, so it needs `WRAPPED_AI_TIMEOUT_SECONDS=200`
  and stays off by default.

### Fixed

- "Your year in words" no longer counts copy-link and copy-page buttons, month and weekday names, or
  button verbs ("edit", "add", "fix").
- "What you shipped" highlights: no anchor-link residue, no generic section headings ("What
  changed"), no dates as titles, no date prefix from URL slugs, no leading emoji.
- "Around the web" treats a domain the startup is named after (for example after a rename) as its
  own site.
- The story image says "wrote about you", like every other surface.
