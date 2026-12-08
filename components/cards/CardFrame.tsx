import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { EndpointChip } from '../ui/EndpointChip';
import { Receipt } from '../ui/Receipt';
import { ui } from '../ui/styles';
import { delay } from './motion';

export const CARD_COUNT = 5;

/**
 * The shared frame of every Wrapped card: a receipt with the domain and "2 / 5" on its header
 * line, a blue kicker with the card's title, the body, and a footer with the endpoints behind it.
 * `stamp` sits in the top-right corner of the body.
 */
export function CardFrame({
  index,
  title,
  domain,
  endpoints = [],
  footnote,
  stamp,
  tone = 'light',
  children,
}: {
  index: number;
  title: string;
  domain: string;
  endpoints?: string[];
  footnote?: ReactNode;
  stamp?: ReactNode;
  tone?: 'light' | 'dark';
  children: ReactNode;
}) {
  const dark = tone === 'dark';
  return (
    <article aria-label={`${title}, card ${index} of ${CARD_COUNT}`} className="relative h-full">
      <Receipt left={domain} right={`${index} / ${CARD_COUNT}`} tone={tone} bodyClassName="min-h-[560px]">
        <div className="relative mt-6 flex flex-1 flex-col">
          {stamp && (
            <div className="absolute -top-5 -right-5 z-10 origin-top-right scale-[.72] sm:-top-2 sm:-right-4 sm:scale-100">
              {stamp}
            </div>
          )}
          <p>
            <span className={dark ? ui.kickerDark : ui.kicker}>{title}</span>
          </p>
          <div className="mt-5 flex flex-1 flex-col">{children}</div>
        </div>
        {(footnote || endpoints.length > 0) && (
          <footer
            className={`mt-8 flex flex-wrap items-center gap-2 border-t-[1.5px] border-dashed pt-4 font-mono text-xs ${
              dark ? 'border-white/20 text-white/70' : 'border-rule text-muted'
            }`}
          >
            {footnote && <span className="mr-auto">{footnote}</span>}
            {endpoints.map((endpoint) => (
              <EndpointChip key={endpoint}>{endpoint}</EndpointChip>
            ))}
          </footer>
        )}
      </Receipt>
    </article>
  );
}

/** A card whose step did not produce data: same receipt, a plain note, never an error colour. */
export function UnavailableCard({
  index,
  title,
  domain,
  note,
}: {
  index: number;
  title: string;
  domain: string;
  note: string;
}) {
  return (
    <CardFrame index={index} title={title} domain={domain}>
      <div className="wr-rise my-auto" style={delay(100)}>
        <Info aria-hidden size={20} strokeWidth={1.75} className="text-muted" />
        <p className="mt-4 font-serif text-[34px] leading-[1.05] text-heading">Nothing here this time</p>
        <p className="mt-3 max-w-[40ch] text-text">{note}</p>
      </div>
    </CardFrame>
  );
}

/**
 * The big number or word of a card, in the serif. `prefix` is the italic "about" for estimates.
 * `value` brings its own animation (a count-up or letters); the label rises in at `labelAt` ms.
 */
export function Hook({
  prefix,
  value,
  label,
  labelAt = 350,
  tone = 'blue',
}: {
  prefix?: string;
  value: ReactNode;
  label: string;
  labelAt?: number;
  tone?: 'blue' | 'ink';
}) {
  return (
    <div>
      <p
        className={`display flex items-baseline gap-3 text-[104px] tabular sm:text-[128px] ${
          tone === 'blue' ? 'text-primary' : 'text-heading'
        }`}
      >
        {prefix && (
          <span className="wr-rise text-[40px] text-muted italic sm:text-[48px]" style={delay(0)}>
            {prefix}
          </span>
        )}
        <span>{value}</span>
      </p>
      <p
        className="wr-rise mt-3 font-serif text-[28px] leading-[1.1] text-heading sm:text-[32px]"
        style={delay(labelAt)}
      >
        {label}
      </p>
    </div>
  );
}

/** A receipt line item: a blue asterisk, then the text. */
export function Item({ children, at }: { children: ReactNode; at: number }) {
  return (
    <li className="wr-rise flex gap-2.5 text-text" style={delay(at)}>
      <span aria-hidden className="text-primary">
        ✳
      </span>
      <span>{children}</span>
    </li>
  );
}
