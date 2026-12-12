# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Breaking changes come with an **Upgrade note**.

## [Unreleased]

### Changed

- New receipt look across the app, the share images and the reel: white receipts with torn edges
  on a warm desk, Instrument Serif for the big numbers and words, PT Mono for labels, blue kicker
  labels and an ink stamp on each card. The progress screen prints as a receipt, the cards play as
  a story with a segmented progress bar and "Skip to summary", and a new summary shows the whole
  year at a glance. Muted text is a step darker (`#6B6A66`) so it keeps 4.5:1 on the desk.
- "How AI sees you" leads with the best rank (for example "#1 on ChatGPT, for 2 of 3 buyer
  questions") when an answer ranks the startup; otherwise with the mention count, as before.

### Added

- "Top shippers of 2026" board on the home page: the startups we've wrapped that shipped the
  most this year, each linked to its Wrapped (top 20, `WRAPPED_BOARD_SIZE`; hide a domain with
  `WRAPPED_BOARD_HIDE`). Shows once enough startups are wrapped, like the count. The daily-limit
  screen now points to it.
- Share loop fixes: "Share on X" now tags @olostep (the share reward needs the tag) and, when the
  startup ranks in the top half, adds "Shipped more than N% of the M startups wrapped so far".
  "Share on LinkedIn" copies a caption first and says how to tag Olostep, since LinkedIn's share
  link can't carry text. A share click opens the reward form.
- The rank also goes on both share images when it is 50% or more (`WRAPPED_SHARE_RANK_MIN_PERCENT`);
  a lower rank stays on the page only.
- Share clicks by button (`x`, `linkedin`, `native`, `copy`, `image`, `story`) in the admin usage
  endpoint as `shares` (`POST /api/shares`; at most 30 per visitor a day,
  `WRAPPED_SHARES_PER_IP_PER_DAY`).
- A "Wrap your startup" bar on Wrapped pages for visitors who arrived from a shared link.
- The home page has a share image and `twitter:site`, so a shared home link shows a card.
- Wrapped page views by channel: the admin usage endpoint now has `views`, counting visits that
  landed on a Wrapped page (`x`, `linkedin`, `dm`...), whether or not they made one, so you can see
  if a DM or post was opened. Sent once per visit; at most 30 per visitor a day
  (`WRAPPED_VIEWS_PER_IP_PER_DAY`); only counts, no names or IPs.
- Where wraps come from: each new Wrapped is counted by channel (`?ref=` or `utm_source` on the
  link, else the referring site: x, linkedin, whatsapp, dm, email, community, other, direct) and by
  first page (`receipt` = made after opening someone's shared Wrapped). Shown per day in
  `/api/admin/usage` as `sources` and `entries`. "Share on X" and "Share on LinkedIn" links now carry
  `?ref=x` and `?ref=linkedin`. Kept in sessionStorage until a Wrapped starts; no cookies.
- Home page: "N startups wrapped so far" under the form, once at least `WRAPPED_COMPARE_MIN` (25)
  startups have a Wrapped this year. Refreshed every 5 minutes.
- Share reward: under "Share your receipt", people who post their Wrapped on X or LinkedIn and tag
  Olostep can claim 1,000 free credits with their Olostep account email and the post link. First
  100 claims, one per account, until 31 January 2027; the credits expire after 3 months. Claims are
  reviewed and credited by hand through `/api/admin/claims`. At most 5 claims per network per day.

- Things shipped per month: the pipeline now counts the shipped card by month (`byMonth`), shown
  as a small bar chart on the card, the summary and the reel. Older Wrapped without it skip the
  chart.
- "More than N% of the startups we’ve wrapped": each finished Wrapped adds its shipped count to a
  board for its year, and the shipped card, summary and reel compare with it once
  `WRAPPED_COMPARE_MIN` (default 25) other startups are on it.
- "Wrap a rival": a button on the result page and a start form for a competitor's site.
- The reel loops: its last frame dissolves back into its first.
- Optional sound for the story: a "Sound off/on" button plays a quiet loop with a whoosh and a
  printer tick on every card and a hit as each reveal lands. Off by default.
- The reel is tighter and moves like a story: 27.5 s, a 2 s intro that shows the headline number
  straight away, a segmented progress bar, receipts that slide in with a printer tick and push in
  slowly, and a call to action at the end.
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

- "What you shipped" finds the changelog even when the site map leaves it out: links on the
  homepage are also used to pick listing pages (zed.dev's map listed `/releases/stable` on one run
  and not the next). Entries on a listing that isn't a section's landing page are now counted too.
- `WRAPPED_CACHE_DAYS=0` (reuse off) no longer fails every new Wrapped: Redis refused the reuse
  pointer's 0-second expiry. The in-memory store now refuses it too, so tests catch it.
- "What you shipped" counts changelog entries and blog posts only. Docs and product pages dated
  this year were usually just updated, and gave neon.com 925 "shipped" docs pages.
- Changelog and blog listing pages are read in full (up to 300,000 characters,
  `WRAPPED_MAX_CHARS_PER_LISTING`), not cut at 20,000: long release notes hid most of the year
  (raycast.com 4 → 11, cal.com changelog 6 → 44 in the recorded runs).
- The listing read for each kind is the section with the most pages (fly.io's /blog with 221 posts,
  not /news with 1), or its shortest page when it has no landing page (zed.dev/releases/stable).
- A calendar of bare dates on a changelog page (knock.app: one per day) no longer counts as 365
  entries.
- Roasts: three rounds of candidates instead of two before the fact-only fallback, a prompt that
  builds each joke on facts that belong together and never teases small numbers, and a review that
  also rejects garbled lines. In replays of 9 recorded sites, the fallback went from 4 to 0.
- `npm run wrapped:replay -- <domain> --verbose` prints the pipeline's log, including why roast
  candidates were rejected.
- Wrapped made in January cover the year that just ended (2026), not the new one, so the share
  reward period (until 31 January) gets full receipts. `lib/pipeline/year.ts`.
- Home page on phones: no more sideways scrolling (the hero column could grow past the screen, and
  the example receipt's stamp stuck out 16 px).
- "Your year in words" no longer counts cookie-banner class names ("osano-cm-toggle" was railway.com's
  word of the year) or other kebab-case markup; real hyphenated words like "end-to-end" still count.
- "Your year in words" no longer counts copy-link and copy-page buttons, month and weekday names, or
  button verbs ("edit", "add", "fix").
- "What you shipped" highlights: no anchor-link residue, no generic section headings ("What
  changed"), no dates as titles, no date prefix from URL slugs, no leading emoji.
- "Around the web" treats a domain the startup is named after (for example after a rename) as its
  own site.
- The story image says "wrote about you", like every other surface.
