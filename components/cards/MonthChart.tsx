import { delay } from './motion';

/**
 * Things shipped per month, as a small bar chart (one series, so no legend: the caption names it).
 * Thin bars rounded at the top and anchored to the baseline; the busiest month is named in the
 * caption, every month's count is in a tooltip on hover, and screen readers get the same numbers
 * as a table.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const TONES = {
  paper: { bar: 'bg-primary', label: 'text-muted', strong: 'text-heading', base: 'border-rule' },
  blue: { bar: 'bg-white', label: 'text-white/75', strong: 'text-white', base: 'border-white/30' },
} as const;

export function MonthChart({
  counts,
  year,
  at = 0,
  tone = 'paper',
  compact = false,
  className = '',
}: {
  counts: readonly number[];
  year: number;
  /** When the bars start growing, in ms (the card's reveal timing). */
  at?: number;
  tone?: keyof typeof TONES;
  /** For narrow tiles: the caption without the busiest month (its letter stays highlighted). */
  compact?: boolean;
  className?: string;
}) {
  const t = TONES[tone];
  const max = Math.max(...counts);
  if (counts.length !== 12 || max <= 0) return null;
  const peak = counts.indexOf(max);
  return (
    <figure className={className}>
      <figcaption
        className={`wr-rise flex justify-between gap-3 font-mono text-xs tracking-[.06em] uppercase ${t.label}`}
        style={delay(at)}
      >
        <span>By month</span>
        {!compact && (
          <span>
            Busiest <span className={`${t.strong} tabular`}>{`${MONTHS[peak]} · ${max}`}</span>
          </span>
        )}
      </figcaption>
      <div aria-hidden className={`mt-3 grid h-20 grid-cols-12 border-b-[1.5px] ${t.base}`}>
        {counts.map((n, i) => (
          <div key={MONTHS[i]} className="group relative flex items-end justify-center">
            {n > 0 && (
              <span
                className={`wr-grow-y block w-[62%] rounded-t-[4px] ${t.bar}`}
                style={{ height: `${(n / max) * 100}%`, ...delay(at + 80 + i * 45) }}
              />
            )}
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-[4px] bg-heading px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {MONTHS[i]} · {n}
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden className={`mt-1 grid grid-cols-12 text-center font-mono text-[10px] ${t.label}`}>
        {MONTHS.map((m, i) => (
          <span key={m} className={i === peak ? t.strong : undefined}>
            {m[0]}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Things shipped by month in {year}</caption>
        <tbody>
          {counts.map((n, i) => (
            <tr key={MONTHS[i]}>
              <th scope="row">{MONTHS[i]}</th>
              <td>{n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
