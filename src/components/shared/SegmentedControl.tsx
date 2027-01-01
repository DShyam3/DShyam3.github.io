import { useRef } from 'react';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';
import { SEG_BAR } from '@/components/shared/segments';

const TAB_PILL_LEAD = [620, 40] as const;
const TAB_PILL_TRAIL = [170, 19] as const;

interface SegmentedControlProps<T extends string> {
  /** Names the group for assistive technology. */
  label: string;
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: NoInfer<T>) => void;
  className?: string;
}

/**
 * The Watchlist's one pill switch: News views, the week/month window and the
 * films/series filter all use it, so they read as the same kind of control.
 * Uses the shared stretchy two-edge spring pill (`lead: 620/40`, `trail: 170/19`).
 * 44px tall for touch.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  useStretchyIndicator(containerRef, pillRef, {
    axis: 'x',
    lead: TAB_PILL_LEAD,
    trail: TAB_PILL_TRAIL,
    activeSelector: '[aria-checked="true"]',
    activeKey: value,
  });

  return (
    // One choice of several: radio semantics, not toggle buttons.
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={label}
      className={cn(
        SEG_BAR,
        'relative isolate inline-flex max-w-full shrink-0 flex-wrap items-center rounded-3xl',
        className,
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-ribbon opacity-0 will-change-transform"
      />
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.key)}
            className={cn(
              't-press relative z-10 h-11 whitespace-nowrap rounded-full px-3 text-sm transition-colors duration-150',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              selected
                ? 'text-ribbon-foreground'
                : 'text-foreground hover:bg-muted/70 hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
