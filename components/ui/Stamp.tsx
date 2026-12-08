import { useId } from 'react';

/**
 * A round ink stamp: text around the ring and a short word or number in the middle, pressed on
 * slightly crooked. Decorative (the same fact is always in the card's text), so it is aria-hidden.
 * `at` delays the press (the wr-stamp reveal).
 */
export function Stamp({
  ring,
  core,
  size = 112,
  tilt = -12,
  at,
  className = '',
}: {
  ring: string;
  core: string;
  size?: number;
  tilt?: number;
  at?: number;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const text = `${ring.toUpperCase()} · ${ring.toUpperCase()} · `;
  return (
    <span
      aria-hidden
      className={`pointer-events-none block text-primary ${at === undefined ? '' : 'wr-stamp'} ${className}`}
      style={{
        width: size,
        height: size,
        rotate: `${tilt}deg`,
        ...(at === undefined ? {} : ({ '--d': `${at}ms` } as Record<string, string>)),
      }}
    >
      <svg viewBox="0 0 120 120" width={size} height={size} className="overflow-visible">
        <defs>
          <path id={`${id}-ring`} d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <circle cx="60" cy="60" r="57" fill="var(--olo-primary-soft)" fillOpacity="0.85" />
        <circle cx="60" cy="60" r="57" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <text
          fill="currentColor"
          style={{ font: '600 10.5px var(--olo-font-sans)', letterSpacing: '0.08em' }}
        >
          <textPath href={`#${id}-ring`} textLength="272" lengthAdjust="spacingAndGlyphs">
            {text}
          </textPath>
        </text>
        <text
          x="60"
          y="61"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="currentColor"
          style={{ font: `400 ${core.length > 4 ? 20 : 30}px var(--olo-font-serif)` }}
        >
          {core}
        </text>
      </svg>
    </span>
  );
}
