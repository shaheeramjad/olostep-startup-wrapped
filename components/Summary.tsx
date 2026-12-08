import type { ReactNode } from 'react';
import { ENGINES } from '@/lib/pipeline/engines';
import { comparisonText, type Comparison } from '@/lib/compare';
import type { Wrapped } from '@/lib/pipeline/types';
import { MonthChart } from './cards/MonthChart';

/**
 * The year at a glance (docs/design.md §7): every result on one screen, as tiles cut from the same
 * receipt paper, after the story. Tiles for missing cards are left out, never shown empty.
 */

type Tone = 'paper' | 'blue' | 'navy';

const TONES: Record<Tone, { tile: string; label: string }> = {
  paper: { tile: 'bg-surface text-heading', label: 'border-rule text-muted' },
  blue: { tile: 'bg-primary text-white', label: 'border-white/30 text-white/85' },
  navy: { tile: 'bg-navy text-white', label: 'border-white/20 text-white/75' },
};

function Tile({
  label,
  note,
  tone = 'paper',
  className = '',
  children,
}: {
  label: string;
  note?: string;
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <div
      className={`flex min-h-[170px] flex-col p-5 shadow-[0_1px_2px_rgb(10_37_64/.08),0_12px_28px_rgb(10_37_64/.08)] ${t.tile} ${className}`}
    >
      <p
        className={`flex justify-between gap-3 border-b-[1.5px] border-dashed pb-2 font-mono text-xs tracking-[.06em] uppercase ${t.label}`}
      >
        <span>{label}</span>
        {note && <span className="tabular">{note}</span>}
      </p>
      <div className="mt-auto pt-6">{children}</div>
    </div>
  );
}

const big = 'display text-[72px] tabular sm:text-[88px]';

function clock(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export function Summary({
  wrapped,
  comparison = null,
}: {
  wrapped: Wrapped;
  comparison?: Comparison | null;
}) {
  const { shipped, words, ai, mentions, roast } = wrapped.cards;
  const top = words.status === 'ok' ? words.data.topWords[0] : undefined;
  const phrase = words.status === 'ok' ? words.data.topPhrases[0] : undefined;
  const answered = ai.status === 'ok' ? ai.data.answers.filter((a) => a.status === 'answered') : [];
  const ranks = answered.map((a) => a.position).filter((p): p is number => p !== null);
  const best = ranks.length > 0 ? Math.min(...ranks) : null;
  const engines = [...new Set(answered.map((a) => ENGINES[a.engine].label))].join(' and ');
  const pagesRead = words.status === 'ok' ? words.data.pagesRead : null;

  return (
    <div className="grid grid-flow-dense auto-rows-[minmax(170px,auto)] grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {shipped.status === 'ok' && (
        <Tile
          label="Shipped"
          note={shipped.data.estimated ? 'estimated' : undefined}
          tone="blue"
          className="col-span-2 lg:col-span-1 lg:row-span-2"
        >
          <p className={`${big} text-[120px]! sm:text-[160px]!`}>
            {shipped.data.estimated && <span className="mr-2 text-[40px] text-white/80 italic">about</span>}
            {shipped.data.total.toLocaleString('en-US')}
          </p>
          <p className="mt-2 font-serif text-2xl leading-tight">things shipped in {shipped.data.year}</p>
          {comparison && (
            <p className="mt-2 text-sm text-white/85">{comparisonText(comparison, shipped.data.year)}</p>
          )}
          {shipped.data.byMonth && (
            <MonthChart
              counts={shipped.data.byMonth}
              year={shipped.data.year}
              tone="blue"
              compact
              className="mt-6"
            />
          )}
        </Tile>
      )}
      {top && (
        <Tile label="Word of the year" note={`${top.count.toLocaleString('en-US')}×`}>
          <p className="display text-[44px] break-words text-primary italic sm:text-[56px]">“{top.term}”</p>
          <p className="mt-2 text-sm text-muted">
            on {top.pages} of {pagesRead} pages
          </p>
        </Tile>
      )}
      {ai.status === 'ok' && ai.data.answered > 0 && (
        <Tile
          label={engines || 'AI answers'}
          note={`${ai.data.mentioned}/${ai.data.answered} named`}
          tone="navy"
        >
          <p className={`${big} text-primary-light`}>
            {best !== null ? `#${best}` : `${ai.data.mentioned}/${ai.data.answered}`}
          </p>
          <p className="mt-2 text-sm text-white/80">
            {best !== null ? `best rank for a buyer question` : 'AI answers that mention you'}
          </p>
        </Tile>
      )}
      {mentions.status === 'ok' && mentions.data.items.length > 0 && (
        <Tile label="Write-ups" note="web" className="row-span-2">
          <p className={big}>{mentions.data.items.length}</p>
          <p className="mt-2 text-sm text-muted">about you, not by you</p>
          <ul className="rule-dashed mt-4 grid gap-1 pt-3 font-mono text-xs text-muted">
            {[...new Set(mentions.data.items.map((i) => i.domain))].slice(0, 5).map((domain) => (
              <li key={domain} className="truncate">
                {domain}
              </li>
            ))}
          </ul>
        </Tile>
      )}
      {phrase && (
        <Tile label="Phrase of the year" note={`${phrase.count}×`}>
          <p className="font-serif text-[32px] leading-[1.05] text-heading">“{phrase.term}”</p>
        </Tile>
      )}
      <Tile label="Receipt" note={`Wrapped ${wrapped.year}`}>
        <dl className="grid gap-1 font-mono text-xs text-muted">
          {pagesRead !== null && (
            <div className="flex justify-between gap-2">
              <dt>Pages read</dt>
              <dd className="text-heading tabular">{pagesRead}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt>Credits</dt>
            <dd className="text-heading tabular">
              {wrapped.usage.creditsEstimated ? '~' : ''}
              {wrapped.usage.creditsTotal}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Time</dt>
            <dd className="text-heading tabular">{clock(wrapped.durationMs)}</dd>
          </div>
        </dl>
      </Tile>
      {roast.status === 'ok' && (
        <Tile label="The roast" tone="navy" className="col-span-2 lg:col-span-4">
          <p className="font-serif text-[26px] leading-[1.15] text-white sm:text-[30px]">
            “{roast.data.roast}”
          </p>
        </Tile>
      )}
    </div>
  );
}
