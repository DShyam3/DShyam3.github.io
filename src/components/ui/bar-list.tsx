import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BarListItem {
  key?: string;
  name: string;
  value: number;
  /** Optional formatted string shown on the right; defaults to locale number. */
  valueLabel?: string;
  /** Optional secondary caption beside the name (e.g. "24%"). */
  meta?: string;
  /** Optional CSS color token, e.g. `hsl(var(--chart-1))`. */
  color?: string;
  icon?: React.ReactNode;
}

export interface BarListProps {
  data: BarListItem[];
  /** Override max value for bar width scaling (defaults to largest item value). */
  maxValue?: number;
  valueFormatter?: (value: number) => string;
  onSelect?: (item: BarListItem) => void;
  activeKey?: string;
  emptyLabel?: string;
  className?: string;
}

/**
 * Horizontal proportional breakdown list (Tremor Raw `BarList` pattern),
 * skinned strictly in Sovereign Folio tokens with tabular Space Mono figures.
 */
export function BarList({
  data,
  maxValue,
  valueFormatter = (v) => v.toLocaleString('en-GB'),
  onSelect,
  activeKey,
  emptyLabel = 'No items yet.',
  className,
}: BarListProps) {
  if (!data.length) {
    return (
      <p className={cn('font-mono text-xs text-muted-foreground', className)}>
        {emptyLabel}
      </p>
    );
  }

  const topValue = Math.max(...data.map((d) => Math.max(0, d.value)), 0);
  const ceiling =
    maxValue !== undefined && maxValue > 0 ? maxValue : Math.max(topValue, 1);

  return (
    <div className={cn('space-y-3', className)} role="list">
      {data.map((item, idx) => {
        const key = item.key ?? `${item.name}-${idx}`;
        const safeValue = Math.max(0, item.value);
        const pct = Math.max(0, Math.min(100, (safeValue / ceiling) * 100));
        const fill = item.color ?? 'hsl(var(--primary))';
        const isLeader = topValue > 0 && safeValue === topValue;
        const isActive = activeKey !== undefined && activeKey === key;
        const formatted = item.valueLabel ?? valueFormatter(item.value);

        const rowBody = (
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {item.icon ? (
                  <span className="flex shrink-0 items-center">{item.icon}</span>
                ) : null}
                <span
                  className={cn(
                    'truncate font-mono text-xs text-foreground',
                    isLeader ? 'font-semibold' : 'font-medium',
                  )}
                >
                  {item.name}
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2 font-mono text-xs tabular-nums">
                {item.meta ? (
                  <span className="text-muted-foreground">{item.meta}</span>
                ) : null}
                <span className="font-semibold text-foreground">{formatted}</span>
              </div>
            </div>
            <div
              aria-hidden="true"
              className="h-2 w-full overflow-hidden rounded-full bg-muted/45"
            >
              <div
                className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                style={{
                  width: `${pct}%`,
                  minWidth: pct > 0 ? '4px' : undefined,
                  backgroundColor: isLeader
                    ? fill
                    : `color-mix(in srgb, ${fill} 55%, transparent)`,
                }}
              />
            </div>
          </div>
        );

        if (onSelect) {
          return (
            <button
              key={key}
              type="button"
              role="listitem"
              aria-pressed={isActive}
              onClick={() => onSelect(item)}
              className={cn(
                '-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/35',
                isActive && 'bg-muted/45 ring-1 ring-primary/60',
              )}
            >
              {rowBody}
            </button>
          );
        }

        return (
          <div key={key} role="listitem">
            {rowBody}
          </div>
        );
      })}
    </div>
  );
}

export interface CategoryBarSegment {
  label: string;
  value: number;
  /** CSS color token, e.g. `hsl(var(--chart-5))` or `hsl(var(--positive))`. */
  color: string;
}

export interface CategoryBarProps {
  segments: CategoryBarSegment[];
  /** Optional 0–100 marker position (e.g. target threshold or elapsed month %). */
  markerPercent?: number;
  markerLabel?: string;
  showLegend?: boolean;
  valueFormatter?: (value: number, pct: number) => string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Segmented proportional allocation bar (Tremor Raw `CategoryBar` pattern)
 * for budget splits, income vs. bills vs. free cash, and breakdown strips.
 */
export function CategoryBar({
  segments,
  markerPercent,
  markerLabel,
  showLegend = true,
  valueFormatter,
  ariaLabel = 'Category breakdown',
  className,
}: CategoryBarProps) {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  return (
    <div className={cn('space-y-2', className)}>
      <div
        role="img"
        aria-label={ariaLabel}
        className="relative flex h-2.5 w-full overflow-hidden rounded-full bg-muted/45"
      >
        {total > 0 &&
          segments.map((seg, idx) => {
            const pct = (Math.max(0, seg.value) / total) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={`${seg.label}-${idx}`}
                title={`${seg.label}: ${pct.toFixed(0)}%`}
                className="h-full transition-[width] duration-300 first:rounded-l-full last:rounded-r-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: seg.color,
                }}
              />
            );
          })}

        {markerPercent !== undefined && Number.isFinite(markerPercent) && (
          <div
            title={markerLabel}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-foreground/85"
            style={{ left: `${Math.max(0, Math.min(100, markerPercent))}%` }}
          />
        )}
      </div>

      {showLegend && segments.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground tabular-nums">
          {segments.map((seg, idx) => {
            const pct = total > 0 ? (Math.max(0, seg.value) / total) * 100 : 0;
            const detail = valueFormatter
              ? valueFormatter(seg.value, pct)
              : `${pct.toFixed(0)}%`;
            return (
              <span key={`${seg.label}-${idx}`} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span>{seg.label}</span>
                <span className="font-semibold text-foreground">{detail}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
