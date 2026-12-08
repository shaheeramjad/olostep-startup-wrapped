# Design

How Startup Wrapped looks, reads and behaves. Every value here comes from
[`lib/theme/tokens.ts`](../lib/theme/tokens.ts), which records where each one was read on olostep.com.
If this document and the tokens disagree, the tokens win and this document is fixed.

## 1. Principles

1. **The card is the product.** Everything else (landing, progress, panels) is quiet so the cards and
   the share image can be loud. One big number or line per card.
2. **Real numbers, honestly labelled.** Every number is a count we made or a figure Olostep returned.
   Estimates say "about". Every fact links to its source. A missing card says why, plainly.
3. **A receipt, in Olostep's colours.** Each result is printed on a white receipt with torn edges,
   lying on a warm desk. Olostep's blue and navy, near-black type at regular weight, a serif for
   the one big number or word, PT Mono for labels. One soft shadow lifts the receipts; nothing
   else glows. No gradients, glass, emoji or sparkle icons. The page, the share images and the
   reel use the same look, so a shared image looks like the page it links to.
4. **Plain copy, playful only in the roast.** Short sentences. Specific verbs. No "unlock",
   "seamlessly", "AI-powered" or "magic".
5. **Phone first.** Most people open a shared link on a phone. Every screen is designed at 390 px and
   then widened.

## 2. Colour

| Token                   | Value                 | Use                                                                                  | Never                                                                          |
| ----------------------- | --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `primary`               | `#1369E6`             | Primary button, the hook number on cards and share images, focus ring, progress      | Body text, large fills, more than one element per view competing for attention |
| `primaryPressed`        | `#0F57C2`             | Button hover/pressed; **text links and any blue text on tinted backgrounds** (6.6:1) |                                                                                |
| `primarySoft`           | `#E7F2FA`             | Selected chip, current step background                                               | Text background for `primary` text (4.4:1 fails AA)                            |
| `heading`               | `#26251E`             | Headlines, card numbers that are not the hook                                        |                                                                                |
| `text`                  | `#333333`             | Body copy (12.6:1)                                                                   |                                                                                |
| `muted`                 | `#6B6A66`             | Secondary text, labels, placeholders (5.4:1 on white, 4.8:1 on desk)                 | Anything smaller than 12 px                                                    |
| `subtle`                | `#8A8A8A`             | Disabled controls only (3.5:1)                                                       | Any readable text                                                              |
| `border` / `borderSoft` | `#E5E7EB` / `#EFEFEF` | Hairlines, card and input borders                                                    |                                                                                |
| `surface` / `paper`     | `#FFFFFF` / `#FAF9F7` | Page / alternating sections and share-image background                               |                                                                                |
| `navy`                  | `#0A2540`             | Code window, the roast card, AI tile, reel panel, wordmark                           | Buttons                                                                        |
| `desk`                  | `#F4F1EA`             | Page background; the surface receipts lie on (page, share images, reel)              | Inside a receipt                                                               |
| `rule`                  | `#D9D4C7`             | Dashed rules between receipt sections                                                | Text                                                                           |
| `primaryLight`          | `#7FB2FF`             | Blue accents on navy and blue (7.2:1 on navy)                                        | On white or desk (too light)                                                   |
| `success`               | `#16A34A`             | Check icons for finished steps (icon only, 3.3:1)                                    | Text                                                                           |
| `danger`                | `#DC2626`             | Validation and error text (4.8:1)                                                    | Decoration                                                                     |

Light theme only: olostep.com has no dark theme.

## 3. Type

- **UI:** the system stack olostep.com uses (`system-ui, -apple-system, "Segoe UI", Roboto, …`).
- **Display:** Instrument Serif (OFL, regular and italic) for the big number or word on a card,
  headlines and the roast. Never body text. Italic in blue marks the word to look at.
- **Labels, code, URLs, endpoint chips (`/v1/maps`):** PT Mono, as olostep.com loads it. Receipt
  header lines and tile labels are PT Mono caps.
- **Share images:** Instrument Serif, PT Mono and Roboto (Satori needs font files; see
  `assets/fonts/`).
- Headings use weight 400-500 like olostep.com's `h1` (40/47, weight 400). Numbers use 500-600.
  Nothing above 600 except the share image hook (600).

| Step    | Size / line height | Use                                                 |
| ------- | ------------------ | --------------------------------------------------- |
| xs      | 12 / 16            | Chips, captions, footnotes                          |
| sm      | 14 / 20            | Labels, secondary text, buttons                     |
| base    | 16 / 26            | Body                                                |
| lg      | 20 / 28            | Card titles, lead paragraphs                        |
| xl      | 24 / 32            | Section headings                                    |
| 2xl     | 32 / 38            | Mobile page title                                   |
| 3xl     | 48 / 54            | Desktop page title                                  |
| display | 104-128 / 0.9      | The hook number or word inside a card, in the serif |

Body text never runs wider than 65 characters (`max-w-[65ch]`).

## 4. Space, layout, shape

- **4 px grid.** Paddings and gaps use 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Gutters:** 16 px on phones, 24 px from 640 px, 32 px from 1024 px.
- **Widths:** page content max 1120 px; reading column 640 px; Wrapped card 560 px max.
- **Radii:** 0 (receipts, tiles, kickers), 4 (chips), 6 (inputs), 14 (the URL field), pill
  (buttons).
- **Elevation:** receipts and summary tiles get one soft lift (`.receipt-lift`); everything else is
  flat with a 1 px border. The primary button keeps olostep.com's shadow.
- **Icons:** Lucide, 16 px in text and buttons, 20 px standalone, stroke width 1.75. Icons support a
  label; they never replace one.

## 5. Components

| Component                                 | Spec                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Primary button**                        | Pill, `primary` fill, white 14/20 weight 500, height 44 (48 on the main form), padding 0 20, the site's button shadow. Hover `primaryPressed`; press scales to .98 over 150 ms; disabled `subtle` text on `#F3F4F6`; loading keeps width and shows a spinner + "Starting…".                                                                                                                                                                                                 |
| **Secondary button**                      | Pill, white, 1 px `border`, `text` colour. Hover `paper`.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Text link**                             | `primaryPressed`, underline on hover, offset 3 px.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **URL window**                            | Echoes olostep.com's input window: white, 1 px `border`, radius 10, a 32 px title bar with three 8 px `#E5E7EB` dots, then the input row: `https://` prefix in `muted` PT Mono, the input, and a round 40 px blue submit button with an arrow icon (labelled "Make my Wrapped" for screen readers and as text from 640 px).                                                                                                                                                 |
| **Input**                                 | Height 48, 16 px text (no iOS zoom), placeholder `muted`. Focus: 2 px `primary` ring at 30% plus border `primary`. Error: border `danger`, message below in 14 px `danger` with an icon, linked by `aria-describedby`.                                                                                                                                                                                                                                                      |
| **Endpoint chip**                         | PT Mono 12/16, `paper` background, 1 px `borderSoft`, radius 4, padding 2 6. Used wherever we name an Olostep endpoint.                                                                                                                                                                                                                                                                                                                                                     |
| **Step row (progress)**                   | 20 px status icon (empty circle → spinner → `success` check; dash for skipped; alert for failed), label 16/26, endpoint chip, right-aligned duration in `muted` tabular figures. Current step sits on `primarySoft`.                                                                                                                                                                                                                                                        |
| **Receipt** (`components/ui/Receipt.tsx`) | White slip with zigzag top and bottom edges (a CSS mask, `.receipt`) on the desk, lifted by `.receipt-lift`. A PT Mono header line ("RESEND.COM · 2 / 5") over a dashed rule. `tone="dark"` is the navy slip for the roast.                                                                                                                                                                                                                                                 |
| **Kicker**                                | The blue label block above a card's hook ("What you shipped"): `primary` fill, white 14 px. On navy: `primaryLight` fill, navy text.                                                                                                                                                                                                                                                                                                                                        |
| **Stamp** (`components/ui/Stamp.tsx`)     | A round ink stamp, `primary` on `primarySoft`, text around the ring and a short value in the serif, pressed on crooked after the reveal. Decorative and `aria-hidden`: its fact is always in the card's text. 72% size on phones.                                                                                                                                                                                                                                           |
| **Wrapped card**                          | A receipt, min height 560. Header line, kicker, the hook (serif display, "about" in italic `muted` for estimates), line items with a blue ✳, dashed sections, then a PT Mono footer with the endpoints.                                                                                                                                                                                                                                                                     |
| **Unavailable card**                      | Same frame; the eyebrow and title stay; body is the friendly note in `muted` with a small info icon. Never an error colour: a missing card is normal.                                                                                                                                                                                                                                                                                                                       |
| **Story (carousel)**                      | Native horizontal scroll with `scroll-snap-type: x mandatory` (real swipe on phones, trackpad on desktop), cards 88% of the width on phones so the next one peeks, 560 px on desktop. Above: a segmented progress bar that is also the tab list (`role="tablist"`), filled up to the current card. Below: previous and next (44 px round) around a dark "Skip to summary" pill. Arrow keys move one card. Cards do not advance on their own: people read at their own pace. |
| **Summary** (`components/Summary.tsx`)    | The year at a glance after the story: a bento grid of receipt-paper tiles (shipped in blue, ChatGPT rank in navy, word, write-ups, phrase, the receipt's pages, credits and time, and the roast across the bottom). Tiles for missing cards are left out. 4 columns from 1024 px, 2 on phones.                                                                                                                                                                              |
| **Share bar**                             | Buttons: "Share on X", "Share on LinkedIn", "Copy link" (label changes to "Copied" for 2 s, announced via `aria-live`), "Download image" (landscape) and "Download story".                                                                                                                                                                                                                                                                                                  |
| **Disclosure ("How we made this")**       | Native `<details>` with a chevron that rotates 90° over 200 ms. Lists each card's endpoints, credits and sources.                                                                                                                                                                                                                                                                                                                                                           |
| **Notice**                                | Full-width strip, `paper` background, 1 px `borderSoft`, 14 px text with an icon. Used for "Made 2 days ago" (cached) and partial results.                                                                                                                                                                                                                                                                                                                                  |
| **Modal**                                 | Not used. If one is ever needed: portal, `z-[9999]`, transitions `duration-200`, `cursor-pointer` on everything clickable (olostep-website AGENTS.md).                                                                                                                                                                                                                                                                                                                      |

## 6. Motion

- 150 ms for presses and hovers, 200 ms for state changes (step done, chevron), 250 ms for card
  entrance. Easing `cubic-bezier(0.2, 0, 0, 1)` for interface motion.
- Steps: the check icon scales from .8 and fades in.
- **Result reveals.** The result page is the one place motion is part of the content: each card
  plays a short reveal (about 1–3 s) once, the first time it becomes the active card, so swiping
  feels like opening the next part of the year. All CSS (`wr-*` classes in `app/globals.css`, helpers
  in `components/cards/motion.tsx`): no animation library, nothing waits for JavaScript.
  - Header: the startup's name drops in letter by letter.
  - What you shipped: the number counts up from 0, type chips pop in, the latest entries rise.
  - Your year in words: the top word drops in letter by letter, bars grow and their counts count up,
    phrases pop in.
  - How AI sees you: the mention count counts up, each answer rises in turn and its rank lands like
    a stamp; a #1 rank gets a ring.
  - Around the web: results slide in like clippings, slightly tilted, then settle.
  - The roast: the quote mark wiggles, the roast comes into focus word by word, and a burst of
    confetti in the brand blues goes off as the last word lands. The prediction follows.
- **Month chart** (`components/cards/MonthChart.tsx`): things shipped per month on the shipped
  card, its summary tile (compact, white on blue) and the reel's shipped scene. One series in
  `primary`, so no legend: the caption names it and the busiest month. Thin bars rounded at the
  top, anchored to a baseline, growing in one after another; a tooltip per month on hover (the
  whole column is the target); a hidden table for screen readers.
- **Comparison** (`lib/compare.ts`): "More than 82% of the 140 startups we’ve wrapped for 2026"
  under the shipped count, in the summary and in the reel. Each finished Wrapped puts its count on
  a board for its year (one entry per domain); pages read the rank live. Rounded down, never
  100%, and hidden until `WRAPPED_COMPARE_MIN` other startups (25) are on the board.
- **Wrap a rival** (`components/RivalPanel.tsx`): a "Wrap a rival" button by the summary title
  jumps to the start form again, for a competitor's website. It names the products AI answers
  gave next to the startup, as a prompt; the founder types the site (a name is not a URL).
- **The reel** (`lib/reel/`, `components/reel/`): 1080 × 1920, 30 fps, 27.5 s on a 120 BPM grid
  so every cut lands on a beat. It hooks in the first 2 s: a blue intro where the name drops in
  letter by letter and the headline number arrives as a teaser ("about 67 things shipped in
  2026"). Then one scene per card, story style: a segmented progress bar at the top (decoration
  only, so it may sit under an app's overlay), each receipt slip slides up onto the desk with a
  printer tick, pushes in slowly while it plays, and leaves upwards under the bar on the cut. Each
  slip has the page's header line, kicker, serif hook and a stamp pressed on after the reveal. The
  roast plays on navy with confetti on the drum roll's hit, and a blue "Get your startup's Wrapped"
  outro closes with the call to action, then dissolves back into the first frame (blue, the
  faint year) in the last 0.7 s while the music fades to silence, so a feed that loops it goes
  round without a jump. Missing cards are left out. Every line is on screen as
  text, so the reel reads the same with the sound off. Text stays between y = 300 and 1630 (clear
  of the app overlays). The soundtrack is generated from code (oscillators and noise): riser,
  drop, a whoosh and a printer tick on every cut, a hit on every reveal, a breakdown under the
  roast; about -16 LUFS, peaks near -1.5 dB.
- **Story sound** (`components/story/sound.ts`): off by default, turned on with the "Sound off/on"
  button above the story (browsers only allow audio after a tap, and most people browse muted).
  It uses the reel's instruments live: a quiet loop underneath, a whoosh and a printer tick on every
  card change, a hit when a card's number or word lands the first time it plays, and a drum roll
  into the roast's confetti. It pauses while the tab is hidden. The code loads only when the button
  is pressed, and the button is hidden where the browser has no Web Audio.
- Screen readers get plain text; animated copies are `aria-hidden`. Without JavaScript nothing is
  held back.
- `prefers-reduced-motion: reduce` removes transforms and delays and keeps only instant state changes.

## 7. Screens and states

| Screen                               | State                    | What the person sees                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Landing                              | Empty                    | Headline, one line of explanation, the URL window focused, "Add your name and handle" disclosure, three example sites as chips, then "How it works" and "Build this yourself".                                                                                                                                                       |
|                                      | Typing / invalid         | Validation runs on submit and on blur, not on every keystroke. Message under the window: the exact copy from `lib/validation/url.ts`.                                                                                                                                                                                                |
|                                      | Submitting               | Button shows a spinner and "Starting…"; the form is disabled.                                                                                                                                                                                                                                                                        |
|                                      | Cached                   | Goes straight to the result page, which shows a "Made N days ago" notice.                                                                                                                                                                                                                                                            |
|                                      | Rate limited / daily cap | The form is replaced by a short panel: "That's all the Wrapped we can make today" (or "for this hour"), when to come back, and a link to run your own copy from GitHub.                                                                                                                                                              |
| Progress (`/w/<slug>` while running) | Running                  | Title "Making {domain}'s Wrapped" and a receipt that prints as the run goes: the elapsed time on its header line, one PT Mono line per step with its endpoint, started lines rising in, pending ones faint. Steps finish independently, so the list shows parallel work honestly. `aria-live="polite"` announces each finished step. |
|                                      | Failed (whole run)       | The run error's copy (`lib/pipeline/run.ts`): unreachable, too small, not a startup site, or a generic "We couldn't finish this one" for key and credit problems. A "Try another site" button. Credits already spent are never mentioned to the visitor.                                                                             |
| Result                               | Complete                 | Intro ("Resend, your 2026, wrapped."), the story, the summary ("That's a wrap"), "Share your receipt" with the image preview, the reel panel on navy, "How we made this", "Build this yourself".                                                                                                                                     |
|                                      | Partial                  | Same, plus a notice: "Some cards are missing this time" with the unavailable cards showing their notes.                                                                                                                                                                                                                              |
|                                      | Not found                | "We couldn't find that Wrapped. Links last 90 days." and a link home.                                                                                                                                                                                                                                                                |

## 8. The cards

Each card answers one question with one big thing, then two or three supporting details.

| Card                  | Hook                                             | Support                                                                                                                                                                                      | Sources footnote                                               |
| --------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1. What you shipped   | "About 67" + "things shipped in 2026"            | Chips: "56 changelog entries", "11 blog posts". Up to 3 latest titles with dates (linked). Footnote: "Estimated from dates on your changelog and blog pages."                                | `/v1/maps`, `/v1/crawls`, `/v1/scrapes`                        |
| 2. Your year in words | The top word in quotes + "352 times on 35 pages" | The next 5 words as a list with thin `primarySoft` bars scaled to count; top phrases as chips.                                                                                               | `/v1/crawls`                                                   |
| 3. How AI sees you    | "Mentioned in 3 of 3 answers"                    | One row per question: the question in `muted`, engine name, and "#1" / "Not mentioned". "Also recommended: A, B, C" (their competitors). Engines that did not answer listed with their note. | `/v1/scrapes` + parser                                         |
| 4. Around the web     | "8 places wrote about you"                       | Up to 6 links: title, domain in mono. Empty state: "We didn't find press yet. Next year."                                                                                                    | `/v1/searches`                                                 |
| 5. The roast          | The roast line, 24/32 on phones, quoted          | "2027 prediction" eyebrow, then the prediction.                                                                                                                                              | Written by an LLM from the facts above, checked before showing |

## 9. Share images

Both images render with `next/og` from the stored Wrapped; nothing is fetched at render time.

### Landscape, 1200 × 630 (X, LinkedIn, Open Graph)

```
┌───────────────────────────────────────────────────────────────┐  desk #F4F1EA
│ ┌^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^┐                       │  receipt 760 px wide, torn edges
│ │ RESEND.COM               WRAPPED 2026│        ( WRAPPED )    │  18 px PT Mono caps, muted; stamp 200 px
│ │ - - - - - - - - - - - - - - - - - - -│        (   ’26   )    │
│ │ about 67                             │                       │  "about" italic serif, muted; 170 px serif, primary
│ │ things shipped in 2026               │                       │  40 px serif, heading
│ │ - - - - - - - - - - - - - - - - - - -│                       │
│ │ “Resend, you said ‘emails’ 352 …”    │    Made with olostep  │  28 px serif, max 2 lines; footer 22 px, stacked
│ └vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv┘        <host>         │
└───────────────────────────────────────────────────────────────┘
```

At 600 px wide (a feed thumbnail) the number is 85 px: the hook still reads at a glance.

### Story, 1080 × 1920

A 920 px receipt inside the safe zone (220 px clear at the top, 340 px at the bottom): the header
line, a 210 px stamp, the hook at 300 px, three facts as receipt lines (PT Mono label on the left,
serif value on the right, dashed rules between), and the roast in the serif at the bottom of the
slip. "Made with olostep" and the link sit under the receipt.

### Rules

- Blue marks the hook number and the stamp; everything else is ink, muted or the rules.
- Long names: the domain is shown, never the full name, so it always fits; a domain over 28
  characters is shortened in the middle with "…".
- Roast over two lines: the image uses the first sentence only.
- `alt` text: "{domain}'s 2026 Wrapped: about 67 things shipped. Roast: …".

## 10. Copy

- "credits", never "requests". "Wrapped" is the noun ("your Wrapped", "Make my Wrapped").
- Estimates say "about"; counts say exactly what was counted ("on 35 pages").
- Errors say what happened and what to do, never blame the person, never show HTTP codes.
- No Olostep competitor is named anywhere except inside a user's own "How AI sees you" card.

## 11. Accessibility

- Text contrast at least 4.5:1 (checked values in section 2).
- Every interactive element is reachable by keyboard and has a visible focus ring (2 px `primary`, 2 px offset).
- Touch targets are at least 44 × 44 px.
- Progress is announced with `aria-live="polite"`; the carousel is a tab list with labelled tabs.
- Share images have alt text; decorative icons are `aria-hidden`.
- Lighthouse performance and accessibility of 90+ on the landing page.
