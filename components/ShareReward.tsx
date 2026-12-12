'use client';

import { CircleAlert, CircleCheck, Gift, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { LINKS } from '@/lib/config/app';
import { SHARED_EVENT } from '@/lib/usage/share';
import { ui } from './ui/styles';

type Status =
  | { state: 'idle' }
  | { state: 'submitting' }
  | { state: 'done' }
  | { state: 'error'; field: 'email' | 'postUrl' | null; message: string };

const input =
  'h-11 w-full rounded-lg border bg-surface px-3 text-base text-heading outline-none transition-colors duration-150 ease-olo placeholder:text-muted focus:border-primary disabled:text-muted';

/**
 * "Share it, get free credits": the claim form for the share reward (lib/claims/reward.ts).
 * The page passes the terms so the copy and the server always agree.
 */
export function ShareReward({
  slug,
  credits,
  placesLeft,
  lastDay,
  expireMonths,
}: {
  slug: string;
  credits: number;
  placesLeft: number;
  lastDay: string;
  expireMonths: number;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [postUrl, setPostUrl] = useState('');
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const emailId = useId();
  const postId = useId();
  const errorId = useId();
  const amount = credits.toLocaleString('en-US');
  const submitting = status.state === 'submitting';

  // A share click opens the form, so the claim step is in view right after posting.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHARED_EVENT, show);
    return () => window.removeEventListener(SHARED_EVENT, show);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus({ state: 'submitting' });
    try {
      const response = await fetch('/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, email: email.trim(), postUrl: postUrl.trim() }),
      });
      if (response.ok) {
        setStatus({ state: 'done' });
        return;
      }
      const body = (await response.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string };
      };
      const code = body.error?.code;
      setStatus({
        state: 'error',
        field:
          code === 'invalid_email' || code === 'already_claimed'
            ? 'email'
            : code === 'invalid_post' || code === 'post_used'
              ? 'postUrl'
              : null,
        message: body.error?.message ?? 'Something went wrong. Please try again.',
      });
    } catch {
      setStatus({
        state: 'error',
        field: null,
        message: 'We couldn’t reach the server. Check your connection and try again.',
      });
    }
  }

  if (placesLeft <= 0) return null;

  if (status.state === 'done') {
    return (
      <div
        role="status"
        className="mt-6 flex items-start gap-3 rounded-lg border border-rule bg-surface p-4 text-text"
      >
        <CircleCheck aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-primary" />
        <p>
          Thanks! We’ll check your post and add {amount} credits to your Olostep account. They expire{' '}
          {expireMonths} months after we add them.
        </p>
      </div>
    );
  }

  const fieldError = (field: 'email' | 'postUrl') => status.state === 'error' && status.field === field;

  return (
    <div className="mt-6 rounded-lg border border-rule bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Gift aria-hidden size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="font-medium text-heading">Share it, get {amount} free Olostep credits</p>
          <p className="mt-1 text-sm text-text">
            Post your receipt on X (tag @olostep) or LinkedIn (tag Olostep), then send us the link. For the
            first 100 claims, until {lastDay}. One per Olostep account; credits expire after {expireMonths}{' '}
            months.
          </p>
          {!open && (
            <button type="button" onClick={() => setOpen(true)} className={`${ui.buttonSecondary} mt-4`}>
              Claim your credits
            </button>
          )}
        </div>
      </div>

      {open && (
        <form onSubmit={submit} noValidate className="mt-4 grid gap-3">
          <div>
            <label htmlFor={postId} className="text-sm font-medium text-heading">
              Link to your post
            </label>
            <input
              id={postId}
              type="url"
              inputMode="url"
              autoCapitalize="none"
              spellCheck={false}
              required
              placeholder="https://x.com/you/status/…"
              value={postUrl}
              disabled={submitting}
              aria-invalid={fieldError('postUrl')}
              aria-describedby={fieldError('postUrl') ? errorId : undefined}
              onChange={(e) => setPostUrl(e.target.value)}
              className={`${input} mt-1 ${fieldError('postUrl') ? 'border-danger' : 'border-border'}`}
            />
          </div>
          <div>
            <label htmlFor={emailId} className="text-sm font-medium text-heading">
              Your Olostep account email
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              required
              placeholder="you@startup.com"
              value={email}
              disabled={submitting}
              aria-invalid={fieldError('email')}
              aria-describedby={fieldError('email') ? errorId : undefined}
              onChange={(e) => setEmail(e.target.value)}
              className={`${input} mt-1 ${fieldError('email') ? 'border-danger' : 'border-border'}`}
            />
            <p className="mt-1 text-sm text-muted">
              No account yet?{' '}
              <a href={LINKS.apiKeys} className={ui.link}>
                Create one free
              </a>
              . We use this email only to add your credits.
            </p>
          </div>
          {status.state === 'error' && (
            <p id={errorId} role="alert" className="flex items-start gap-2 text-sm text-danger">
              <CircleAlert aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
              {status.message}
            </p>
          )}
          <div>
            <button type="submit" disabled={submitting} className={ui.buttonPrimary}>
              {submitting && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
              {submitting ? 'Sending…' : 'Send my claim'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
