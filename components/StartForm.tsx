'use client';

import { ArrowRight, ChevronRight, CircleAlert, Hourglass, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type FormEvent } from 'react';
import { LINKS } from '@/lib/config/app';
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
      className="w-full max-w-[600px] rounded-lg border border-border bg-paper p-6 text-left sm:p-8"
    >
      <Hourglass aria-hidden size={24} strokeWidth={1.75} className="text-muted" />
      <h2 className="mt-4 text-xl text-heading">{LIMIT_TITLES[status.code]}</h2>
      <p className="mt-2 max-w-[52ch] text-text">{status.message}</p>
      <p className="mt-2 max-w-[52ch] text-text">
        The whole app is open source: with your own Olostep key there are no limits but your credits.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={LINKS.repo} className={ui.buttonPrimary}>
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

/** The URL window from olostep.com, with optional name and handle, posting to /api/wrapped. */
export function StartForm() {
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
      setStatus({ state: 'error', message: 'Enter your startup’s website.' });
      input.current?.focus();
      return;
    }
    setStatus({ state: 'submitting' });
    try {
      const response = await fetch('/api/wrapped', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), name: name || undefined, handle: handle || undefined }),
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
        className={`overflow-hidden rounded-lg border bg-surface text-left transition-colors duration-200 ease-olo ${
          invalid ? 'border-danger' : 'border-border focus-within:border-primary'
        }`}
      >
        <div aria-hidden className="flex h-8 items-center gap-1.5 border-b border-border-soft bg-paper px-3">
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
        </div>
        <div className="flex items-center gap-2 p-2 pl-4">
          <span aria-hidden className="text-base text-muted select-none">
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
            placeholder="yourstartup.com"
            aria-label="Your startup’s website"
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            value={url}
            disabled={submitting}
            onChange={(e) => {
              setUrl(e.target.value);
              if (invalid) setStatus({ state: 'idle' });
            }}
            onBlur={() => setUrl((value) => value.trim().replace(/^https?:\/\//i, ''))}
            className="h-12 min-w-0 flex-1 bg-transparent text-base text-heading outline-none placeholder:text-muted disabled:text-muted"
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
            <span className="sr-only sm:not-sr-only">{submitting ? 'Starting…' : 'Make my Wrapped'}</span>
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

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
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
            className="cursor-pointer rounded-full border border-border-soft px-3 py-1 text-sm text-text transition-colors duration-150 ease-olo hover:border-border hover:bg-paper"
          >
            {example}
          </button>
        ))}
      </div>

      <details className="group mx-auto mt-6 max-w-[440px] text-left">
        <summary className="flex cursor-pointer list-none items-center justify-center gap-1 text-sm text-muted hover:text-text [&::-webkit-details-marker]:hidden">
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
              className="h-12 rounded-md border border-border px-3 text-base text-heading outline-none placeholder:text-muted focus:border-primary"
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
              className="h-12 rounded-md border border-border px-3 text-base text-heading outline-none placeholder:text-muted focus:border-primary"
            />
          </label>
          <p className="text-xs text-muted sm:col-span-2">
            Shown on your cards. We never look up social profiles.
          </p>
        </div>
      </details>
    </form>
  );
}
