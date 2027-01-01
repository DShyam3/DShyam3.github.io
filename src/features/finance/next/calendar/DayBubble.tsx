import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { ChevronRight } from '@/components/ui/icons';
import type { MoneyDay } from '@/lib/finance/money-calendar';
import { cn } from '@/lib/utils';
import { EASE_OUT_STRONG } from '@/theme/motion';
import type { MockTransaction } from '../../finance-types';
import { useThings } from '../links/context';
import { PRESS, ThingName } from '../links/pieces';
import { dayKey } from '../links/things';
import { FIGURE } from '../ui';
import { bubblePath, bubblePlace, dayRows } from './calendar-model';
import { MoneyRow, ROW_NOTE } from './parts';

const LISTED = 5;
/** Kept between the bubble and the edge of the screen. */
const EDGE = 8;

/** The page behind an open day. It takes the press: on another day it moves there, anywhere else it closes. */
export function Dim({ onPress }: { onPress: (e: MouseEvent) => void }) {
  return createPortal(
    <motion.div
      aria-hidden="true"
      className="pointer-events-auto fixed inset-0 z-40 bg-black/30 dark:bg-black/50"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT_STRONG } }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_OUT_STRONG } }}
      onClick={onPress}
    />,
    document.body,
  );
}

/** What is in a day, in a bubble that grows out of its number and stays joined to it. */
export function DayBubble({ day, today, grid, byKey, paymentOf, onClose }: {
  day: MoneyDay;
  today: string;
  grid: RefObject<HTMLElement>;
  /** Opened with a key, so the first thing in it takes the focus. */
  byKey: boolean;
  paymentOf: (id: string) => MockTransaction | undefined;
  onClose: () => void;
}) {
  const { date } = day;
  const { links, openThing } = useThings();
  const here = useIsPresent();
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<ReturnType<typeof bubblePlace> | null>(null);

  useLayoutEffect(() => {
    const page = grid.current?.closest('main') ?? document.documentElement;
    const button = () => grid.current?.querySelector(`[data-day="${date}"]`);
    const place = () => {
      const face = button()?.querySelector('[data-face]')?.getBoundingClientRect();
      if (!face || !inside.current) return;
      const sides = grid.current!.getBoundingClientRect();
      // 20rem, by the width the day itself is drawn at: the larger display makes both larger.
      const w = Math.min(face.height * 8, sides.width);
      box.current!.style.width = `${w}px`;
      setAt(bubblePlace(
        { x: face.left + face.width / 2, y: face.top + face.height / 2, r: face.height / 2 },
        sides, { top: EDGE, bottom: window.innerHeight - EDGE }, { w, h: inside.current.offsetHeight },
      ));
    };
    place();
    // A frame later, because opening a page first sends it to the top.
    // A phone on its side has no room over or under a day in the middle, so the day goes to the top and the bubble gets the rest.
    const frame = requestAnimationFrame(() => button()?.scrollIntoView({ block: window.innerHeight < 2 * (inside.current?.offsetHeight ?? 0) ? 'start' : 'nearest' }));
    const sizes = new ResizeObserver(place);
    for (const part of [inside.current!, ...page.children]) sizes.observe(part);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [grid, date]);

  // Pressed again while it was leaving: it never went, so nothing else hands it the focus.
  const left = useRef(false);
  useEffect(() => {
    if (here && left.current) box.current?.focus({ preventScroll: true });
    left.current = !here;
  }, [here]);

  const view = links().view(dayKey(date));
  if (!view) return null;
  const rows = dayRows(day, paymentOf);
  /** Rows come in one after another once there is a bubble to hold them, and leave together before it goes. */
  const come = (i: number) => ({
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: 0.12, ease: EASE_OUT_STRONG, delay: still ? 0 : 0.06 + i * 0.02 } },
    exit: { opacity: 0, transition: { duration: 0.06, ease: EASE_OUT_STRONG } },
  });

  return createPortal(
    <Dialog.Root open={here} onOpenChange={open => { if (!open) onClose(); }}>
      <Dialog.Content
        ref={box}
        forceMount
        aria-describedby={undefined}
        className={cn('glass-ink fixed z-50 text-popover-foreground outline-none', !here && '!pointer-events-none')}
        style={{ left: at?.left ?? 0, top: at?.top ?? 0 }}
        onOpenAutoFocus={e => { if (!byKey) { e.preventDefault(); box.current?.focus({ preventScroll: true }); } }}
        // The calendar puts the focus back on the day at once, not when the bubble has gone.
        onCloseAutoFocus={e => e.preventDefault()}
        onPointerDownOutside={e => e.preventDefault()}
      >
        <motion.div
          style={{ transformOrigin: at ? `${at.x}px ${at.y}px` : undefined, height: at?.h }}
          // Whole transforms, which the browser can run while the page is busy.
          initial={still ? { opacity: 0 } : { opacity: 0, transform: 'scale(0.2)' }}
          animate={{
            opacity: 1, ...(!still && { transform: 'scale(1)' }),
            transition: { opacity: { duration: 0.12, ease: EASE_OUT_STRONG }, transform: { type: 'spring', duration: 0.3, bounce: 0.2 } },
          }}
          exit={{
            opacity: 0, ...(!still && { transform: 'scale(0.2)' }),
            transition: { opacity: { duration: 0.12, delay: 0.08, ease: EASE_OUT_STRONG }, transform: { duration: 0.17, delay: 0.03, ease: EASE_OUT_STRONG } },
          }}
        >
          {at && (
            <>
              <span aria-hidden="true" className="absolute inset-0 rounded-2xl shadow-raised" />
              {/* Tall enough for the neck and the ring round the day, which the path draws below the box. */}
              <span
                aria-hidden="true"
                className="glass pointer-events-none absolute inset-x-0 top-0"
                style={{ height: at.h + 4 * at.r, clipPath: `path("${bubblePath(at.w, at.h, at.x, at.r)}")`, transformOrigin: `0 ${at.h / 2}px`, transform: at.up ? undefined : 'scaleY(-1)', boxShadow: 'none' }}
              />
              <svg aria-hidden="true" width={at.w} height={at.h} className="pointer-events-none absolute inset-0 overflow-visible">
                <path d={bubblePath(at.w, at.h, at.x, at.r)} transform={at.up ? undefined : `matrix(1 0 0 -1 0 ${at.h})`} className="fill-none stroke-foreground/10" />
              </svg>
            </>
          )}
          <div className="app-scroll relative h-full overflow-y-auto overscroll-contain rounded-2xl">
            <div ref={inside} className="flex flex-col p-2">
              <motion.div {...come(0)} className={cn('flex min-h-11 items-center justify-between gap-4 px-2', rows.length > 0 && 'border-b border-border pb-2')}>
                <Dialog.Title className="shrink-0 text-sm font-bold"><ThingName thing={dayKey(date)}>{date === today ? 'Today' : view.name}</ThingName></Dialog.Title>
                {rows.length > 0 && view.note && (
                  <p className="flex min-w-0 flex-col text-right">
                    <span className={cn(FIGURE, 'font-bold')}>{view.figure}</span>
                    <span className="text-xs text-muted-foreground">{view.note}</span>
                  </p>
                )}
              </motion.div>
              {rows.length === 0 ? (
                <motion.p {...come(1)} className="px-2 pb-2 text-sm text-muted-foreground">{[day.bankHoliday, day.off?.label].filter(Boolean).join(', ') || view.figure}</motion.p>
              ) : (
                <ul className="pt-2">
                  {rows.slice(0, LISTED).map((row, i) => (
                    <motion.li key={row.key} {...come(i + 1)}><MoneyRow row={row} line={row.look === 'due' && day.out > 0 ? 'due' : ROW_NOTE[row.look]} /></motion.li>
                  ))}
                  <motion.li {...come(Math.min(rows.length, LISTED) + 1)}>
                    <button type="button" onClick={() => openThing(dayKey(date))} className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-2 text-sm text-muted-foreground', PRESS, 'focus-visible:ring-inset')}>
                      Everything on this day<ChevronRight className="size-4" aria-hidden="true" />
                    </button>
                  </motion.li>
                </ul>
              )}
              {/* For a screen reader on a phone, which has no Escape and cannot reach the page behind. */}
              <Dialog.Close className={cn('sr-only focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:rounded-xl focus-visible:px-2 focus-visible:text-left focus-visible:text-sm', PRESS, 'focus-visible:ring-inset')}>Close</Dialog.Close>
            </div>
          </div>
        </motion.div>
        {at && (
          <motion.span
            aria-hidden="true"
            className={cn('pointer-events-none absolute -ml-4 -mt-4 grid size-8 place-items-center rounded-full text-sm font-bold tabular-nums', date === today ? 'bg-seal text-seal-foreground' : 'bg-foreground text-background')}
            style={{ left: at.x, top: at.y }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.08, ease: EASE_OUT_STRONG } }}
            exit={{ opacity: 0, transition: { duration: 0.08, delay: 0.12, ease: EASE_OUT_STRONG } }}
          >
            {Number(date.slice(8))}
          </motion.span>
        )}
      </Dialog.Content>
    </Dialog.Root>,
    document.body,
  );
}
