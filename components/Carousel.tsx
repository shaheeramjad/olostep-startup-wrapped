'use client';

import { ChevronLeft, ChevronRight, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CardCue, StorySound } from './story/sound';
import { ui } from './ui/styles';

/**
 * The story: swipeable receipt cards under a segmented progress bar. Native horizontal scrolling with scroll-snap does the swiping (touch, trackpad,
 * shift+wheel); the buttons, dots and arrow keys move one card at a time.
 *
 * Each slide carries data-seen: "false" until it first becomes the active card, which holds its
 * reveal animations (app/globals.css) so each card plays them once, when the person gets to it.
 */
export function Carousel({
  slides,
  labels,
  skipTo,
  cues,
}: {
  slides: ReactNode[];
  labels: string[];
  /** When each card's big moment lands, for the optional sound. No cues, no sound button. */
  cues?: CardCue[];
  /** The middle button: jump past the story, to the summary. */
  skipTo?: { href: string; label: string };
}) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const baseId = useId();
  const [soundOn, setSoundOn] = useState(false);
  const [canPlay, setCanPlay] = useState(false);
  const sound = useRef<StorySound | null>(null);
  const seenRef = useRef<Set<number>>(new Set([0]));

  useEffect(() => {
    setSeen((previous) => (previous.has(active) ? previous : new Set(previous).add(active)));
    // Sound follows the card: a cut on every change, the reveal's cues only the first time.
    const first = !seenRef.current.has(active);
    seenRef.current.add(active);
    if (soundOn) sound.current?.card(cues?.[active], first);
    // Only a change of card plays a cue; turning sound on is handled in toggleSound.
  }, [active]);

  useEffect(() => setCanPlay(typeof AudioContext !== 'undefined'), []);

  // Quiet when the tab is hidden, back when it returns; closed when the page goes.
  useEffect(() => {
    if (!soundOn) return;
    const onVisibility = () => {
      if (document.hidden) void sound.current?.stop();
      else void sound.current?.start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [soundOn]);
  useEffect(() => () => sound.current?.close(), []);

  const toggleSound = async () => {
    if (soundOn) {
      setSoundOn(false);
      await sound.current?.stop();
      return;
    }
    setSoundOn(true);
    try {
      if (!sound.current) {
        const { StorySound } = await import('./story/sound');
        sound.current = new StorySound();
      }
      await sound.current.start();
      sound.current.card(cues?.[active], false);
    } catch {
      setSoundOn(false);
    }
  };

  const goTo = useCallback(
    (index: number) => {
      const target = Math.max(0, Math.min(slides.length - 1, index));
      const el = track.current?.children[target] as HTMLElement | undefined;
      if (!el || !track.current) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.current.scrollTo({
        left: el.offsetLeft - (track.current.clientWidth - el.clientWidth) / 2,
        behavior: reduce ? 'auto' : 'smooth',
      });
    },
    [slides.length],
  );

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    // The card closest to the centre of the track is the active one.
    const update = () => {
      const centre = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let distance = Infinity;
      Array.from(el.children).forEach((child, index) => {
        const slide = child as HTMLElement;
        const d = Math.abs(slide.offsetLeft + slide.clientWidth / 2 - centre);
        if (d < distance) {
          distance = d;
          best = index;
        }
      });
      setActive(best);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(active + 1);
    else if (event.key === 'ArrowLeft') goTo(active - 1);
    else return;
    event.preventDefault();
  };

  const navButton =
    'grid size-11 cursor-pointer place-items-center rounded-full border border-heading/25 bg-transparent text-heading transition-colors duration-150 ease-olo hover:bg-surface disabled:cursor-not-allowed disabled:border-border disabled:text-subtle';

  return (
    <section aria-roledescription="carousel" aria-label="Your Wrapped cards" className="relative">
      {cues && canPlay && (
        <div className="mx-auto mb-2 flex max-w-[560px] justify-end px-4 sm:px-0">
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundOn}
            className="relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full after:absolute after:-inset-1 after:content-['']  border border-heading/20 px-3 font-mono text-xs tracking-[.06em] text-heading uppercase transition-colors duration-150 ease-olo hover:bg-surface"
          >
            {soundOn ? (
              <Volume2 aria-hidden size={16} strokeWidth={1.75} />
            ) : (
              <VolumeX aria-hidden size={16} strokeWidth={1.75} />
            )}
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
        </div>
      )}
      {/* Story progress: one segment per card, filled up to the current one. Also the tab list. */}
      <div role="tablist" aria-label="Cards" className="mx-auto mb-6 flex max-w-[560px] gap-1.5 px-4 sm:px-0">
        {labels.map((label, index) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls={`${baseId}-slide-${index}`}
            aria-label={label}
            onClick={() => goTo(index)}
            className="group flex h-6 flex-1 cursor-pointer items-center"
          >
            <span
              className={`block h-1 w-full rounded-full transition-colors duration-200 ease-olo ${
                index <= active ? 'bg-heading' : 'bg-heading/15 group-hover:bg-heading/30'
              }`}
            />
          </button>
        ))}
      </div>

      <div
        ref={track}
        tabIndex={0}
        onKeyDown={onKeyDown}
        // `relative` makes the track the slides' offsetParent, so offsetLeft is measured inside the
        // scrolling track (centring and the active card both depend on it).
        className="snap-carousel relative flex gap-4 overflow-x-auto px-4 pt-2 pb-6 outline-none sm:px-[max(1.5rem,calc(50%-280px))]"
      >
        {slides.map((slide, index) => (
          <div
            key={labels[index]}
            id={`${baseId}-slide-${index}`}
            role="tabpanel"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${slides.length}: ${labels[index]}`}
            data-seen={seen.has(index) ? 'true' : 'false'}
            className={`w-[88%] shrink-0 snap-center transition-opacity duration-200 ease-olo sm:w-[560px] ${
              index === active ? 'opacity-100' : 'opacity-50'
            }`}
            onClick={() => index !== active && goTo(index)}
          >
            {slide}
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
          aria-label="Previous card"
          className={navButton}
        >
          <ChevronLeft aria-hidden size={20} strokeWidth={1.75} />
        </button>
        {skipTo && (
          <a href={skipTo.href} className={`${ui.buttonInk} h-11`}>
            {skipTo.label}
          </a>
        )}
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          disabled={active === slides.length - 1}
          aria-label="Next card"
          className={navButton}
        >
          <ChevronRight aria-hidden size={20} strokeWidth={1.75} />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        Card {active + 1} of {slides.length}: {labels[active]}
      </p>
    </section>
  );
}
