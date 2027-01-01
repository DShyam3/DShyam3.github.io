import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface PosterCarouselProps {
  /** Accessible label for the scrollable poster list. */
  ariaLabel: string;
  /** Reset scroll position to the start whenever this key changes (e.g. rating source tab). */
  resetKey?: string | number;
  /** Optional header controls rendered beside the prev/next arrows. */
  headerStart: ReactNode;
  headerControls?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Horizontal scroll-snap poster shelf with accessible prev/next controls.
 * Uses native touch scrolling on mobile and smooth step scrolling on desktop.
 */
export function PosterCarousel({
  ariaLabel,
  resetKey,
  headerStart,
  headerControls,
  children,
  className,
}: PosterCarouselProps) {
  const railRef = useRef<HTMLOListElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, behavior: 'auto' });
    syncScrollState();
  }, [resetKey, syncScrollState]);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    syncScrollState();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncScrollState);
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncScrollState]);

  const scrollByPage = (direction: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = Math.max(240, Math.round(el.clientWidth * 0.8));
    el.scrollBy({
      left: direction * step,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  const showArrows = canPrev || canNext;

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/50 pb-4">
        {headerStart}
        <div className="flex flex-wrap items-center gap-2">
          {headerControls}
          {showArrows ? (
            <div className="flex items-center gap-1" role="group" aria-label={`${ariaLabel} controls`}>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canPrev}
                onClick={() => scrollByPage(-1)}
                aria-label={`Previous ${ariaLabel.toLowerCase()}`}
                className="h-9 w-9 rounded-full"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canNext}
                onClick={() => scrollByPage(1)}
                aria-label={`Next ${ariaLabel.toLowerCase()}`}
                className="h-9 w-9 rounded-full"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <ol
        ref={railRef}
        onScroll={syncScrollState}
        aria-label={ariaLabel}
        className="app-scroll flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-2"
      >
        {children}
      </ol>
    </div>
  );
}
