import { useRef } from 'react';
import { useStretchyIndicator } from '@/lib/motion/useStretchyIndicator';
import { cn } from '@/lib/utils';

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
        'relative isolate inline-flex flex-wrap w-full sm:w-fit max-w-full bg-muted/20 border border-border/30 rounded-lg p-1 gap-1 font-mono',
        className,
      )}
    >
      <span
        ref={pillRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 -z-10 rounded-md bg-primary shadow-sm opacity-0 will-change-transform"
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
              't-press relative z-10 flex-auto px-3 py-1 text-xs leading-4 font-mono rounded-md transition-colors whitespace-nowrap text-center',
              isActive
                ? 'text-primary-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
