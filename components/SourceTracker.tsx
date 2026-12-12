'use client';

import { useEffect } from 'react';
import { detectSource, type Origin } from '@/lib/usage/source';

const KEY = 'sw_origin';

/**
 * Notes where this visit came from, once, on its first page (lib/usage/source.ts). Kept in
 * sessionStorage only: no cookie. When the visit lands on a Wrapped page, its channel is counted
 * once as a view (POST /api/views, just `{ source }`), so a DM or post that was opened shows up
 * even if nobody makes a new Wrapped.
 */
export function SourceTracker() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY)) return;
      const origin = detectSource(location.href, document.referrer);
      sessionStorage.setItem(KEY, JSON.stringify(origin));
      if (origin.entry === 'receipt') {
        void fetch('/api/views', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ source: origin.source }),
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // Storage blocked (private mode, strict settings): the wrap counts as direct, no view sent.
    }
  }, []);
  return null;
}

/** The visit's origin for the start request, or undefined when unknown. */
export function readOrigin(): Origin | undefined {
  try {
    const stored = sessionStorage.getItem(KEY);
    return stored ? (JSON.parse(stored) as Origin) : undefined;
  } catch {
    return undefined;
  }
}
