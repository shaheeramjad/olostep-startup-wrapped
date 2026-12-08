/**
 * Shared class names, so every button and container is built the same way (docs/design.md §5).
 * Kept as strings rather than components: they apply to links and buttons alike.
 */
const button =
  'inline-flex items-center justify-center gap-2 rounded-full text-sm font-medium whitespace-nowrap cursor-pointer select-none transition-[background-color,border-color,transform] duration-150 ease-olo active:scale-[.98] disabled:cursor-not-allowed disabled:active:scale-100';

export const ui = {
  container: 'mx-auto w-full max-w-[1120px] px-4 sm:px-6 lg:px-8',
  buttonPrimary: `${button} h-11 px-5 bg-primary text-white shadow-button hover:bg-primary-pressed disabled:bg-[#F3F4F6] disabled:text-subtle disabled:shadow-none`,
  buttonSecondary: `${button} h-11 px-5 border border-border bg-surface text-text hover:bg-paper`,
  /** Dark pill for the main action on the desk (Share this card), as in the receipt mockups. */
  buttonInk: `${button} h-11 px-5 bg-heading text-white hover:bg-navy`,
  /** On navy: the white main button, and the outlined second one. */
  buttonLight: `${button} h-11 px-5 bg-white text-heading hover:bg-primary-soft`,
  buttonOnDark: `${button} h-11 px-5 border border-white/40 text-white hover:bg-white/10`,
  // Always underlined: inside a sentence, colour alone does not mark a link (WCAG 1.4.1).
  link: 'text-primary-pressed underline decoration-primary-pressed/40 underline-offset-[3px] hover:decoration-primary-pressed',
  eyebrow: 'text-xs font-medium uppercase tracking-[.06em] text-muted',
  /** Receipt label: PT Mono caps, like the header line of a till receipt. */
  mono: 'font-mono text-xs uppercase tracking-[.06em] text-muted',
  /** The blue label block above a card's big number ("What you shipped"). */
  kicker: 'inline-block bg-primary px-2.5 py-1 text-sm font-medium text-white',
  kickerDark: 'inline-block bg-primary-light px-2.5 py-1 text-sm font-medium text-navy',
  /** Section headline in the serif. */
  title: 'font-serif text-[40px] leading-[1] font-normal tracking-[-0.02em] text-heading sm:text-5xl',
} as const;
