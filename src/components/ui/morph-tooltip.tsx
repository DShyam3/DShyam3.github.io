import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  clamp,
  createSpring,
  isSpringSettled,
  prefersReducedMotion,
  snapSpring,
  SPRINGS,
  stepSpring,
  tuneSpring,
} from '@/lib/motion/springs';
import { cn } from '@/lib/utils';

const TOOLTIP_TAIL_SPRING = [300, 22] as const;
const TOOLTIP_SHOW_SPRING = [420, 24] as const;
const LEAVE_DELAY_MS = 140;

interface MorphTooltipContextValue {
  enter: (el: HTMLElement, label: string) => void;
  leave: () => void;
  tooltipId: string;
}

const MorphTooltipContext = createContext<MorphTooltipContextValue | null>(null);

export interface MorphTooltipGroupProps {
  /** Which side of the bar the shared tooltip appears on. */
  side?: 'top' | 'bottom';
  className?: string;
  children: ReactNode;
}

/**
 * One shared morphing tooltip serving every item inside the group (Design Bookmark Morph Tooltip).
 * First hover/focus pops it in place; moving between items stretches the pill using asymmetric
 * lead/trail springs (`620/36` vs `190/19`), glides the tail (`300/22`), and waits 140ms before
 * hiding so crossing gaps never flickers. Hidden on coarse/touch pointers.
 */
export function MorphTooltipGroup({
  side = 'bottom',
  className,
  children,
}: MorphTooltipGroupProps) {
  const tooltipId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);

  const [activeLabel, setActiveLabel] = useState('');
  const [prevLabel, setPrevLabel] = useState('');
  const [slideDir, setSlideDir] = useState<number>(0);

  const stateRef = useRef<{
    curEl: HTMLElement | null;
    curCenter: number | null;
    hideTimer: number | null;
    tl: ReturnType<typeof createSpring>;
    tr: ReturnType<typeof createSpring>;
    tx: ReturnType<typeof createSpring>;
    alpha: ReturnType<typeof createSpring>;
    labelMix: ReturnType<typeof createSpring>;
    rafId: number | null;
    lastTs: number;
    reduced: boolean;
  } | null>(null);

  const ensureState = useCallback(() => {
    if (!stateRef.current) {
      const reduced = prefersReducedMotion();
      stateRef.current = {
        curEl: null,
        curCenter: null,
        hideTimer: null,
        tl: createSpring(0, SPRINGS.lead, reduced),
        tr: createSpring(0, SPRINGS.lead, reduced),
        tx: createSpring(0, TOOLTIP_TAIL_SPRING, reduced),
        alpha: createSpring(0, TOOLTIP_SHOW_SPRING, reduced),
        labelMix: createSpring(1, SPRINGS.fade, reduced),
        rafId: null,
        lastTs: 0,
        reduced,
      };
    }
    return stateRef.current;
  }, []);

  const wake = useCallback(() => {
    const st = ensureState();
    if (st.rafId !== null) return;
    st.lastTs = performance.now();

    const tick = (now: number) => {
      const dt = st.lastTs ? Math.min((now - st.lastTs) / 1000, 1 / 30) : 1 / 60;
      st.lastTs = now;

      stepSpring(st.tl, dt);
      stepSpring(st.tr, dt);
      stepSpring(st.tx, dt);
      stepSpring(st.alpha, dt);
      stepSpring(st.labelMix, dt);

      const tip = tipRef.current;
      const tail = tailRef.current;
      if (tip) {
        const a = clamp(st.alpha.x, 0, 1);
        const w = Math.max(0, st.tr.x - st.tl.x);
        const lift = (1 - a) * (side === 'top' ? 6 : -6);
        tip.style.transform = `translate3d(${st.tl.x.toFixed(2)}px, ${lift.toFixed(2)}px, 0) scale(${(0.94 + 0.06 * a).toFixed(4)})`;
        tip.style.width = `${w.toFixed(2)}px`;
        tip.style.opacity = a.toFixed(3);
        tip.style.visibility = a < 0.01 ? 'hidden' : 'visible';
      }
      if (tail) {
        const a = clamp(st.alpha.x, 0, 1);
        const lift = (1 - a) * (side === 'top' ? 6 : -6);
        tail.style.transform = `translate3d(${(st.tx.x - 4).toFixed(2)}px, ${lift.toFixed(2)}px, 0) rotate(45deg)`;
        tail.style.opacity = a.toFixed(3);
        tail.style.visibility = a < 0.01 ? 'hidden' : 'visible';
      }

      const settled =
        isSpringSettled(st.tl, 0.05, 0.2) &&
        isSpringSettled(st.tr, 0.05, 0.2) &&
        isSpringSettled(st.tx, 0.05, 0.2) &&
        isSpringSettled(st.alpha, 0.005, 0.02) &&
        isSpringSettled(st.labelMix, 0.005, 0.02);

      if (settled) {
        st.rafId = null;
        st.lastTs = 0;
      } else {
        st.rafId = requestAnimationFrame(tick);
      }
    };

    st.rafId = requestAnimationFrame(tick);
  }, [ensureState, side]);

  const enter = useCallback(
    (el: HTMLElement, label: string) => {
      const group = groupRef.current;
      const measure = measureRef.current;
      if (!group || !measure) return;

      const st = ensureState();
      if (st.hideTimer !== null) {
        window.clearTimeout(st.hideTimer);
        st.hideTimer = null;
      }

      const gRect = group.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      const center = eRect.left - gRect.left + eRect.width / 2;

      measure.textContent = label;
      const tipWidth = Math.ceil(measure.getBoundingClientRect().width) + 20;
      const targetL = center - tipWidth / 2;
      const targetR = center + tipWidth / 2;

      const isFresh = st.alpha.x < 0.3 || st.curCenter === null;
      if (isFresh || st.reduced) {
        snapSpring(st.tl, targetL);
        snapSpring(st.tr, targetR);
        snapSpring(st.tx, center);
        setPrevLabel('');
        setSlideDir(0);
        setActiveLabel(label);
        snapSpring(st.labelMix, 1);
      } else if (st.curEl !== el) {
        const right = center >= (st.curCenter ?? center);
        tuneSpring(st.tr, right ? SPRINGS.lead : SPRINGS.trail, st.reduced);
        tuneSpring(st.tl, right ? SPRINGS.trail : SPRINGS.lead, st.reduced);
        st.tl.t = targetL;
        st.tr.t = targetR;
        st.tx.t = center;
        setPrevLabel(activeLabel);
        setSlideDir(right ? 1 : -1);
        setActiveLabel(label);
        st.labelMix.x = 0;
        st.labelMix.v = 0;
        st.labelMix.t = 1;
      }

      st.curEl = el;
      st.curCenter = center;
      st.alpha.t = 1;
      if (st.reduced) snapSpring(st.alpha, 1);
      wake();
    },
    [activeLabel, ensureState, wake],
  );

  const leave = useCallback(() => {
    const st = ensureState();
    if (st.hideTimer !== null) window.clearTimeout(st.hideTimer);
    st.hideTimer = window.setTimeout(() => {
      st.hideTimer = null;
      st.alpha.t = 0;
      st.curEl = null;
      st.curCenter = null;
      if (st.reduced) snapSpring(st.alpha, 0);
      wake();
    }, LEAVE_DELAY_MS);
  }, [ensureState, wake]);

  useEffect(() => {
    const st = stateRef.current;
    return () => {
      if (!st) return;
      if (st.rafId !== null) cancelAnimationFrame(st.rafId);
      if (st.hideTimer !== null) window.clearTimeout(st.hideTimer);
    };
  }, []);

  return (
    <MorphTooltipContext.Provider value={{ enter, leave, tooltipId }}>
      <div
        ref={groupRef}
        onPointerLeave={leave}
        className={cn('relative inline-flex items-center', className)}
      >
        {children}

        {/* Hidden measurer matching tooltip typography */}
        <span
          ref={measureRef}
          aria-hidden="true"
          className="pointer-events-none invisible fixed left-0 top-0 whitespace-nowrap font-mono text-xs font-medium"
        />

        {/* Shared floating tooltip + tail (fine pointer / keyboard only) */}
        <span
          ref={tailRef}
          aria-hidden="true"
          className={cn(
            'pointer-events-none invisible absolute left-0 z-50 hidden h-2 w-2 border border-[hsl(var(--popover))] bg-popover dark:border-foreground/15 [@media(hover:hover)_and_(pointer:fine)]:block',
            side === 'top' ? '-top-2 border-l-0 border-t-0' : '-bottom-2 border-b-0 border-r-0',
          )}
        />
        <div
          ref={tipRef}
          id={tooltipId}
          role="tooltip"
          className={cn(
            'glass pointer-events-none invisible absolute left-0 z-50 hidden h-7 items-center justify-center overflow-hidden rounded-lg border px-2 font-mono text-xs font-medium text-popover-foreground [@media(hover:hover)_and_(pointer:fine)]:flex',
            side === 'top' ? 'bottom-[calc(100%+8px)]' : 'top-[calc(100%+8px)]',
          )}
        >
          <span
            key={activeLabel}
            className="whitespace-nowrap"
            style={
              prevLabel && slideDir !== 0
                ? {
                    animation: `morph-tip-in 180ms var(--ease-out-strong) both`,
                    ['--tip-dir' as string]: `${slideDir * 8}px`,
                  }
                : undefined
            }
          >
            {activeLabel}
          </span>
        </div>
      </div>
    </MorphTooltipContext.Provider>
  );
}

export interface MorphTooltipItemProps {
  label: string;
  children: ReactNode;
  className?: string;
}

/** Wraps a single control inside a `MorphTooltipGroup` so hovering or focusing it drives the shared tooltip. */
export function MorphTooltipItem({ label, children, className }: MorphTooltipItemProps) {
  const ctx = useContext(MorphTooltipContext);
  const itemRef = useRef<HTMLSpanElement>(null);

  const handleEnter = () => {
    if (ctx && itemRef.current) ctx.enter(itemRef.current, label);
  };

  return (
    <span
      ref={itemRef}
      onPointerEnter={handleEnter}
      onFocus={handleEnter}
      onBlur={() => ctx?.leave()}
      aria-describedby={ctx?.tooltipId}
      className={cn('inline-flex', className)}
    >
      {children}
    </span>
  );
}
