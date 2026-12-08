'use client';

import { Clapperboard, Download, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Reel } from '@/lib/reel/timeline';
import { color } from '@/lib/theme/tokens';
import { ui } from './ui/styles';

type State =
  | { status: 'idle' }
  | { status: 'working'; progress: number }
  | { status: 'done'; url: string; file: File }
  | { status: 'unsupported' }
  | { status: 'failed'; message: string };

/**
 * "Make your reel": a vertical video of this Wrapped with music, made in the visitor's browser.
 * The renderer (components/reel/) loads only when the button is pressed.
 */
export function ReelMaker({ reel, fileName }: { reel: Reel; fileName: string }) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const [canShareFile, setCanShareFile] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const seconds = Math.round(reel.duration);

  // A cheap check up front; the full codec check runs when the button is pressed.
  useEffect(() => {
    if (typeof VideoEncoder === 'undefined') setState({ status: 'unsupported' });
    return () => abort.current?.abort();
  }, []);

  // Free the video's memory when it is replaced or the page closes.
  useEffect(() => {
    if (state.status !== 'done') return;
    const { url } = state;
    return () => URL.revokeObjectURL(url);
  }, [state]);

  const make = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ status: 'working', progress: 0 });
    try {
      const { loadAssets, makeReel, ReelUnsupportedError } = await import('./reel/render');
      try {
        const assets = await loadAssets(color.surface, color.navy);
        const blob = await makeReel(
          reel,
          assets,
          (progress) => setState({ status: 'working', progress }),
          controller.signal,
        );
        const file = new File([blob], fileName, { type: 'video/mp4' });
        setCanShareFile(typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }));
        setState({ status: 'done', url: URL.createObjectURL(blob), file });
      } catch (error) {
        if (controller.signal.aborted) return setState({ status: 'idle' });
        if (error instanceof ReelUnsupportedError) return setState({ status: 'unsupported' });
        throw error;
      }
    } catch (error) {
      console.error('reel failed', error);
      setState({
        status: 'failed',
        message: 'Something went wrong while making the video. Please try again.',
      });
    }
  };

  const share = (file: File) =>
    navigator.share({ files: [file], title: 'My startup’s year, wrapped' }).catch(() => undefined);

  return (
    <div className="grid gap-6 bg-navy p-6 text-white sm:grid-cols-[1fr_auto] sm:items-center sm:p-10">
      <div>
        <p className="font-mono text-xs tracking-[.06em] text-primary-light uppercase">Reel · 1080 × 1920</p>
        <h2 id="reel-title" className="mt-2 font-serif text-[40px] leading-none font-normal sm:text-5xl">
          Make your <em className="text-primary-light">reel</em>
        </h2>
        <p className="mt-3 max-w-[52ch] text-white/85">
          A {seconds}-second vertical video of your Wrapped, with music, sized for Instagram Reels, TikTok,
          YouTube Shorts and LinkedIn. It’s made right here in your browser.
        </p>

        <div className="mt-5" aria-live="polite">
          {state.status === 'idle' && (
            <button type="button" className={ui.buttonLight} onClick={make}>
              <Clapperboard aria-hidden size={16} strokeWidth={1.75} />
              Make my reel
            </button>
          )}

          {state.status === 'working' && (
            <div className="max-w-sm">
              <div className="flex items-center justify-between text-sm text-white">
                <span>Making your reel…</span>
                <span className="text-white/75 tabular">{Math.round(state.progress * 100)}%</span>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-label="Making your reel"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(state.progress * 100)}
              >
                <div
                  className="h-2 rounded-full bg-primary-light transition-[width] duration-200 ease-olo"
                  style={{ width: `${Math.max(3, state.progress * 100)}%` }}
                />
              </div>
              <button
                type="button"
                className="mt-3 cursor-pointer text-sm text-white underline underline-offset-[3px]"
                onClick={() => abort.current?.abort()}
              >
                Cancel
              </button>
            </div>
          )}

          {state.status === 'done' && (
            <div className="flex flex-wrap gap-2">
              {canShareFile && (
                <button type="button" className={ui.buttonLight} onClick={() => share(state.file)}>
                  <Share2 aria-hidden size={16} strokeWidth={1.75} />
                  Share reel
                </button>
              )}
              <a
                className={canShareFile ? ui.buttonOnDark : ui.buttonLight}
                href={state.url}
                download={fileName}
              >
                <Download aria-hidden size={16} strokeWidth={1.75} />
                Download MP4
              </a>
            </div>
          )}

          {state.status === 'unsupported' && (
            <p className="text-sm text-white/85">
              This browser can’t make videos. Open this page in Chrome, Edge or Safari to make your reel.
            </p>
          )}

          {state.status === 'failed' && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-white/85">{state.message}</p>
              <button type="button" className={ui.buttonOnDark} onClick={make}>
                Try again
              </button>
            </div>
          )}
        </div>
      </div>

      {state.status === 'done' && (
        <video
          src={state.url}
          className="mx-auto aspect-[9/16] w-[220px] rounded-lg border border-white/20 bg-navy sm:w-[240px]"
          controls
          playsInline
          autoPlay
          muted
          loop
          aria-label="Your reel"
        />
      )}
    </div>
  );
}
