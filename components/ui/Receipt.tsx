import type { ReactNode } from 'react';

/**
 * A white receipt on the desk: zigzag edges, a soft lift and, optionally, a mono header line
 * ("RESEND.COM · 2 / 5"). `tone="dark"` is the navy slip used for the roast.
 */
export function Receipt({
  left,
  right,
  tone = 'light',
  className = '',
  bodyClassName = '',
  children,
}: {
  left?: ReactNode;
  right?: ReactNode;
  tone?: 'light' | 'dark';
  className?: string;
  /** Classes for the slip itself (for example a min height). */
  bodyClassName?: string;
  children: ReactNode;
}) {
  const dark = tone === 'dark';
  return (
    <div className={`receipt-lift h-full ${className}`}>
      <div
        className={`receipt flex h-full flex-col px-6 sm:px-8 ${dark ? 'bg-navy text-white' : 'bg-surface text-text'} ${bodyClassName}`}
      >
        {(left || right) && (
          <div
            className={`flex items-baseline justify-between gap-4 border-b-[1.5px] border-dashed pb-3 font-mono text-xs tracking-[.06em] uppercase ${
              dark ? 'border-white/20 text-white/70' : 'border-rule text-muted'
            }`}
          >
            <span className="min-w-0 truncate">{left}</span>
            {right && <span className="shrink-0 tabular">{right}</span>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
