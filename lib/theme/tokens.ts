/**
 * Design tokens for Startup Wrapped, extracted from olostep.com.
 *
 * This file is the single source of truth: the web UI turns it into CSS
 * variables, and the share-image renderer (Satori), which cannot read CSS
 * variables, imports it directly. Change a value here, never in a component.
 *
 * Sources (read 2026-12-01):
 *   - https://www.olostep.com/            homepage HTML (class usage)
 *   - https://www.olostep.com/css/olostep.webflow.css   (selector -> value)
 *   - /images/webclip.png and the wordmark SVG served by olostep.com (logo colours)
 * Each value below names the selector it was read from. "Derived" marks the few
 * values we computed ourselves; they are not on olostep.com.
 *
 * The receipt look (docs/design.md §1): warm paper behind white receipts, a serif for the big
 * numbers and words, PT Mono for labels. Its values are marked "Receipt".
 */

export const color = {
  /** Primary action and key highlights. `.button-151` ("Start for free"), active tab, `.blue-small-square`. Also the app icon background. */
  primary: '#1369E6',
  /** Hover / pressed shade of primary. Derived: primary darkened ~12% (the site has no pressed state). */
  primaryPressed: '#0F57C2',
  /** Soft primary tint for chips and selected rows. `.nav-dropdown-heading.tag` background. */
  primarySoft: '#E7F2FA',
  /**
   * Legacy logo purple. On the site only as tab borders and one sub-page link
   * (`.tab-link-tab-1`, `.sub-heading.hero-subpages.link`). Not used in this UI.
   */
  legacyPurple: '#635BFF',

  /** Headings. `.h1` ("Web Data Infrastructure for AI"). Warm near-black. */
  heading: '#26251E',
  /** Body text. `.sub-heading._16px`, `.text-block-478`. */
  text: '#333333',
  /**
   * Secondary text, labels. olostep.com's `.sub-heading` grey (#737373), warmed and darkened a
   * step (derived) so it keeps 4.5:1 on the warm `desk` background as well as on white.
   */
  muted: '#6B6A66',
  /** Disabled text and placeholders. `.text-block-*` greys on the site use #8A8A8A. */
  subtle: '#8A8A8A',

  /** Hairline borders on buttons and dividers. `.button-white`, `.endpoints-flex`, `.accordion-items`. */
  border: '#E5E7EB',
  /** Card borders. `.cards-white`, `.cards-beige-sign`. */
  borderSoft: '#EFEFEF',

  /** Page background. */
  surface: '#FFFFFF',
  /** Warm off-white sections. `.section_pricing`, `.footer-olostep`. */
  paper: '#FAF9F7',
  /** Navy code / dark sections and the wordmark fill. `.section-code-example`, wordmark SVG `fill`. */
  navy: '#0A2540',

  /** Receipt: the warm desk the receipts sit on (page background, reel and share-image backdrop). */
  desk: '#F4F1EA',
  /** Receipt: dashed rules between receipt sections. */
  rule: '#D9D4C7',
  /** Receipt: blue that reads on navy and on the blue intro (7.1:1 on navy), for accents on dark. */
  primaryLight: '#7FB2FF',

  /** Real status only, never decoration. Derived (Tailwind green-600 / red-600; the site has no status colours). */
  success: '#16A34A',
  danger: '#DC2626',
} as const;

export const font = {
  /** Body and headings. The site's main stack (192 rules in olostep.webflow.css). */
  sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  /** Code, URLs, endpoint chips. Loaded by the site through Google Fonts (`WebFont.load`, "PT Mono:400"). */
  mono: '"PT Mono", ui-monospace, Menlo, monospace',
  /**
   * Receipt: the big numbers, words and headlines (never body text). Instrument Serif, OFL, from
   * `@fontsource/instrument-serif`, regular and italic only.
   */
  serif: '"Instrument Serif", Georgia, "Times New Roman", serif',
  /**
   * The share image needs a real font file (Satori cannot use system-ui).
   * Roboto is in the site's stack and is OFL-licensed, so the card matches the UI on Android
   * and reads the same elsewhere.
   */
  imageSans: 'Roboto',
  imageMono: 'PT Mono',
  imageSerif: 'Instrument Serif',
} as const;

/**
 * Type scale in px: [size, line-height].
 * The site's anchors: h1 40/47 weight 400, body 16/26, buttons 13.5-14px.
 * We round to a 12/14/16/20/24/32/48 scale and keep the
 * site's light heading weight (400-500, never 700+ for headings).
 */
export const type = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 26],
  lg: [20, 28],
  xl: [24, 32],
  '2xl': [32, 38],
  '3xl': [48, 54],
} as const;

export const weight = { regular: 400, medium: 500, semibold: 600 } as const;

/** 4px grid. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  24: 96,
} as const;

/**
 * Radii. The site uses small radii on cards (`.cards-white` 5px) and full pills on
 * buttons (`.button-151` 100px). We keep that contrast instead of one big radius everywhere.
 */
export const radius = { sm: 4, md: 6, lg: 10, pill: 999 } as const;

/** The site uses borders, not shadows. One soft shadow, for the primary button only (`.button-151`: 0 2px 5px #0003). */
export const shadow = { button: '0 2px 5px rgba(0, 0, 0, 0.2)' } as const;

/** Motion: 150-250ms with one easing curve; zero under prefers-reduced-motion. */
export const motion = { fast: 150, base: 200, slow: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' } as const;
