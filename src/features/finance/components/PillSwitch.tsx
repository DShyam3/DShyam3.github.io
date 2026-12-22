import { useRef } from 'react';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';
import { SEG_BAR, SEG_OFF } from '../next/ui';

const TAB_PILL_LEAD = [620, 40] as const;
const TAB_PILL_TRAIL = [170, 19] as const;

/**
 * A segmented control: one pressed button out of a few, with a stretchy two-edge
 * spring pill (`lead: 620/40`, `trail: 170/19`). Full width on a phone, shrink-wrapped
 * from `sm` up; buttons size to their labels and wrap cleanly when needed.
 */
export function PillSwitch<T extends string>({ label, options, value, onChange, className }: {
  label: string;
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (value: NoInfer<T>) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  useStretchyIndicator(containerRef, pillRef, {
    axis: 'x',
    lead: TAB_PILL_LEAD,
    trail: TAB_PILL_TRAIL,
    activeSelector: '[aria-pressed="true"]',
    activeKey: value,
  });

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={label}
      className={cn(
        SEG_BAR,
        'relative isolate inline-flex w-full max-w-full flex-wrap rounded-3xl sm:w-fit',
        className,
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 rounded-full bg-primary opacity-0 will-change-transform"
      />
      {options.map(opt => {
        const isActive = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.key)}
            className={cn(
              't-press relative z-10 min-h-9 flex-auto whitespace-nowrap rounded-full px-4 text-center text-sm font-medium transition-colors [@media(pointer:coarse)]:min-h-11',
              isActive ? 'text-primary-foreground' : SEG_OFF,
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
