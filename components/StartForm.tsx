'use client';

import { ArrowRight, ChevronRight, CircleAlert, Hourglass, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type FormEvent } from 'react';
import { LINKS } from '@/lib/config/app';
import { readOrigin } from './SourceTracker';
import { ui } from './ui/styles';

const EXAMPLES = ['resend.com', 'cal.com', 'plausible.io'];

type Status =
  | { state: 'idle' }
  | { state: 'submitting' }
  | { state: 'error'; message: string }
  | { state: 'limited'; code: 'rate_limited' | 'daily_cap'; message: string };

const LIMIT_TITLES = { rate_limited: 'That’s it for this hour', daily_cap: 'That’s all for today' } as const;

/** Shown instead of the form when a limit is reached (docs/design.md §7). */
function LimitPanel({
  status,
  onBack,
}: {
  status: Extract<Status, { state: 'limited' }>;
  onBack: () => void;
}) {
  return (
    <div
      role="status"
      className="w-full max-w-[600px] rounded-lg border border-rule bg-surface p-6 text-left sm:p-8"
    >
      <Hourglass aria-hidden size={24} strokeWidth={1.75} className="text-muted" />
      <h2 className="mt-4 font-serif text-[32px] leading-none text-heading">{LIMIT_TITLES[status.code]}</h2>
      <p className="mt-2 max-w-[52ch] text-text">{status.message}</p>
      <p className="mt-2 max-w-[52ch] text-text">
        Meanwhile, the startups that shipped the most this year have their receipts ready. The whole app is
        also open source: with your own Olostep key there are no limits but your credits.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href="/#top-shippers" className={ui.buttonPrimary}>
          See the top shippers
        </a>
        <a href={LINKS.repo} className={ui.buttonSecondary}>
          Run your own copy
        </a>
        {status.code === 'rate_limited' && (
          <button type="button" onClick={onBack} className={ui.buttonSecondary}>
            Back
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The URL window from olostep.com, with optional name and handle, posting to /api/wrapped.
 * `variant="rival"` is the same form for wrapping a competitor from a result page: its own labels,
 * and no name or handle (those are the founder's own).
 */
export function StartForm({ variant = 'own' }: { variant?: 'own' | 'rival' }) {
  const rival = variant === 'rival';
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const submitting = status.state === 'submitting';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) {
      setStatus({
        state: 'error',
        message: rival ? 'Enter your rival’s website.' : 'Enter your startup’s website.',
      });
      input.current?.focus();
      return;
    }
    setStatus({ state: 'submitting' });
    try {
      const response = await fetch('/api/wrapped', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          name: name || undefined,
          handle: handle || undefined,
          origin: readOrigin(),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        slug?: string;
        cached?: boolean;
        error?: { code?: string; message?: string };
      };
      if (response.ok && body.slug) {
        router.push(`/w/${body.slug}${body.cached ? '?cached=1' : ''}`);
        return;
      }
      const code = body.error?.code;
      if (response.status === 429 && (code === 'rate_limited' || code === 'daily_cap')) {
        setStatus({ state: 'limited', code, message: body.error?.message ?? 'Please try again later.' });
        return;
      }
      setStatus({
        state: 'error',
        message: body.error?.message ?? 'Something went wrong. Please try again.',
      });
    } catch {
      setStatus({
        state: 'error',
        message: 'We couldn’t reach the server. Check your connection and try again.',
      });
    }
  }

  const invalid = status.state === 'error';
  if (status.state === 'limited')
    return <LimitPanel status={status} onBack={() => setStatus({ state: 'idle' })} />;

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-[600px]">
      <div
        className={`overflow-hidden rounded-[14px] border-[1.5px] bg-surface text-left shadow-[0_10px_24px_rgb(10_37_64/.08)] transition-colors duration-200 ease-olo ${
          invalid ? 'border-danger' : 'border-heading focus-within:border-primary'
        }`}
      >
        <div className="flex items-center gap-2 p-2 pl-4">
          <span aria-hidden className="font-mono text-base text-muted select-none">
            https://
          </span>
          <input
            ref={input}
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={rival ? 'rival.com' : 'yourstartup.com'}
            aria-label={rival ? 'Your rival’s website' : 'Your startup’s website'}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            value={url}
            disabled={submitting}
            onChange={(e) => {
              setUrl(e.target.value);
              if (invalid) setStatus({ state: 'idle' });
            }}
            onBlur={() => setUrl((value) => value.trim().replace(/^https?:\/\//i, ''))}
            className="h-12 min-w-0 flex-1 bg-transparent font-mono text-base text-heading outline-none placeholder:text-muted disabled:text-muted"
          />
          <button
            type="submit"
            disabled={submitting}
            className={`${ui.buttonPrimary} h-11 shrink-0 px-3 sm:px-5`}
          >
            {submitting ? (
              <LoaderCircle aria-hidden size={16} strokeWidth={1.75} className="animate-spin" />
            ) : (
              <ArrowRight aria-hidden size={16} strokeWidth={1.75} className="sm:order-last" />
            )}
            <span className="sr-only sm:not-sr-only">
              {submitting ? 'Starting…' : rival ? 'Wrap them' : 'Make my Wrapped'}
            </span>
          </button>
        </div>
      </div>

      <div aria-live="polite" className="min-h-6">
        {invalid && (
          <p id={errorId} className="mt-2 flex items-start gap-1.5 text-left text-sm text-danger">
            <CircleAlert aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            {status.message}
          </p>
        )}
      </div>

      {!rival && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>Try</span>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setUrl(example);
                  setStatus({ state: 'idle' });
                  input.current?.focus();
                }}
                className="cursor-pointer rounded-full border border-rule bg-surface/60 px-3 py-1 font-mono text-xs text-text transition-colors duration-150 ease-olo hover:border-heading/40 hover:bg-surface"
              >
                {example}
              </button>
            ))}
          </div>

          <details className="group mt-5 max-w-[440px] text-left">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted hover:text-text [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden
                size={16}
                strokeWidth={1.75}
                className="transition-transform duration-200 ease-olo group-open:rotate-90"
              />
              Add a name and handle (optional)
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm text-heading">
                Startup name
                <input
                  name="name"
                  maxLength={60}
                  placeholder="Acme"
                  value={name}
                  disabled={submitting}
                  onChange={(e) => setName(e.target.value)}
                  className="h-12 rounded-md border border-border bg-surface px-3 text-base text-heading outline-none placeholder:text-muted focus:border-primary"
                />
              </label>
              <label className="grid gap-1.5 text-sm text-heading">
                X or LinkedIn handle
                <input
                  name="handle"
                  maxLength={41}
                  placeholder="@acme"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={handle}
                  disabled={submitting}
                  onChange={(e) => setHandle(e.target.value)}
                  className="h-12 rounded-md border border-border bg-surface px-3 text-base text-heading outline-none placeholder:text-muted focus:border-primary"
                />
              </label>
              <p className="text-xs text-muted sm:col-span-2">
                Shown on your cards. We never look up social profiles.
              </p>
            </div>
          </details>
        </>
      )}
    </form>
  );
}
