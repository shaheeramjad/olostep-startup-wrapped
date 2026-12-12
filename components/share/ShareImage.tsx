import type { ReactNode } from 'react';
import type { Comparison } from '@/lib/compare';
import type { Wrapped } from '@/lib/pipeline/types';
import { firstSentence, shortDomain } from '@/lib/share/text';
import { color } from '@/lib/theme/tokens';

/**
 * The share images (docs/design.md §9), in the receipt look of the page: a white receipt with
 * zigzag edges on the warm desk, the hook in the serif, labels in PT Mono. Satori renders these:
 * flexbox only, inline styles, and every element with several children needs `display: flex`.
 */

export type ShareFormat = 'landscape' | 'story';
export const SHARE_SIZES: Record<ShareFormat, { width: number; height: number }> = {
  landscape: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
};

interface Assets {
  wordmark: string;
  host: string;
}

const SERIF = 'Instrument Serif';
const MONO = 'PT Mono';
const SANS = 'Roboto';

/** A strip of desk-coloured teeth that makes a straight edge look torn, like a till receipt. */
function zigzag(width: number, edge: 'top' | 'bottom', tooth = 14): string {
  const h = tooth / 2;
  let d = '';
  for (let x = 0; x < width; x += tooth) {
    d +=
      edge === 'top'
        ? `M${x} 0 L${x + tooth / 2} ${h} L${x + tooth} 0 Z `
        : `M${x} ${h} L${x + tooth / 2} 0 L${x + tooth} ${h} Z `;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}"><path d="${d}" fill="${color.desk}"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The receipt slip: white, torn top and bottom, a mono header line. */
function Slip({
  width,
  left,
  right,
  pad,
  label,
  grow = false,
  children,
}: {
  width: number;
  left: string;
  right: string;
  pad: number;
  label: number;
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width,
        position: 'relative',
        background: color.surface,
        padding: `${pad * 0.9}px ${pad}px`,
        boxShadow: '0 24px 48px rgba(10, 37, 64, 0.14)',
        ...(grow ? { flexGrow: 1 } : {}),
      }}
    >
      <img
        src={zigzag(width, 'top')}
        alt=""
        width={width}
        height={7}
        style={{ position: 'absolute', top: 0, left: 0 }}
      />
      <img
        src={zigzag(width, 'bottom')}
        alt=""
        width={width}
        height={7}
        style={{ position: 'absolute', bottom: 0, left: 0 }}
      />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontFamily: MONO,
          fontSize: label,
          color: color.muted,
          letterSpacing: label * 0.06,
          paddingBottom: label * 0.8,
          borderBottom: `2px dashed ${color.rule}`,
        }}
      >
        <span>{left.toUpperCase()}</span>
        <span>{right.toUpperCase()}</span>
      </div>
      {children}
    </div>
  );
}

/** A round ink stamp: the year in the serif inside two rings. */
function Stamp({ size }: { size: number }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: size,
        border: `${Math.round(size * 0.025)}px solid ${color.primary}`,
        background: color.primarySoft,
        transform: 'rotate(-12deg)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: size * 0.74,
          height: size * 0.74,
          borderRadius: size,
          border: `${Math.max(1, Math.round(size * 0.012))}px solid ${color.primary}`,
          color: color.primary,
        }}
      >
        <span style={{ fontFamily: MONO, fontSize: size * 0.1, letterSpacing: size * 0.012 }}>WRAPPED</span>
        <span style={{ fontFamily: SERIF, fontSize: size * 0.32, lineHeight: 1 }}>’26</span>
      </div>
    </div>
  );
}

function Hook({ wrapped, number, label }: { wrapped: Wrapped; number: number; label: number }) {
  const { hook } = wrapped;
  const size = hook.value.length > 6 ? number * 0.55 : number;
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'baseline' }}>
        {hook.approximate && (
          <span
            style={{
              fontFamily: SERIF,
              fontStyle: 'italic',
              fontSize: size * 0.36,
              color: color.muted,
              marginRight: size * 0.08,
            }}
          >
            about
          </span>
        )}
        <span
          style={{
            fontFamily: SERIF,
            fontSize: size,
            lineHeight: 0.9,
            color: color.primary,
            letterSpacing: -size * 0.03,
          }}
        >
          {hook.value}
        </span>
      </div>
      <span
        style={{
          fontFamily: SERIF,
          fontSize: label,
          lineHeight: 1.1,
          color: color.heading,
          marginTop: label * 0.2,
        }}
      >
        {hook.label}
      </span>
    </div>
  );
}

function MadeWith({ assets, size, stacked = false }: { assets: Assets; size: number; stacked?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: stacked ? 'column' : 'row',
        alignItems: 'center',
        gap: stacked ? size * 0.5 : 0,
        justifyContent: 'space-between',
        fontFamily: SANS,
        fontSize: size,
        color: color.muted,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.5 }}>
        <span>Made with</span>
        <img
          src={assets.wordmark}
          alt=""
          width={Math.round(size * 1.3 * 3.36)}
          height={Math.round(size * 1.3)}
        />
      </div>
      <span style={{ fontFamily: MONO }}>{assets.host}</span>
    </div>
  );
}

function roastLine(wrapped: Wrapped): string | null {
  return wrapped.cards.roast.status === 'ok' ? firstSentence(wrapped.cards.roast.data.roast) : null;
}

/** "Shipped more than 95% of the 40 startups we’ve wrapped", for a rank that flatters (bragRank). */
const rankLine = (rank: Comparison) =>
  `Shipped more than ${rank.percent}% of the ${rank.others.toLocaleString('en-US')} startups we’ve wrapped`;

export function LandscapeImage({
  wrapped,
  assets,
  rank = null,
}: {
  wrapped: Wrapped;
  assets: Assets;
  rank?: Comparison | null;
}) {
  const roast = roastLine(wrapped);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: color.desk,
        padding: '36px 56px',
        gap: 48,
        fontFamily: SANS,
      }}
    >
      <Slip
        width={760}
        left={shortDomain(wrapped.site.domain)}
        right={`Wrapped ${wrapped.year}`}
        pad={40}
        label={18}
      >
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 28 }}>
          <Hook wrapped={wrapped} number={rank ? 150 : 170} label={40} />
        </div>
        {rank && (
          <span
            style={{
              fontFamily: SANS,
              fontWeight: 500,
              fontSize: 22,
              color: color.primaryPressed,
              marginTop: 14,
            }}
          >
            {rankLine(rank)}
          </span>
        )}
        {roast && (
          <span
            style={{
              fontFamily: SERIF,
              fontSize: 28,
              lineHeight: 1.18,
              color: color.text,
              marginTop: 'auto',
              paddingTop: 18,
              borderTop: `2px dashed ${color.rule}`,
              lineClamp: 2,
              display: 'block',
            }}
          >
            “{roast}”
          </span>
        )}
      </Slip>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          alignItems: 'center',
          flex: 1,
          paddingTop: 30,
          paddingBottom: 6,
        }}
      >
        <Stamp size={200} />
        <div
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, flexShrink: 0 }}
        >
          <MadeWith assets={assets} size={22} stacked />
        </div>
      </div>
    </div>
  );
}

/** Up to three supporting facts for the story image, skipping the one already used as the hook. */
function storyFacts(wrapped: Wrapped, rank: Comparison | null): [string, string][] {
  const { shipped, words, ai, mentions } = wrapped.cards;
  const facts: [string, string][] = [];
  if (rank) facts.push(['Shipped more than', `${rank.percent}% of startups`]);
  if (shipped.status === 'ok' && !wrapped.hook.label.startsWith('things shipped') && shipped.data.total > 0) {
    facts.push(['Shipped', `${shipped.data.estimated ? 'about ' : ''}${shipped.data.total}`]);
  }
  if (ai.status === 'ok' && ai.data.answered > 0 && !wrapped.hook.label.startsWith('AI answers')) {
    facts.push(['AI answers', `${ai.data.mentioned} of ${ai.data.answered}`]);
  }
  const top = words.status === 'ok' ? words.data.topWords[0] : undefined;
  if (top) facts.push(['Word of the year', `“${top.term}”`]);
  if (mentions.status === 'ok' && mentions.data.items.length > 0) {
    facts.push(['Wrote about you', String(mentions.data.items.length)]);
  }
  return facts.slice(0, 3);
}

export function StoryImage({
  wrapped,
  assets,
  rank = null,
}: {
  wrapped: Wrapped;
  assets: Assets;
  rank?: Comparison | null;
}) {
  const roast = roastLine(wrapped);
  const facts = storyFacts(wrapped, rank);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        background: color.desk,
        // Story apps draw their progress bar and profile over the top ~220 px and the reply bar over
        // the bottom ~340 px, so content stays inside that safe zone.
        padding: '220px 80px 340px',
        fontFamily: SANS,
      }}
    >
      <Slip
        width={920}
        left={shortDomain(wrapped.site.domain)}
        right={`Wrapped ${wrapped.year}`}
        pad={64}
        label={28}
        grow
      >
        <div style={{ display: 'flex', position: 'absolute', top: 120, right: 56 }}>
          <Stamp size={210} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 150 }}>
          <Hook wrapped={wrapped} number={300} label={66} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 56 }}>
          {facts.map(([label, value]) => (
            <div
              key={label}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                padding: '20px 0',
                borderTop: `2px dashed ${color.rule}`,
              }}
            >
              <span style={{ fontFamily: MONO, fontSize: 28, color: color.muted, letterSpacing: 1.5 }}>
                {label.toUpperCase()}
              </span>
              <span style={{ fontFamily: SERIF, fontSize: 48, color: color.heading }}>{value}</span>
            </div>
          ))}
        </div>
        {roast && (
          <span
            style={{
              fontFamily: SERIF,
              fontSize: 52,
              lineHeight: 1.12,
              color: color.heading,
              marginTop: 'auto',
              paddingTop: 36,
              borderTop: `2px dashed ${color.rule}`,
              lineClamp: 4,
              display: 'block',
            }}
          >
            “{roast}”
          </span>
        )}
      </Slip>
      {/* flexShrink 0: Satori shrinks flex children by default, which ate this gap. */}
      <div style={{ display: 'flex', flexDirection: 'column', width: 920, marginTop: 40, flexShrink: 0 }}>
        <MadeWith assets={assets} size={30} />
      </div>
    </div>
  );
}

/** Shown for links whose Wrapped is still running or missing. */
export function GenericImage({ assets, format }: { assets: Assets; format: ShareFormat }) {
  const story = format === 'story';
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: color.desk,
        padding: story ? '220px 80px 340px' : 64,
        fontFamily: SANS,
      }}
    >
      <span style={{ fontFamily: MONO, fontSize: 26, color: color.primaryPressed, letterSpacing: 2 }}>
        STARTUP WRAPPED · 2026
      </span>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span
          style={{ fontFamily: SERIF, fontSize: story ? 150 : 104, lineHeight: 0.95, color: color.heading }}
        >
          Your startup’s
        </span>
        <span
          style={{
            fontFamily: SERIF,
            fontStyle: 'italic',
            fontSize: story ? 150 : 104,
            lineHeight: 0.95,
            color: color.primary,
          }}
        >
          year, wrapped
        </span>
      </div>
      <MadeWith assets={assets} size={story ? 30 : 22} />
    </div>
  );
}
