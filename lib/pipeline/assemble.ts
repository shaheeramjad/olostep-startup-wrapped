import type { Result } from '../result';
import type {
  AiVisibilityData,
  Card,
  Hook,
  MentionsData,
  ShippedData,
  StartupProfile,
  StepFailure,
  ThemesData,
  Wrapped,
} from './types';

/** Pure helpers that turn step results into the final Wrapped. */

export function toCard<T>(result: Result<T, StepFailure>): Card<T> {
  return result.ok
    ? { status: 'ok', data: result.value }
    : { status: 'unavailable', note: result.error.note };
}

/** The one line that has to read at thumbnail size: the strongest real number we have. */
export function chooseHook(
  profile: StartupProfile,
  cards: { shipped: Card<ShippedData>; words: Card<ThemesData>; ai: Card<AiVisibilityData> },
  year: number,
): Hook {
  const { shipped, words, ai } = cards;
  if (shipped.status === 'ok' && shipped.data.total >= 3) {
    return {
      value: String(shipped.data.total),
      label: `things shipped in ${year}`,
      approximate: shipped.data.estimated,
    };
  }
  if (ai.status === 'ok' && ai.data.answered > 0) {
    return {
      value: `${ai.data.mentioned}/${ai.data.answered}`,
      label: 'AI answers that mention you',
      approximate: false,
    };
  }
  const top = words.status === 'ok' ? words.data.topWords[0] : undefined;
  if (top)
    return { value: `“${top.term}”`, label: `said ${top.count} times on your site`, approximate: false };
  return { value: profile.name, label: `Wrapped ${year}`, approximate: false };
}

/** Every link behind a card, for the "How we made this" panel. */
export function collectSources(cards: {
  shipped: Card<ShippedData>;
  ai: Card<AiVisibilityData>;
  mentions: Card<MentionsData>;
}): Wrapped['sources'] {
  const sources: Wrapped['sources'] = [];
  const seen = new Set<string>();
  const add = (card: Wrapped['sources'][number]['card'], url: string, title?: string) => {
    const key = `${card} ${url}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push(title ? { card, url, title } : { card, url });
  };
  if (cards.shipped.status === 'ok')
    for (const h of cards.shipped.data.highlights) add('shipped', h.url, h.title);
  if (cards.ai.status === 'ok')
    for (const a of cards.ai.data.answers) for (const s of a.sources) add('ai', s.url, s.title);
  if (cards.mentions.status === 'ok')
    for (const m of cards.mentions.data.items) add('mentions', m.url, m.title);
  return sources;
}
