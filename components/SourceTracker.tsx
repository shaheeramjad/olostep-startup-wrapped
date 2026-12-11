'use client';

import { useEffect } from 'react';
import { detectSource, type Origin } from '@/lib/usage/source';

const KEY = 'sw_origin';

/**
 * Notes where this visit came from, once, on its first page (lib/usage/source.ts). Kept in
 * sessionStorage only: no cookie, nothing sent until the visitor starts a Wrapped.
 */
export function SourceTracker() {
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(KEY)) {
        sessionStorage.setItem(KEY, JSON.stringify(detectSource(location.href, document.referrer)));
      }
    } catch {
      // Storage blocked (private mode, strict settings): the wrap counts as direct.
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
