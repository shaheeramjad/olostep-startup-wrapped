import type { Wrapped } from '@/lib/pipeline/types';
import { firstSentence, shortDomain } from '@/lib/share/text';
import { color } from '@/lib/theme/tokens';

/**
 * The share images (docs/design.md §9). Satori renders these: flexbox only, inline styles, and
 * every element with several children needs `display: flex`. Only the hook number is blue.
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

function Footer({ assets, size }: { assets: Assets; size: number }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderTop: `1px solid ${color.border}`,
        paddingTop: size,
        color: color.muted,
        fontSize: size,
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
      <span style={{ fontFamily: 'PT Mono' }}>{assets.host}</span>
    </div>
  );
}

function Top({ wrapped, size }: { wrapped: Wrapped; size: number }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        color: color.muted,
        fontSize: size,
      }}
    >
      <span style={{ fontFamily: 'PT Mono', color: color.heading }}>{shortDomain(wrapped.site.domain)}</span>
      <span style={{ letterSpacing: size * 0.08, fontWeight: 500 }}>WRAPPED {wrapped.year}</span>
    </div>
  );
}

function HookBlock({ wrapped, number, label }: { wrapped: Wrapped; number: number; label: number }) {
  const { hook } = wrapped;
  const long = hook.value.length > 6;
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {hook.approximate && (
        <span style={{ fontSize: label * 0.8, color: color.muted, fontWeight: 500 }}>About</span>
      )}
      <span
        style={{
          fontSize: long ? number * 0.55 : number,
          lineHeight: 1,
          fontWeight: 600,
          color: color.primary,
          letterSpacing: -number * 0.02,
          marginTop: hook.approximate ? label * 0.1 : 0,
        }}
      >
        {hook.value}
      </span>
      <span style={{ fontSize: label, color: color.heading, fontWeight: 500, marginTop: label * 0.35 }}>
        {hook.label}
      </span>
    </div>
  );
}

function roastLine(wrapped: Wrapped): string | null {
  return wrapped.cards.roast.status === 'ok' ? firstSentence(wrapped.cards.roast.data.roast) : null;
}

export function LandscapeImage({ wrapped, assets }: { wrapped: Wrapped; assets: Assets }) {
  const roast = roastLine(wrapped);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: color.paper,
        padding: 64,
        fontFamily: 'Roboto',
      }}
    >
      <Top wrapped={wrapped} size={26} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <HookBlock wrapped={wrapped} number={180} label={40} />
        {roast && (
          <span
            style={{
              fontSize: 28,
              lineHeight: 1.4,
              color: color.text,
              maxWidth: 1000,
              lineClamp: 2,
              display: 'block',
            }}
          >
            “{roast}”
          </span>
        )}
      </div>
      <Footer assets={assets} size={22} />
    </div>
  );
}

/** Up to three supporting facts for the story image, skipping the one already used as the hook. */
function storyFacts(wrapped: Wrapped): string[] {
  const { shipped, words, ai, mentions } = wrapped.cards;
  const facts: string[] = [];
  if (shipped.status === 'ok' && !wrapped.hook.label.startsWith('things shipped') && shipped.data.total > 0) {
    facts.push(`${shipped.data.estimated ? 'About ' : ''}${shipped.data.total} things shipped`);
  }
  if (ai.status === 'ok' && ai.data.answered > 0 && !wrapped.hook.label.startsWith('AI answers')) {
    facts.push(`In ${ai.data.mentioned} of ${ai.data.answered} AI answers`);
  }
  const top = words.status === 'ok' ? words.data.topWords[0] : undefined;
  if (top) facts.push(`Favourite word: “${top.term}”`);
  if (mentions.status === 'ok' && mentions.data.items.length > 0) {
    facts.push(
      `${mentions.data.items.length} ${mentions.data.items.length === 1 ? 'place' : 'places'} wrote about you`,
    );
  }
  return facts.slice(0, 3);
}

export function StoryImage({ wrapped, assets }: { wrapped: Wrapped; assets: Assets }) {
  const roast = roastLine(wrapped);
  const facts = storyFacts(wrapped);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: color.paper,
        // Story apps draw their progress bar and profile over the top ~220 px and the reply bar over
        // the bottom ~340 px, so content stays inside that safe zone.
        padding: '220px 80px 340px',
        fontFamily: 'Roboto',
      }}
    >
      <Top wrapped={wrapped} size={34} />
      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 120 }}>
        <HookBlock wrapped={wrapped} number={320} label={64} />
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          marginTop: 80,
          borderTop: `1px solid ${color.border}`,
        }}
      >
        {facts.map((fact) => (
          <span
            key={fact}
            style={{
              fontSize: 40,
              color: color.heading,
              padding: '28px 0',
              borderBottom: `1px solid ${color.border}`,
            }}
          >
            {fact}
          </span>
        ))}
      </div>
      {roast && (
        <span
          style={{
            fontSize: 40,
            lineHeight: 1.4,
            color: color.text,
            marginTop: 64,
            lineClamp: 4,
            display: 'block',
          }}
        >
          “{roast}”
        </span>
      )}
      {/* flexShrink 0: Satori shrinks flex children by default, which ate this gap. */}
      <div
        style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto', paddingTop: 56, flexShrink: 0 }}
      >
        <Footer assets={assets} size={30} />
      </div>
    </div>
  );
}

/** Shown for links whose Wrapped is still running or missing. */
export function GenericImage({ assets, format }: { assets: Assets; format: ShareFormat }) {
  const big = format === 'story' ? 120 : 88;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: color.paper,
        padding: 64,
        fontFamily: 'Roboto',
      }}
    >
      <span style={{ fontSize: 26, color: color.muted, letterSpacing: 2 }}>WRAPPED 2026</span>
      <span style={{ fontSize: big, lineHeight: 1.1, color: color.heading, maxWidth: 900 }}>
        Your startup’s year, wrapped
      </span>
      <Footer assets={assets} size={22} />
    </div>
  );
}
