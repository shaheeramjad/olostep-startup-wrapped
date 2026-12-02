'use client';

import { Check, Circle, CircleAlert, LoaderCircle, Minus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { RunErrorKind } from '@/lib/pipeline/run';
import type { StepName, StepState } from '@/lib/pipeline/types';
import type { StepCopy } from '@/lib/ui/steps';
import { EndpointChip } from './ui/EndpointChip';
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
        <h1 className="mt-4 text-2xl font-normal text-heading">{FAILURE_TITLES[failure.kind]}</h1>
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
      <p className={ui.eyebrow}>Wrapped 2026</p>
      <h1 className="mt-2 text-2xl font-normal text-heading sm:text-[32px] sm:leading-[38px]">
        Making <span className="break-all">{domain}</span>’s Wrapped
      </h1>
      <p className="mt-3 text-text">
        This usually takes a minute or two. You can close this page: your link will have the result.
      </p>
      <p className="mt-6 flex items-center justify-between text-sm text-muted">
        <span className="tabular">
          {done} of {copy.length} steps done
        </span>
        <span className="tabular" aria-label="Time elapsed">
          {now === null ? '0:00' : clock(now - new Date(createdAt).getTime())}
        </span>
      </p>
      <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-border-soft">
        <div
          className="h-1 rounded-full bg-primary transition-[width] duration-200 ease-olo"
          style={{ width: `${Math.round((done / copy.length) * 100)}%` }}
        />
      </div>
      <ol className="mt-6 divide-y divide-border-soft border-y border-border-soft" aria-label="Steps">
        {copy.map(({ step, label, endpoint }) => {
          const s = state.steps[step];
          return (
            <li
              key={step}
              className={`flex items-center gap-3 px-2 py-3 ${s === 'running' ? 'bg-primary-soft/60' : ''}`}
            >
              <StepIcon state={s} />
              <span className={`min-w-0 flex-1 ${s ? 'text-heading' : 'text-muted'}`}>
                {label}
                {s && <span className="sr-only">: {STATE_TEXT[s]}</span>}
              </span>
              {endpoint && (
                <span className="hidden sm:inline-flex">
                  <EndpointChip>{endpoint}</EndpointChip>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {done} of {copy.length} steps done
      </p>
    </div>
  );
}
