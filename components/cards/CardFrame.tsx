import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { EndpointChip } from '../ui/EndpointChip';
import { ui } from '../ui/styles';
import { delay } from './motion';

export const CARD_COUNT = 5;

/** The shared frame of every Wrapped card: eyebrow, body, and the endpoints behind it. */
export function CardFrame({
  index,
  title,
  endpoints = [],
  footnote,
  children,
}: {
  index: number;
  title: string;
  endpoints?: string[];
  footnote?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      aria-label={`${title}, card ${index} of ${CARD_COUNT}`}
      className="relative flex h-full min-h-[500px] flex-col overflow-hidden rounded-lg border border-border bg-surface p-6 sm:p-8"
    >
      <p className={ui.eyebrow}>
        <span className="tabular">
          {index} of {CARD_COUNT}
        </span>
        <span aria-hidden className="mx-1.5">
          ·
        </span>
        {title}
      </p>
      <div className="mt-6 flex flex-1 flex-col">{children}</div>
      {(footnote || endpoints.length > 0) && (
        <footer className="mt-8 flex flex-wrap items-center gap-2 border-t border-border-soft pt-4 text-xs text-muted">
          {footnote && <span className="mr-auto">{footnote}</span>}
          {endpoints.map((endpoint) => (
            <EndpointChip key={endpoint}>{endpoint}</EndpointChip>
          ))}
        </footer>
      )}
    </article>
  );
}

/** A card whose step did not produce data: same frame, a plain note, never an error colour. */
export function UnavailableCard({ index, title, note }: { index: number; title: string; note: string }) {
  return (
    <CardFrame index={index} title={title}>
      <div className="wr-rise" style={delay(100)}>
        <Info aria-hidden size={24} strokeWidth={1.75} className="text-muted" />
        <p className="mt-4 text-xl text-heading">Nothing here this time</p>
        <p className="mt-2 max-w-[40ch] text-text">{note}</p>
      </div>
    </CardFrame>
  );
}

/**
 * The big number or line of a card. `prefix` is for "About". `value` brings its own animation
 * (a count-up or letters); the label rises in at `labelAt` ms.
 */
export function Hook({
  prefix,
  value,
  label,
  labelAt = 350,
}: {
  prefix?: string;
  value: ReactNode;
  label: string;
  labelAt?: number;
}) {
  return (
    <div>
      {prefix && (
        <p className="wr-rise text-lg text-muted" style={delay(0)}>
          {prefix}
        </p>
      )}
      <p className="text-[72px] leading-none font-medium tracking-[-0.02em] text-primary tabular sm:text-[88px]">
        {value}
      </p>
      <p className="wr-rise mt-3 text-xl text-heading" style={delay(labelAt)}>
        {label}
      </p>
    </div>
  );
}
