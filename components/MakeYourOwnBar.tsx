'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { detectSource } from '@/lib/usage/source';
import { readOrigin } from './SourceTracker';
import { ui } from './ui/styles';

/**
 * A bar along the bottom of a Wrapped page for visitors who arrived on it from a shared link
 * (their visit's first page was a receipt), so making their own is one tap away. The person who
 * made the Wrapped came from the home page and never sees it. Dismissable for the visit.
 */
export function MakeYourOwnBar() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('sw_bar_closed')) return;
      // SourceTracker may not have stored the origin yet on the very first page, so work it out here too.
      const origin = readOrigin() ?? detectSource(location.href, document.referrer);
      setShow(origin.entry === 'receipt');
    } catch {
      // Storage blocked: no bar.
    }
  }, []);

  if (!show) return null;

  function close() {
    setShow(false);
    try {
      sessionStorage.setItem('sw_bar_closed', '1');
    } catch {
      // Nothing to remember it in.
    }
  }

  return (
    <>
      {/* Keeps the page's last lines clear of the bar. */}
      <div aria-hidden className="h-24" />
      <aside
        aria-label="Make your own Wrapped"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-rule bg-surface/95 backdrop-blur"
      >
        <div className={`${ui.container} flex items-center gap-3 py-3`}>
          <p className="min-w-0 flex-1 text-sm text-text sm:text-base">
            <span className="font-medium text-heading">What did your startup ship in 2026?</span>{' '}
            <span className="hidden sm:inline">Free, about 2 minutes, no sign-up.</span>
          </p>
          <a href="/" className={`${ui.buttonPrimary} shrink-0`}>
            Wrap your startup
          </a>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="shrink-0 cursor-pointer rounded-md p-2 text-muted transition-colors duration-200 hover:text-heading"
          >
            <X aria-hidden size={16} strokeWidth={1.75} />
          </button>
        </div>
      </aside>
    </>
  );
}
