import type { Logger } from './log/logger';
import type { Wrapped } from './pipeline/types';
import type { Store } from './store/types';

/**
 * How a startup's year compares with the other startups we've wrapped: "you shipped more than 82%
 * of the 140 startups we've wrapped this year". Each finished Wrapped puts its shipped count on a
 * board for its year (one entry per domain, the latest run wins); pages read the rank live, so the
 * comparison stays current as more startups are wrapped.
 */

export interface Comparison {
  /** Share of the other startups that shipped fewer things, rounded down (so "more than" holds). */
  percent: number;
  /** How many other startups it is compared with. */
  others: number;
}

/** Kept a little over a year, so a board outlives the year it is about. */
const BOARD_TTL_SECONDS = 400 * 24 * 60 * 60;

const board = (year: number) => `shipped:${year}`;

/** Puts a finished Wrapped's shipped count on its year's board. No count, nothing to add. */
export async function recordShipped(store: Store, wrapped: Wrapped, slug?: string): Promise<void> {
  const shipped = wrapped.cards.shipped;
  if (shipped.status !== 'ok') return;
  await store.setScore(board(wrapped.year), wrapped.site.domain, shipped.data.total, BOARD_TTL_SECONDS);
  if (slug) await store.setBoardSlug(board(wrapped.year), wrapped.site.domain, slug, BOARD_TTL_SECONDS);
}

/** One row of the "Top shippers" board. */
export interface BoardRow {
  domain: string;
  name: string;
  slug: string;
  total: number;
  approximate: boolean;
}

/**
 * The startups that shipped most this year, highest first, each linked to its latest Wrapped.
 * Skips hidden domains and entries whose Wrapped is gone. Never fails the page: errors mean [].
 */
export async function topShippers(
  store: Store,
  year: number,
  count: number,
  hidden: ReadonlySet<string>,
  logger?: Logger,
): Promise<BoardRow[]> {
  if (count <= 0) return [];
  try {
    // A few spare entries, for hidden or expired ones.
    const top = (await store.topScores(board(year), count + hidden.size + 10)).filter(
      (entry) => !hidden.has(entry.member) && entry.score > 0,
    );
    const linked = await store.getBoardSlugs(
      board(year),
      top.map((entry) => entry.member),
    );
    // Wraps made before slugs were kept on the board: fall back to the domain's latest pointer.
    const slugs = await Promise.all(top.map((entry, i) => linked[i] ?? store.getLatestSlug(entry.member)));
    const records = await Promise.all(slugs.map((slug) => (slug ? store.getRecord(slug) : null)));
    const rows: BoardRow[] = [];
    records.forEach((record, i) => {
      const entry = top[i];
      const shipped = record?.wrapped?.cards.shipped;
      if (!entry || !record?.wrapped || record.status !== 'complete' || shipped?.status !== 'ok') return;
      rows.push({
        domain: entry.member,
        name: record.wrapped.profile.name || entry.member,
        slug: record.slug,
        total: entry.score,
        approximate: shipped.data.estimated,
      });
    });
    return rows.slice(0, count);
  } catch (error) {
    logger?.warn('board unavailable', { error: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

/**
 * The comparison from raw counts, or null when it would not mean much: too few other startups,
 * or none that shipped fewer (we don't print "more than 0%").
 */
export function comparison(below: number, total: number, minOthers: number): Comparison | null {
  // The board includes this startup itself.
  const others = total - 1;
  if (others < minOthers || below <= 0) return null;
  return { percent: Math.min(99, Math.floor((below / others) * 100)), others };
}

/** The live comparison for a Wrapped's page. Never fails the page: a store error means no line. */
export async function compareShipped(
  store: Store,
  wrapped: Wrapped,
  minOthers: number,
  logger?: Logger,
): Promise<Comparison | null> {
  const shipped = wrapped.cards.shipped;
  if (shipped.status !== 'ok') return null;
  try {
    const { below, total } = await store.rankScore(board(wrapped.year), shipped.data.total);
    return comparison(below, total, minOthers);
  } catch (error) {
    logger?.warn('comparison unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * The rank worth posting, or null. Below `minPercent` ("more than 12% of startups") a rank reads as
 * an anti-brag, so it stays on the page and off the share text and images.
 */
export const bragRank = (c: Comparison | null, minPercent: number): Comparison | null =>
  c && c.percent >= minPercent ? c : null;

/** "More than 82% of the 140 startups we’ve wrapped" — the line under the shipped count. */
export const comparisonText = (c: Comparison, year: number) =>
  `More than ${c.percent}% of the ${c.others.toLocaleString('en-US')} startups we’ve wrapped for ${year}`;

/**
 * How many startups we've wrapped for `year` (one per domain), for the home page; null below `min`,
 * so a small number is never shown as social proof. Never fails the page: a store error means null.
 */
export async function startupsWrapped(
  store: Store,
  year: number,
  min: number,
  logger?: Logger,
): Promise<number | null> {
  try {
    const { total } = await store.rankScore(board(year), 0);
    return total >= min ? total : null;
  } catch (error) {
    logger?.warn('startup count unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
