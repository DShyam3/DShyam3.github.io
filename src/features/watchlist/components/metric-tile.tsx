import * as React from 'react';
import type { Format } from '@number-flow/react';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { cn } from '@/lib/utils';

export interface MetricTileProps {
  /** Short sentence-case label; rendered as the single 12px mono eyebrow. */
  label: string;
  /** Numeric value (rendered via NumberFlow) or pre-formatted string/node (e.g. masked). */
  value: number | React.ReactNode;
  /** Optional NumberFlow Intl format when `value` is a number. */
  format?: Format;
  prefix?: string;
  suffix?: string;
  /** `default` uses `surface-card`; `gradient` uses the Voyager's Chart halftone tile. */
  variant?: 'default' | 'gradient';
  /** Fills the tile, as Finance's `Tile` does: `DESIGN_SYSTEM.md`, *Colour on every page*. */
  ink?: string;
  detail?: React.ReactNode;
  icon?: React.ReactNode;
  loading?: boolean;
  className?: string;
}

/**
 * Unified KPI / metric tile shared across Finance, Watchlist Diary, Travel, and Home.
 *
 * Follows `DESIGN_SYSTEM.md`:
 * - Single 12px mono label (``)
 * - Tabular numerals with value-driven `AnimatedNumber` (`NumberFlow`)
 * - Zero hardcoded hex; strictly semantic & Voyager's Chart surface tokens
 */
export function MetricTile({
  label,
  value,
  format,
  prefix,
  suffix,
  variant = 'default',
  ink,
  detail,
  icon,
  loading = false,
  className,
}: MetricTileProps) {
  const isGradient = variant === 'gradient';
  const baseClass = cn(
    isGradient
      ? 'ambient-card gradient-metric-tile'
      : ink ? cn('rounded-2xl border-transparent text-card shadow-card [--muted-foreground:var(--card)]', ink) : 'surface-card',
    // A size container, so the value steps down to fit a narrow tile rather than spill out of it.
    'flex flex-col justify-between gap-4 border p-4 sm:p-6 text-left [container-type:inline-size]',
    className,
  );

  return (
    <div className={baseClass}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-mono text-xs font-medium text-muted-foreground">
          {label}
        </p>
        {icon ? <span className="shrink-0 text-muted-foreground">{icon}</span> : null}
      </div>

      <div className="min-w-0 font-mono text-xl [@container(min-width:10rem)]:text-2xl [@container(min-width:13rem)]:text-3xl font-semibold leading-none tracking-tight tabular-nums">
        {loading ? (
          <span className="text-muted-foreground">—</span>
        ) : typeof value === 'number' ? (
          <AnimatedNumber
            value={value}
            format={format}
            prefix={prefix}
            suffix={suffix}
          />
        ) : (
          value
        )}
      </div>

      {detail ? (
        <div className="text-xs leading-relaxed text-muted-foreground">{detail}</div>
      ) : null}
    </div>
  );
}
