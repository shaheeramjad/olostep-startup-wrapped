import type { BoardRow } from '@/lib/compare';
import { Receipt } from './ui/Receipt';
import { ui } from './ui/styles';

/**
 * "Top shippers of 2026": the startups we've wrapped that shipped most this year, each linked to
 * its Wrapped. A ready answer for visitors who can't make their own today (the daily limit), and a
 * reason for the ones on it to share. Rendered on the server from `topShippers` (lib/compare.ts).
 */
export function TopShippers({ rows, year }: { rows: BoardRow[]; year: number }) {
  if (rows.length === 0) return null;
  const half = Math.ceil(rows.length / 2);
  const columns = [rows.slice(0, half), rows.slice(half)].filter((c) => c.length > 0);
  return (
    <section
      id="top-shippers"
      aria-labelledby="top-shippers-title"
      className="scroll-mt-8 border-t border-rule py-20"
    >
      <div className={ui.container}>
        <p className={ui.mono}>Leaderboard</p>
        <h2 id="top-shippers-title" className={`${ui.title} mt-2`}>
          Top shippers of <em className="text-primary">{year}</em>
        </h2>
        <p className="mt-4 max-w-[56ch] text-text">
          The startups we’ve wrapped that shipped the most this year: changelog entries and blog posts dated{' '}
          {year}. Tap one to see its receipt.
        </p>
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          {columns.map((column, c) => (
            <Receipt
              key={c}
              left={c === 0 ? `Top ${rows.length}` : 'Continued'}
              right={`${c * half + 1}–${c * half + column.length}`}
            >
              <ol className="my-2">
                {column.map((row, i) => (
                  <li key={row.domain} className="border-b border-dashed border-rule last:border-b-0">
                    <a
                      href={`/w/${row.slug}`}
                      className="group flex cursor-pointer items-baseline gap-4 py-3 transition-colors duration-200"
                    >
                      <span className="w-7 shrink-0 font-mono text-xs text-muted tabular">
                        {String(c * half + i + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-heading group-hover:text-primary-pressed group-hover:underline">
                          {row.name}
                        </span>
                        <span className="block truncate font-mono text-xs text-muted">{row.domain}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="font-serif text-2xl text-primary tabular">
                          {row.approximate && <span className="text-base text-muted italic">about </span>}
                          {row.total}
                        </span>
                        <span className="block font-mono text-xs text-muted">shipped</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            </Receipt>
          ))}
        </div>
      </div>
    </section>
  );
}
