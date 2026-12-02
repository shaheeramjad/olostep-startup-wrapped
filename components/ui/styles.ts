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
  // Always underlined: inside a sentence, colour alone does not mark a link (WCAG 1.4.1).
  link: 'text-primary-pressed underline decoration-primary-pressed/40 underline-offset-[3px] hover:decoration-primary-pressed',
  eyebrow: 'text-xs font-medium uppercase tracking-[.06em] text-muted',
} as const;
