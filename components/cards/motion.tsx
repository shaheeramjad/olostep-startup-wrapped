import type { CSSProperties } from 'react';

/**
 * Building blocks for the card reveals (the wr-* classes in app/globals.css). Pure server
 * components: every animation is CSS, so there is no JavaScript to wait for and nothing flickers
 * while the page hydrates. Screen readers get the plain text; the animated copy is aria-hidden.
 */

/** Inline style for a reveal delay (and any other custom properties). */
export const delay = (ms: number, extra: Record<string, string | number> = {}): CSSProperties =>
  ({ '--d': `${Math.round(ms)}ms`, ...extra }) as CSSProperties;

/** A whole number that counts up from 0. Large numbers are shown as they are. */
export function Count({ n, at = 0 }: { n: number; at?: number }) {
  const text = n.toLocaleString('en-US');
  if (!Number.isInteger(n) || n < 0 || n >= 10_000) return <>{text}</>;
  return (
    <>
      <span aria-hidden className="wr-count" style={delay(at, { '--to': n })} />
      <span className="sr-only">{text}</span>
    </>
  );
}

/** Text that drops in one letter at a time. Lines still break only between words. */
export function Letters({ text, at = 0, step = 55 }: { text: string; at?: number; step?: number }) {
  let index = 0;
  return (
    <>
      <span aria-hidden>
        {text.split(' ').map((word, w) => (
          <span key={w}>
            {w > 0 && ' '}
            <span className="inline-block whitespace-nowrap">
              {[...word].map((letter) => {
                const i = index++;
                return (
                  <span key={i} className="wr-letter" style={delay(at + i * step)}>
                    {letter}
                  </span>
                );
              })}
            </span>
          </span>
        ))}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

/** Text that comes into focus one word at a time. Returns the time the last word starts. */
export function wordsDuration(text: string, step: number) {
  return text.split(/\s+/).filter(Boolean).length * step;
}

export function Words({ text, at = 0, step = 45 }: { text: string; at?: number; step?: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <>
      <span aria-hidden>
        {words.map((word, i) => (
          <span key={i}>
            <span className="wr-word" style={delay(at + i * step)}>
              {word}
            </span>{' '}
          </span>
        ))}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

const CONFETTI_COLOURS = [
  'var(--olo-primary)',
  'var(--olo-primary)',
  'var(--olo-primary-pressed)',
  'var(--olo-navy)',
  'color-mix(in srgb, var(--olo-primary) 50%, var(--olo-surface))',
];

/**
 * A one-off burst of confetti in the brand blues: up from the middle of the card, then falling.
 * Positions come from a fixed sequence, not Math.random, so the server and the browser render
 * the same thing.
 */
export function Confetti({ at = 0, pieces = 56 }: { at?: number; pieces?: number }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: pieces }, (_, i) => {
        const angle = (i * 137.5 * Math.PI) / 180; // golden angle: an even spread
        const spread = 60 + ((i * 53) % 200);
        const x = Math.cos(angle) * spread;
        const up = -(90 + ((i * 71) % 190)); // how high it flies
        const fall = 160 + ((i * 29) % 240); // where it ends, below the start
        const shape = i % 3; // strips, squares and dots
        return (
          <span
            key={i}
            className="wr-confetti"
            style={delay(at + (i % 8) * 18, {
              '--x': `${x.toFixed(0)}px`,
              '--y1': `${up}px`,
              '--y2': `${fall}px`,
              '--rot': `${((i * 97) % 900) - 450}deg`,
              '--w': shape === 0 ? '6px' : '9px',
              '--h': shape === 0 ? '14px' : '9px',
              borderRadius: shape === 2 ? '999px' : '2px',
              background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length] ?? 'var(--olo-primary)',
            })}
          />
        );
      })}
    </span>
  );
}
