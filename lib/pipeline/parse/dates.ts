/** Date extraction for "What you shipped". Every function returns YYYY-MM-DD or null, never a guess. */

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function iso(year: number, month: number, day: number): string | null {
  if (year < 1995 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return null; // e.g. 31 February
  return date.toISOString().slice(0, 10);
}

/** A date written into the URL path: `/2026/03/12/…`, `/2026/03/…` (day 1), or `…-2026-03-12…`. */
export function dateFromUrl(url: string): string | null {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return null;
  }
  const full = /(?:^|[/_-])(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])(?=$|[/_.-])/.exec(path);
  if (full) return iso(Number(full[1]), Number(full[2]), Number(full[3]));
  const month = /\/(20\d{2})\/(0[1-9]|1[0-2])(?=\/|$)/.exec(path);
  if (month) return iso(Number(month[1]), Number(month[2]), 1);
  return null;
}

/** A sitemap lastmod (W3C datetime) to YYYY-MM-DD. */
export function dateFromLastmod(lastmod: string | undefined): string | null {
  if (!lastmod) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(lastmod.trim());
  return match ? iso(Number(match[1]), Number(match[2]), Number(match[3])) : null;
}

const ISO_DATE = /\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/;
const MONTH_FIRST =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i;
const DAY_FIRST =
  /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(20\d{2})\b/i;

/** Every date written in `text`, in order of appearance. */
export function datesInText(text: string): string[] {
  const found: { index: number; date: string }[] = [];
  const collect = (pattern: RegExp, toDate: (m: RegExpExecArray) => string | null) => {
    const global = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`);
    for (let m = global.exec(text); m; m = global.exec(text)) {
      const date = toDate(m);
      if (date) found.push({ index: m.index, date });
    }
  };
  collect(ISO_DATE, (m) => iso(Number(m[1]), Number(m[2]), Number(m[3])));
  collect(MONTH_FIRST, (m) =>
    iso(Number(m[3]), MONTHS[(m[1] ?? '').toLowerCase().slice(0, 3)] ?? 0, Number(m[2])),
  );
  collect(DAY_FIRST, (m) =>
    iso(Number(m[3]), MONTHS[(m[2] ?? '').toLowerCase().slice(0, 3)] ?? 0, Number(m[1])),
  );
  return found.sort((a, b) => a.index - b.index).map((f) => f.date);
}

/**
 * The publication date of a page: the first date near the top of its text (where posts and
 * changelog entries print it), ignoring dates after `today`.
 */
export function dateFromPageText(markdown: string, today: string, window = 1_500): string | null {
  return datesInText(markdown.slice(0, window)).find((date) => date <= today) ?? null;
}

/** Sitemaps regenerated in bulk give every URL the same lastmod; those dates say nothing. */
export function lastmodsLookBulk(dates: readonly string[]): boolean {
  if (dates.length < 10) return false;
  const counts = new Map<string, number>();
  for (const date of dates) counts.set(date, (counts.get(date) ?? 0) + 1);
  return Math.max(...counts.values()) / dates.length >= 0.5;
}

/** The text with every written date removed, e.g. "March 3, 2026 — Funnels" → " — Funnels". */
export function stripDates(text: string): string {
  return [ISO_DATE, MONTH_FIRST, DAY_FIRST].reduce(
    (out, pattern) => out.replace(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`), ' '),
    text,
  );
}
