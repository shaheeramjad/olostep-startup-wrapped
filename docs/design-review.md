# Design review, Phase 3

Three rounds of screenshots of every state at 390 px and 1440 px (`scripts/screenshots.ts`, demo mode),
reviewed as a senior designer would. Final screenshots: [`screenshots/phase-3/`](screenshots/phase-3/).
Side-by-side comparisons: [`screenshots/before-after/`](screenshots/before-after/).

## Findings and fixes

| #   | Screen           | Finding                                                                              | Fix                                                                                                                                  |
| --- | ---------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Landing, desktop | Headline broke as "Your startup's year, / wrapped": a one-word orphan                | `text-balance` and a wider measure: "Your startup's / year, wrapped"                                                                 |
| 2   | Landing, phone   | 20 px lead paragraph ran four heavy lines and competed with the headline             | 16 px on phones, 20 px from 640 px; `text-pretty`                                                                                    |
| 3   | Landing          | "https://" in PT Mono next to a sans placeholder looked accidental                   | Same sans as the placeholder (as on olostep.com)                                                                                     |
| 4   | Landing          | Example chips in 12 px PT Mono spaced oddly ("cal .com")                             | 14 px sans                                                                                                                           |
| 5   | Landing          | The code sample overflowed its window at 1440 px                                     | Shorter example query                                                                                                                |
| 6   | Result           | The domain under the title in 12 px PT Mono had the same odd spacing                 | Sans                                                                                                                                 |
| 7   | Result           | `How we made this` said "66m 36s"                                                    | Real bug: total duration mixed a pinned clock with the wall clock. Durations now use one monotonic timer; under a minute reads "13s" |
| 8   | Share, landscape | "About" collided with the domain; the roast sat on the footer rule                   | Hook 200 → 180 px, "About" smaller than the label, roast 30 → 28 px                                                                  |
| 9   | Share, story     | Header and footer sat where story apps draw their progress bar and reply bar         | Content inside a 220 px top / 340 px bottom safe zone                                                                                |
| 10  | Share, story     | Roast touched the footer rule after #9                                               | Satori shrinks flex children by default; the footer block is `flexShrink: 0` with a 56 px gap                                        |
| 11  | Failed run       | Title and body said the same thing twice                                             | Title says what happened, body says what to do                                                                                       |
| 12  | Partial result   | "One card is missing this time. Each one says why."                                  | Singular and plural copy                                                                                                             |
| 13  | Unavailable card | One short note floating in the middle of a tall empty card read like a loading error | Top-aligned: icon, "Nothing here this time", the reason                                                                              |
| 14  | Landing, a11y    | Lighthouse: links inside sentences relied on colour alone (WCAG 1.4.1)               | Inline links are always underlined                                                                                                   |

## What turned out not to be a bug

Round 1 looked as if the carousel scrolled to the wrong card and dimmed the active one. Measuring the
real page (scroll position, slide opacity and the selected dot after each click and after a resize)
showed it behaves correctly. The bad images came from the capture: Playwright's element screenshots
scroll the element into view, which moves the carousel's inner scroll, and full-page captures
render the carousel's opacity inconsistently. The screenshot script now clips a viewport capture
instead. Making the track the slides' `offsetParent` (`relative`) was kept as a guarantee that
positions are measured inside the scrolling track, but there is no honest before/after for it.

## Measured

- Lighthouse, landing page, production build: **mobile 99 performance / 100 accessibility / 100 best
  practices / 100 SEO** (LCP 1.7 s, CLS 0); desktop 100 / 97 before fix #14 (re-measured on mobile after it).
- Playwright happy path (`e2e/happy-path.spec.ts`) passes on a phone (Pixel 7) and a 1440 px desktop.
- The share image passes the thumbnail test: at 600 px wide the hook number and its label read at a glance.

## Not done in Phase 3

- Rate-limited and daily-cap screens: the limits arrive in Phase 4, and their screens are designed in
  `docs/design.md` §7.
- Screenshots of real (non-demo) runs: Phase 5.
