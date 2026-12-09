/** Turning crawled markdown into countable words. Pure functions, no I/O. */

/**
 * Button and anchor labels that docs and changelog sites print next to headings ("Copy link to
 * section", "Copy page"). Crawled markdown often glues them to the next word ("Copy pageCopy page"),
 * so there is no word boundary at the end.
 */
const UI_LABELS =
  /\b(?:copy (?:link to (?:section|heading|clipboard)|link|page|code|url|as markdown|markdown)|link to (?:this )?(?:section|heading)|edit (?:this page|on github)|open in (?:chatgpt|claude))/gi;

/** Strips markdown syntax, code, images, URLs, HTML and UI labels; keeps link text. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/([a-z])(?=(?:Copy|Edit|Open in) )/g, '$1 ')
    .replace(UI_LABELS, ' ')
    .replace(/[#>*_|~=\\]+/g, ' ');
}

/**
 * Removes navigation, footer and cookie lines: any line that appears on at least half of the
 * pages (when there are 4 or more pages) is site chrome, not content.
 */
export function removeBoilerplate(pages: readonly string[]): string[] {
  if (pages.length < 4) return [...pages];
  const linesOf = (page: string) =>
    page
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  const pageCount = new Map<string, number>();
  for (const page of pages) {
    for (const line of new Set(linesOf(page))) pageCount.set(line, (pageCount.get(line) ?? 0) + 1);
  }
  const threshold = pages.length / 2;
  return pages.map((page) =>
    linesOf(page)
      .filter((line) => (pageCount.get(line) ?? 0) < threshold)
      .join('\n'),
  );
}

/** Stored without apostrophes, the same way `tokenize` stores words ("don't" → "dont"). */
export const STOPWORDS: ReadonlySet<string> = new Set(
  `a about above after again against all also am an and any are aren't as at be because been before being below between
both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each even ever every few
for from further get gets getting got had hadn't has hasn't have haven't having he her here hers herself him himself his
how however i if in into is isn't it it's its itself just let's like made make makes making many may me might more most
much must my myself new no nor not now of off on once one only or other our ours ourselves out over own per same she
should shouldn't so some such than that that's the their theirs them themselves then there these they this those
through to too under until up upon us use used uses using very via was wasn't we well were weren't what when where which
while who whom why will with within without won't would wouldn't yes yet you your yours yourself yourselves
able across already always another anyone anything around back best better big build built come day days done easy
first free full go going great help here's high including instead know last learn less let lot lots need needs next
part people really right see set start started still sure take thing things think time today top try two way ways want
work works year years
home pricing price login log sign signup sign-up contact privacy policy terms cookie cookies rights reserved copyright
menu skip content careers jobs blog docs documentation changelog faq support status company product products
features feature resources legal subscribe newsletter email read more view click learn see all enterprise team teams
get started demo book page pages site website trial account dashboard
navigate navigation click select button toggle scroll open close enter header footer sidebar tab tabs
copy copied edit edited share add added adds fix fixed fixes included includes good
jan feb mar apr jun jul aug sep sept oct nov dec january february march april june july august september october
november december mon tue tues wed thu thur thurs fri sat sun monday tuesday wednesday thursday friday saturday sunday`
    .split(/\s+/)
    .map((word) => word.replace(/['’]/g, '')),
);

const WORD = /\p{L}[\p{L}\p{N}'’-]*[\p{L}\p{N}]/gu;

/** Cookie-consent tools whose class names and labels leak into crawled markdown. */
const CONSENT_TOOL =
  /^(?:osano|onetrust|optanon|ot|cookiebot|cookieyes|cky|cmplz|didomi|iubenda|truste|usercentrics|termly|quantcast|qc|klaro|axeptio|cookiescript|cc)(?:-|$)/;
/** Short parts that real hyphenated words use ("end-to-end", "state-of-the-art", "built-in"). */
const SHORT_PARTS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'as',
  'at',
  'by',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'to',
  'up',
]);

/**
 * A word that is really markup: a cookie tool's class name ("osano-cm-toggle") or another
 * kebab-case identifier with three or more parts and a short code part ("cm", "nav", "x"):
 * "osano-cm-toggle", "btn-lg-primary". Real hyphenated words keep their short parts to
 * prepositions, so "end-to-end" and "state-of-the-art" stay.
 */
export function looksLikeMarkup(word: string): boolean {
  if (CONSENT_TOOL.test(word)) return true;
  const parts = word.split('-');
  return parts.length >= 3 && parts.some((part) => part.length <= 2 && !SHORT_PARTS.has(part));
}

/** Lowercased words, possessives and edge hyphens removed, stopwords and short words dropped. */
export function tokenize(text: string, exclude: ReadonlySet<string> = new Set()): string[] {
  const tokens: string[] = [];
  for (const raw of text.toLowerCase().match(WORD) ?? []) {
    const word = raw.replace(/['’]s$/, '').replace(/['’]/g, '');
    if (word.length < 3 || word.length > 30) continue;
    if (STOPWORDS.has(word) || exclude.has(word) || looksLikeMarkup(word)) continue;
    tokens.push(word);
  }
  return tokens;
}

/** Two-word phrases from consecutive content words within a sentence or line. */
export function bigrams(text: string, exclude: ReadonlySet<string> = new Set()): string[] {
  const phrases: string[] = [];
  for (const sentence of text.toLowerCase().split(/[.!?\n;:,()]+/)) {
    const words = (sentence.match(WORD) ?? []).map((w) => w.replace(/['’]s$/, '').replace(/['’]/g, ''));
    for (let i = 0; i + 1 < words.length; i++) {
      const [a, b] = [words[i] ?? '', words[i + 1] ?? ''];
      const ok = (w: string) =>
        w.length >= 3 && !/^\d/.test(w) && !STOPWORDS.has(w) && !exclude.has(w) && !looksLikeMarkup(w);
      if (ok(a) && ok(b) && a !== b) phrases.push(`${a} ${b}`);
    }
  }
  return phrases;
}

const MONTH_WORD =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_ONLY = new RegExp(`^(?:(?:${MONTH_WORD})\\b|\\d+(?:st|nd|rd|th)?\\b|[\\s,./-])+$`, 'i');

/**
 * A title fit to show, or null: link residue and UI labels removed, leading emoji and symbols
 * dropped, whitespace collapsed. A title that is only a date ("December 2, 2026") is not a title.
 */
export function tidyTitle(raw: string): string | null {
  const title = markdownToText(raw)
    .replace(/\]\([^)]*\)?|[[\]]/g, ' ')
    .replace(/^[^\p{L}\p{N}"“‘'(]+/u, '')
    .replace(/[\s\-–—|•·:,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!title || DATE_ONLY.test(title) || title.length > 140) return null;
  return title;
}

/**
 * A readable title from a URL slug: `/changelog/account-usage-api` → "Account usage api". A date
 * at the start of the slug is dropped (`2026-11-12-bring-your-own-key` → "Bring your own key");
 * a slug that is only a date gives ''.
 */
export function titleFromUrl(url: string): string {
  try {
    const segments = new URL(url).pathname.split('/').filter(Boolean);
    const slug = decodeURIComponent(segments.at(-1) ?? '').replace(/\.(html?|php|aspx?)$/i, '');
    if (!slug) return url;
    const words = slug
      .replace(/[-_]+/g, ' ')
      .replace(/^\d{4}(?: \d{1,2}){0,2}\b/, '')
      .trim();
    if (!words) return '';
    const title = tidyTitle(words);
    return title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  } catch {
    return url;
  }
}

/** The first markdown heading, as a page title. */
export function titleFromMarkdown(markdown: string): string | null {
  const match = /^#{1,2}\s+(.+?)\s*#*\s*$/m.exec(markdown);
  return match?.[1] ? tidyTitle(match[1]) : null;
}

/** Plain-text snippet: markdown, tables and headings removed, whitespace collapsed, cut at a word. */
export function cleanSnippet(text: string, max = 200): string | null {
  const plain = markdownToText(text)
    .replace(/\s+/g, ' ')
    .replace(/(\s*-{3,}\s*)+/g, ' ')
    .replace(/\.{3,}/g, '…')
    .trim();
  if (plain.length < 20) return null;
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).trim()}…`;
}
