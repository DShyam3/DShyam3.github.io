import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * One column of a bar chart, printed in cells: up from nought, or down from it. It fills its box, so
 * the caller sets the width, and `low` and `high` are the ends of the scale. Drawn in charts.css.
 */
export function CellColumn({ value, low = 0, high, index = 0, className }: {
  value: number;
  low?: number;
  high: number;
  /** Its place in the row, for the order they print in. */
  index?: number;
  /** Its ink, as a background class. */
  className: string;
}) {
  const nought = (-low / (high - low)) * 100;
  const side = (end: number, under: boolean) => end !== 0 && (
    <span className="absolute inset-x-0" style={under ? { top: `${100 - nought}%`, bottom: 0 } : { top: 0, bottom: `${nought}%` }}>
      <span className={cn('cells-blank', under && 'cells-under')} />
      {value / end > 0 && (
        <span className={cn('cells cells-print', under && 'cells-under', className)} style={{ '--of': Math.min(1, value / end), '--i': index } as CSSProperties} />
      )}
    </span>
  );
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0">{side(high, false)}{side(low, true)}</span>;
}
