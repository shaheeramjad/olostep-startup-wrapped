'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

/**
 * Swipeable cards. Native horizontal scrolling with scroll-snap does the swiping (touch, trackpad,
 * shift+wheel); the buttons, dots and arrow keys move one card at a time.
 *
 * Each slide carries data-seen: "false" until it first becomes the active card, which holds its
 * reveal animations (app/globals.css) so each card plays them once, when the person gets to it.
 */
export function Carousel({ slides, labels }: { slides: ReactNode[]; labels: string[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const baseId = useId();

  useEffect(() => {
    setSeen((previous) => (previous.has(active) ? previous : new Set(previous).add(active)));
  }, [active]);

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

  return (
    <section aria-roledescription="carousel" aria-label="Your Wrapped cards" className="relative">
      <div
        ref={track}
        tabIndex={0}
        onKeyDown={onKeyDown}
        // `relative` makes the track the slides' offsetParent, so offsetLeft is measured inside the
        // scrolling track (centring and the active card both depend on it).
        className="snap-carousel relative flex gap-4 overflow-x-auto px-4 pb-1 outline-none sm:px-[max(1.5rem,calc(50%-280px))]"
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
              index === active ? 'opacity-100' : 'opacity-60'
            }`}
            onClick={() => index !== active && goTo(index)}
          >
            {slide}
          </div>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
          aria-label="Previous card"
          className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text transition-colors duration-150 ease-olo hover:bg-paper disabled:cursor-not-allowed disabled:text-subtle"
        >
          <ChevronLeft aria-hidden size={20} strokeWidth={1.75} />
        </button>
        <div role="tablist" aria-label="Cards" className="flex items-center">
          {labels.map((label, index) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={index === active}
              aria-controls={`${baseId}-slide-${index}`}
              aria-label={label}
              onClick={() => goTo(index)}
              className="grid size-6 cursor-pointer place-items-center"
            >
              <span
                className={`block h-1.5 rounded-full transition-all duration-200 ease-olo ${
                  index === active ? 'w-5 bg-primary' : 'w-1.5 bg-border'
                }`}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          disabled={active === slides.length - 1}
          aria-label="Next card"
          className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-surface text-text transition-colors duration-150 ease-olo hover:bg-paper disabled:cursor-not-allowed disabled:text-subtle"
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
