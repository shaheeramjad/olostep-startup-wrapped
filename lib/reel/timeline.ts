/**
 * The reel's script: which scenes play, when, and the facts each one shows. Pure data from a
 * Wrapped, so the timing and copy are unit-tested; drawing and music (components/reel/) only read it.
 *
 * Everything is on a 120 BPM grid (a beat is 0.5 s), so cuts land on the music's beats.
 */
import { ENGINES } from '../pipeline/engines';
import { displayName } from '../share/text';
import type { Comparison } from '../compare';
import type { Wrapped } from '../pipeline/types';

export const BPM = 120;
export const BEAT = 60 / BPM;
export const FPS = 30;
export const SIZE = { width: 1080, height: 1920 } as const;

export type Scene =
  | {
      kind: 'intro';
      start: number;
      duration: number;
      name: string;
      domain: string;
      year: number;
      /** The hook as one line ("about 67 things shipped in 2026"), shown in the first second. */
      teaser: string;
    }
  | {
      kind: 'shipped';
      start: number;
      duration: number;
      total: number;
      approximate: boolean;
      year: number;
      chips: string[];
      /** The two most recent releases with a title: `Nov 4`, title. */
      latest: { date: string; title: string }[];
      /** Things shipped per month, January first, when the Wrapped has them (shown instead of `latest`). */
      months: number[] | null;
      /** "More than 82% of startups we’ve wrapped", when there are enough to compare with. */
      compare: string | null;
    }
  | {
      kind: 'words';
      start: number;
      duration: number;
      top: string;
      topCount: number;
      topPages: number;
      bars: { term: string; count: number }[];
      phrases: string[];
    }
  | {
      kind: 'ai';
      start: number;
      duration: number;
      mentioned: number;
      answered: number;
      rows: { question: string; engine: string; rank: string; hit: boolean }[];
    }
  | {
      kind: 'mentions';
      start: number;
      duration: number;
      count: number;
      items: { title: string; domain: string }[];
    }
  | { kind: 'roast'; start: number; duration: number; roast: string; prediction: string }
  | { kind: 'outro'; start: number; duration: number; site: string; name: string };

export interface Reel {
  scenes: Scene[];
  duration: number;
  /** Times (s) of the reveal moments the music marks with a hit: each card's big number or word. */
  hits: number[];
  /** When the confetti goes off, if there is a roast. */
  confettiAt: number | null;
}

const KIND_SHORT: Record<string, [string, string]> = {
  changelog: ['changelog entry', 'changelog entries'],
  blog: ['blog post', 'blog posts'],
  docs: ['docs update', 'docs updates'],
  product: ['product update', 'product updates'],
};

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Draft = DistributiveOmit<Scene, 'start' | 'duration'>;

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/**
 * Beats per scene. A short intro (2 s) so the hook is on screen in the first second, as feeds
 * reward; cards get 8 beats (4 s); the roast gets longer to read.
 */
const BEATS = { intro: 4, shipped: 8, words: 8, ai: 8, mentions: 8, roast: 12, outro: 7 } as const;

/** When a scene's big reveal lands, after its start (the music hits here). */
export const REVEAL_AT = 2 * BEAT;

/** The reel for one Wrapped. Cards that did not come back are left out, not shown empty. */
export function buildReel(wrapped: Wrapped, site: string, comparison: Comparison | null = null): Reel {
  const { shipped, words, ai, mentions, roast } = wrapped.cards;
  const name = displayName(wrapped);
  const { hook } = wrapped;
  const teaser = `${hook.approximate ? 'about ' : ''}${hook.value} ${hook.label}`;
  const drafts: Draft[] = [{ kind: 'intro', name, domain: wrapped.site.domain, year: wrapped.year, teaser }];

  if (shipped.status === 'ok') {
    const d = shipped.data;
    drafts.push({
      kind: 'shipped',
      total: d.total,
      approximate: d.estimated,
      year: d.year,
      chips: Object.entries(d.byKind)
        .filter(([, n]) => n > 0)
        .map(([kind, n]) => {
          const [one, many] = KIND_SHORT[kind] ?? [kind, kind];
          return `${n} ${n === 1 ? one : many}`;
        })
        .slice(0, 3),
      latest: d.highlights
        .filter((h) => h.title)
        .slice(0, 2)
        .map((h) => ({ date: shortDate(h.date), title: h.title })),
      months: d.byMonth && d.byMonth.length === 12 && d.byMonth.some((n) => n > 0) ? d.byMonth : null,
      compare: comparison ? `More than ${comparison.percent}% of startups we’ve wrapped` : null,
    });
  }
  if (words.status === 'ok' && words.data.topWords[0]) {
    const [top, ...rest] = words.data.topWords;
    drafts.push({
      kind: 'words',
      top: top.term,
      topCount: top.count,
      topPages: top.pages,
      bars: rest.slice(0, 4).map((w) => ({ term: w.term, count: w.count })),
      phrases: words.data.topPhrases.slice(0, 3).map((p) => p.term),
    });
  }
  if (ai.status === 'ok' && ai.data.answered > 0) {
    drafts.push({
      kind: 'ai',
      mentioned: ai.data.mentioned,
      answered: ai.data.answered,
      rows: ai.data.answers
        .filter((a) => a.status === 'answered')
        .slice(0, 3)
        .map((a) => ({
          question: a.question,
          engine: ENGINES[a.engine].label,
          rank: a.position ? `#${a.position}` : a.mentioned ? 'Cited' : 'Not mentioned',
          hit: a.mentioned,
        })),
    });
  }
  if (mentions.status === 'ok' && mentions.data.items.length > 0) {
    drafts.push({
      kind: 'mentions',
      count: mentions.data.items.length,
      items: mentions.data.items.slice(0, 4).map((i) => ({ title: i.title, domain: i.domain })),
    });
  }
  if (roast.status === 'ok') {
    drafts.push({ kind: 'roast', roast: roast.data.roast, prediction: roast.data.prediction });
  }
  drafts.push({ kind: 'outro', site, name });

  let start = 0;
  const scenes = drafts.map((draft) => {
    const duration = BEATS[draft.kind] * BEAT;
    const scene = { ...draft, start, duration } as Scene;
    start += duration;
    return scene;
  });

  const roastScene = scenes.find((s) => s.kind === 'roast');
  return {
    scenes,
    duration: start,
    hits: scenes.filter((s) => s.kind !== 'intro' && s.kind !== 'outro').map((s) => s.start + REVEAL_AT),
    confettiAt: roastScene ? roastScene.start + roastScene.duration - 4 * BEAT : null,
  };
}

/** The scene playing at time t, and how far into it we are. */
export function sceneAt(reel: Reel, t: number): { scene: Scene; local: number; index: number } {
  const index = Math.max(
    0,
    reel.scenes.findLastIndex((s) => s.start <= t),
  );
  const scene = reel.scenes[index] ?? reel.scenes[0];
  if (!scene) throw new Error('A reel always has an intro and an outro');
  return { scene, local: t - scene.start, index };
}

/** The download's file name: `acme.dev-wrapped-2026.mp4`. */
export const reelFileName = (wrapped: Wrapped) => `${wrapped.site.domain}-wrapped-${wrapped.year}.mp4`;
