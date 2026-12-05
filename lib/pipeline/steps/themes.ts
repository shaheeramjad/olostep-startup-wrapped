import { bigrams, markdownToText, removeBoilerplate, tokenize } from '../parse/text';
import type { TermCount, ThemesData } from '../types';
import type { CrawledPage } from './crawl';

/**
 * "Your year in words": the site's most-used words and two-word phrases. Pure counting, no
 * LLM, so every number on the card is a real count. Navigation and footer lines are removed
 * first, and the startup's own name is excluded (it would always win).
 */

function top(
  counts: Map<string, { count: number; pages: Set<number> }>,
  minPages: number,
  minCount: number,
  limit: number,
): TermCount[] {
  return [...counts.entries()]
    .filter(([, value]) => value.pages.size >= minPages && value.count >= minCount)
    .map(([term, value]) => ({ term, count: value.count, pages: value.pages.size }))
    .sort((a, b) => b.count - a.count || b.pages - a.pages || a.term.localeCompare(b.term))
    .slice(0, limit);
}

/** Words that name the startup itself: its name parts and domain label. */
export function nameWords(name: string, domainLabel: string): Set<string> {
  return new Set(
    `${name} ${domainLabel}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((part) => part.length >= 2),
  );
}

export function countThemes(pages: readonly CrawledPage[], exclude: ReadonlySet<string>): ThemesData | null {
  const texts = removeBoilerplate(pages.map((page) => markdownToText(page.markdown)));
  const words = new Map<string, { count: number; pages: Set<number> }>();
  const phrases = new Map<string, { count: number; pages: Set<number> }>();
  const add = (map: typeof words, term: string, page: number) => {
    const entry = map.get(term) ?? { count: 0, pages: new Set<number>() };
    entry.count++;
    entry.pages.add(page);
    map.set(term, entry);
  };

  texts.forEach((text, index) => {
    for (const word of tokenize(text, exclude)) add(words, word, index);
    for (const phrase of bigrams(text, exclude)) add(phrases, phrase, index);
  });

  // On multi-page sites a word must appear on 2+ pages, so one long page can't dominate.
  const minPages = pages.length >= 3 ? 2 : 1;
  const topWords = top(words, minPages, 2, 10);
  if (topWords.length === 0) return null;
  return { pagesRead: pages.length, topWords, topPhrases: top(phrases, minPages, 2, 5) };
}
