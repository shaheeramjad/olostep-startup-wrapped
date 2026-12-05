# Design

How Startup Wrapped looks, reads and behaves. Every value here comes from
[`lib/theme/tokens.ts`](../lib/theme/tokens.ts), which records where each one was read on olostep.com.
If this document and the tokens disagree, the tokens win and this document is fixed.

## 1. Principles

1. **The card is the product.** Everything else (landing, progress, panels) is quiet so the cards and
   the share image can be loud. One big number or line per card.
2. **Real numbers, honestly labelled.** Every number is a count we made or a figure Olostep returned.
   Estimates say "about". Every fact links to its source. A missing card says why, plainly.
3. **Olostep's look, not a template.** White and warm off-white, near-black type at regular weight,
   one blue accent, hairline borders, small radii, almost no shadows. No gradients, glow, glass,
   emoji or sparkle icons.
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
| `muted`                 | `#737373`             | Secondary text, labels, placeholders (4.7:1 on white, 4.5:1 on paper)                | Anything smaller than 12 px                                                    |
| `subtle`                | `#8A8A8A`             | Disabled controls only (3.5:1)                                                       | Any readable text                                                              |
| `border` / `borderSoft` | `#E5E7EB` / `#EFEFEF` | Hairlines, card and input borders                                                    |                                                                                |
| `surface` / `paper`     | `#FFFFFF` / `#FAF9F7` | Page / alternating sections and share-image background                               |                                                                                |
| `navy`                  | `#0A2540`             | Code window body (as on olostep.com), wordmark                                       | Buttons                                                                        |
| `success`               | `#16A34A`             | Check icons for finished steps (icon only, 3.3:1)                                    | Text                                                                           |
| `danger`                | `#DC2626`             | Validation and error text (4.8:1)                                                    | Decoration                                                                     |

Light theme only: olostep.com has no dark theme.

## 3. Type

- **UI:** the system stack olostep.com uses (`system-ui, -apple-system, "Segoe UI", Roboto, …`).
- **Code, URLs, endpoint chips (`/v1/maps`):** PT Mono, as olostep.com loads it.
- **Share images:** Roboto (in the site's stack; OFL; Satori needs a font file) and PT Mono.
- Headings use weight 400-500 like olostep.com's `h1` (40/47, weight 400). Numbers use 500-600.
  Nothing above 600 except the share image hook (600).

| Step    | Size / line height | Use                                                      |
| ------- | ------------------ | -------------------------------------------------------- |
| xs      | 12 / 16            | Chips, captions, footnotes                               |
| sm      | 14 / 20            | Labels, secondary text, buttons                          |
| base    | 16 / 26            | Body                                                     |
| lg      | 20 / 28            | Card titles, lead paragraphs                             |
| xl      | 24 / 32            | Section headings                                         |
| 2xl     | 32 / 38            | Mobile page title                                        |
| 3xl     | 48 / 54            | Desktop page title                                       |
| display | 72-96 / 1.0        | The hook number inside a card (`clamp`), tabular figures |

Body text never runs wider than 65 characters (`max-w-[65ch]`).

## 4. Space, layout, shape

- **4 px grid.** Paddings and gaps use 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Gutters:** 16 px on phones, 24 px from 640 px, 32 px from 1024 px.
- **Widths:** page content max 1120 px; reading column 640 px; Wrapped card 560 px max.
- **Radii:** 4 (chips), 6 (inputs), 10 (cards, windows), pill (buttons). Not one big radius everywhere.
- **Elevation:** a 1 px border. The only shadow is the primary button's (`0 2px 5px rgb(0 0 0 / .2)`,
  from olostep.com's `.button-151`).
- **Icons:** Lucide, 16 px in text and buttons, 20 px standalone, stroke width 1.75. Icons support a
  label; they never replace one.

## 5. Components

| Component                           | Spec                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Primary button**                  | Pill, `primary` fill, white 14/20 weight 500, height 44 (48 on the main form), padding 0 20, the site's button shadow. Hover `primaryPressed`; press scales to .98 over 150 ms; disabled `subtle` text on `#F3F4F6`; loading keeps width and shows a spinner + "Starting…".                                                    |
| **Secondary button**                | Pill, white, 1 px `border`, `text` colour. Hover `paper`.                                                                                                                                                                                                                                                                      |
| **Text link**                       | `primaryPressed`, underline on hover, offset 3 px.                                                                                                                                                                                                                                                                             |
| **URL window**                      | Echoes olostep.com's input window: white, 1 px `border`, radius 10, a 32 px title bar with three 8 px `#E5E7EB` dots, then the input row: `https://` prefix in `muted` PT Mono, the input, and a round 40 px blue submit button with an arrow icon (labelled "Make my Wrapped" for screen readers and as text from 640 px).    |
| **Input**                           | Height 48, 16 px text (no iOS zoom), placeholder `muted`. Focus: 2 px `primary` ring at 30% plus border `primary`. Error: border `danger`, message below in 14 px `danger` with an icon, linked by `aria-describedby`.                                                                                                         |
| **Endpoint chip**                   | PT Mono 12/16, `paper` background, 1 px `borderSoft`, radius 4, padding 2 6. Used wherever we name an Olostep endpoint.                                                                                                                                                                                                        |
| **Step row (progress)**             | 20 px status icon (empty circle → spinner → `success` check; dash for skipped; alert for failed), label 16/26, endpoint chip, right-aligned duration in `muted` tabular figures. Current step sits on `primarySoft`.                                                                                                           |
| **Wrapped card**                    | White, 1 px `border`, radius 10, padding 24 (32 from 640 px), min height 480 on phones. Top: eyebrow (xs, uppercase tracking .06em, `muted`) "1 of 5 · What you shipped". Then the hook (display size), then supporting rows, then a "Sources" footnote.                                                                       |
| **Unavailable card**                | Same frame; the eyebrow and title stay; body is the friendly note in `muted` with a small info icon. Never an error colour: a missing card is normal.                                                                                                                                                                          |
| **Carousel**                        | Native horizontal scroll with `scroll-snap-type: x mandatory` (real swipe on phones, trackpad on desktop), cards 88% of the width on phones so the next one peeks, 560 px on desktop. Previous/next buttons (44 px round, secondary style) and a dot row that is also a tab list (`role="tablist"`). Arrow keys move one card. |
| **Share bar**                       | Buttons: "Share on X", "Share on LinkedIn", "Copy link" (label changes to "Copied" for 2 s, announced via `aria-live`), "Download image" (landscape) and "Download story".                                                                                                                                                     |
| **Disclosure ("How we made this")** | Native `<details>` with a chevron that rotates 90° over 200 ms. Lists each card's endpoints, credits and sources.                                                                                                                                                                                                              |
| **Notice**                          | Full-width strip, `paper` background, 1 px `borderSoft`, 14 px text with an icon. Used for "Made 2 days ago" (cached) and partial results.                                                                                                                                                                                     |
| **Modal**                           | Not used. If one is ever needed: portal, `z-[9999]`, transitions `duration-200`, `cursor-pointer` on everything clickable (olostep-website AGENTS.md).                                                                                                                                                                         |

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
- **The reel** (`lib/reel/`, `components/reel/`): 1080 × 1920, 30 fps, about 29 s on a 120 BPM
  grid so every cut lands on a beat. Blue intro (the name drops in letter by letter), one scene per
  card on paper with the same reveals as the page, the roast on navy with confetti on the drum
  roll's hit, and a blue "Get your startup's Wrapped" outro. A navy and blue band wipes across each
  cut. Missing cards are left out. Text stays between y = 300 and 1630 (clear of the app overlays).
  The soundtrack is generated from code (oscillators and noise): riser, drop, a whoosh on every
  cut, a hit on every reveal, a breakdown under the roast; about -16 LUFS, peaks near -1.5 dB.
- Screen readers get plain text; animated copies are `aria-hidden`. Without JavaScript nothing is
  held back.
- `prefers-reduced-motion: reduce` removes transforms and delays and keeps only instant state changes.

## 7. Screens and states

| Screen                               | State                    | What the person sees                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing                              | Empty                    | Headline, one line of explanation, the URL window focused, "Add your name and handle" disclosure, three example sites as chips, then "How it works" and "Build this yourself".                                                                           |
|                                      | Typing / invalid         | Validation runs on submit and on blur, not on every keystroke. Message under the window: the exact copy from `lib/validation/url.ts`.                                                                                                                    |
|                                      | Submitting               | Button shows a spinner and "Starting…"; the form is disabled.                                                                                                                                                                                            |
|                                      | Cached                   | Goes straight to the result page, which shows a "Made N days ago" notice.                                                                                                                                                                                |
|                                      | Rate limited / daily cap | The form is replaced by a short panel: "That's all the Wrapped we can make today" (or "for this hour"), when to come back, and a link to run your own copy from GitHub.                                                                                  |
| Progress (`/w/<slug>` while running) | Running                  | Title "Making {domain}'s Wrapped", elapsed time, "Usually about a minute", the step list. Steps finish independently, so the list shows parallel work honestly. `aria-live="polite"` announces each finished step.                                       |
|                                      | Failed (whole run)       | The run error's copy (`lib/pipeline/run.ts`): unreachable, too small, not a startup site, or a generic "We couldn't finish this one" for key and credit problems. A "Try another site" button. Credits already spent are never mentioned to the visitor. |
| Result                               | Complete                 | Header (name, domain, handle if given), the carousel, the share bar, the summary image preview, "How we made this", "Build this yourself".                                                                                                               |
|                                      | Partial                  | Same, plus a notice: "Some cards are missing this time" with the unavailable cards showing their notes.                                                                                                                                                  |
|                                      | Not found                | "We couldn't find that Wrapped. Links last 90 days." and a link home.                                                                                                                                                                                    |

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
┌──────────────────────────────────────────────────────────────┐  paper #FAF9F7
│  resend.com                                   WRAPPED 2026    │  64 px margin; 26 px PT Mono / 22 px caps, muted
│                                                               │
│  About                                                        │  44 px Roboto 500, muted
│  67                                                           │  220 px Roboto 600, primary, tabular
│  things shipped in 2026                                       │  44 px Roboto 500, heading
│                                                               │
│  “Resend said ‘emails’ 352 times this year…”                  │  30/40 Roboto 400, text, max 2 lines, 1000 px wide
│ ───────────────────────────────────────────────────────────── │  1 px border
│  Made with [olostep wordmark 28 px]       Make yours: <host>  │  22 px, muted; wordmark is the official SVG
└──────────────────────────────────────────────────────────────┘
```

At 600 px wide (a feed thumbnail) the number is 110 px and the label 22 px: the hook reads at a glance.
The roast becomes 15 px, a bonus for people who open it.

### Story, 1080 × 1920

Domain and "Wrapped 2026" at the top (96 px margin); the hook number at 320 px with its label; three
stat rows separated by hairlines (AI mentions, top word, places that wrote about you); the roast at
44/60; the wordmark and link at the bottom, clear of the bottom 200 px that story apps cover.

### Rules

- One accent: only the hook number is blue.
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
