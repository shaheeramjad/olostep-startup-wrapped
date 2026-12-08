'use client';

import { Check, Circle, CircleAlert, LoaderCircle, Minus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { RunErrorKind } from '@/lib/pipeline/run';
import type { StepName, StepState } from '@/lib/pipeline/types';
import type { StepCopy } from '@/lib/ui/steps';
import { Receipt } from './ui/Receipt';
import { ui } from './ui/styles';

type Steps = Partial<Record<StepName, StepState>>;
type Status = 'running' | 'complete' | 'failed';
interface Failure {
  kind: RunErrorKind;
  message: string;
}

const POLL_MS = 1_500;

const FAILURE_TITLES: Record<RunErrorKind, string> = {
  unreachable: 'We couldn’t load that website',
  too_small: 'Not much to wrap yet',
  not_startup: 'That doesn’t look like a startup site',
  auth: 'We couldn’t finish this one',
  credits: 'We couldn’t finish this one',
};

/** What to do next. The title already says what happened, so the body never repeats it. */
const FAILURE_NEXT: Partial<Record<RunErrorKind, string>> = {
  unreachable: 'Check that the site is online and the address is spelled right, then try again.',
  too_small: 'There isn’t enough on the homepage to work with yet. Try your main product site.',
  not_startup: 'We make Wrapped for company and product websites. Check the address and try again.',
};

function StepIcon({ state }: { state: StepState | undefined }) {
  const common = { 'aria-hidden': true, size: 20, strokeWidth: 1.75 } as const;
  switch (state) {
    case 'running':
      return <LoaderCircle {...common} className="animate-spin text-primary" />;
    case 'done':
      return <Check {...common} className="animate-pop text-success" />;
    case 'failed':
    case 'timed_out':
      return <CircleAlert {...common} className="text-muted" />;
    case 'skipped':
      return <Minus {...common} className="text-subtle" />;
    default:
      return <Circle {...common} className="text-border" />;
  }
}

const STATE_TEXT: Record<StepState, string> = {
  running: 'in progress',
  done: 'done',
  failed: 'didn’t work this time',
  timed_out: 'ran out of time',
  skipped: 'skipped',
};

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The live progress screen. Polls the job and refreshes the page when the Wrapped is ready. */
export function ProgressView({
  slug,
  domain,
  createdAt,
  copy,
  initial,
}: {
  slug: string;
  domain: string;
  createdAt: string;
  copy: StepCopy[];
  initial: { status: Status; steps: Steps; error: Failure | null };
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  // Null until mounted, so the server and the browser render the same clock (no hydration mismatch).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (state.status !== 'running') return;
    setNow(Date.now());
    let stopped = false;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = async () => {
      try {
        const response = await fetch(`/api/wrapped/${slug}`, { cache: 'no-store' });
        if (response.ok && !stopped) {
          const next = (await response.json()) as { status: Status; steps: Steps; error: Failure | null };
          setState(next);
          if (next.status === 'complete') router.refresh();
        }
      } catch {
        // A missed poll is fine; the next one catches up.
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };
    let timer = setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [slug, state.status, router]);

  if (state.status === 'failed') {
    const failure = state.error ?? {
      kind: 'unreachable' as const,
      message: 'We couldn’t finish this one. Please try again.',
    };
    return (
      <div className="mx-auto max-w-[560px] py-16 text-center">
        <CircleAlert aria-hidden size={28} strokeWidth={1.75} className="mx-auto text-muted" />
        <h1 className="mt-4 font-serif text-[40px] leading-[1] font-normal text-heading">
          {FAILURE_TITLES[failure.kind]}
        </h1>
        <p className="mt-3 text-text">{FAILURE_NEXT[failure.kind] ?? failure.message}</p>
        <p className="mt-1 font-mono text-sm text-muted">{domain}</p>
        <Link href="/" className={`${ui.buttonPrimary} mt-8`}>
          Try another site
        </Link>
      </div>
    );
  }

  const done = Object.values(state.steps).filter((s) => s && s !== 'running').length;
  return (
    <div className="mx-auto max-w-[560px] py-12 sm:py-16">
      <p className={`${ui.mono} text-primary-pressed`}>Startup Wrapped · 2026</p>
      <h1 className="mt-3 font-serif text-[40px] leading-[1] font-normal tracking-[-0.02em] text-heading sm:text-5xl">
        Making <span className="break-all">{domain}</span>’s Wrapped
      </h1>
      <p className="mt-4 text-text">
        Your receipt is printing. It usually takes a minute or two, and you can close this page: your link
        will have the result.
      </p>

      <Receipt
        left={domain}
        right={now === null ? '0:00' : clock(now - new Date(createdAt).getTime())}
        className="mt-8"
      >
        <ol className="mt-3" aria-label="Steps">
          {copy.map(({ step, label, endpoint }) => {
            const s = state.steps[step];
            return (
              <li
                key={step}
                className={`flex items-baseline gap-3 border-b border-dashed border-border-soft py-2.5 font-mono text-[13px] last:border-0 ${
                  s ? 'animate-rise text-heading' : 'text-subtle'
                }`}
              >
                <span className="min-w-0 flex-1">
                  {label}
                  {endpoint && (
                    <span className={`mt-0.5 block text-xs ${s ? 'text-muted' : 'text-subtle'}`}>
                      {endpoint}
                    </span>
                  )}
                  {s && <span className="sr-only">: {STATE_TEXT[s]}</span>}
                </span>
                <span className="shrink-0 self-center">
                  <StepIcon state={s} />
                </span>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex items-center justify-between border-t-[1.5px] border-dashed border-rule pt-3 font-mono text-xs tracking-[.06em] text-muted uppercase">
          <span className="tabular">
            {done} of {copy.length} steps done
          </span>
          <span aria-hidden className="h-1 w-24 overflow-hidden bg-border-soft">
            <span
              className="block h-1 bg-primary transition-[width] duration-200 ease-olo"
              style={{ width: `${Math.round((done / copy.length) * 100)}%` }}
            />
          </span>
        </div>
      </Receipt>
      <p className="sr-only" aria-live="polite">
        {done} of {copy.length} steps done
      </p>
    </div>
  );
}
