import type { TimeRange } from '@/features/dev/api-status';

/** Status colours, from the site's own tokens: identity is never colour alone (icon + label + legend). */
export const OUTCOME_SERIES = [
  { key: 'ok', label: 'OK', color: 'hsl(var(--positive))' },
  { key: 'rate_limited', label: 'Rate limited', color: 'hsl(var(--chart-4))' },
  { key: 'error', label: 'Error', color: 'hsl(var(--destructive))' },
] as const;

export const bucketLabel = (startMs: number, range: TimeRange) =>
  range === '1h' || range === '24h'
    ? new Date(startMs).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : new Date(startMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** What a bucket spans, for the tooltip: "14:00–15:00", or the day. */
export const bucketSpan = (startMs: number, range: TimeRange) => {
  if (range === '7d' || range === '30d') {
    return new Date(startMs).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  const endMs = startMs + (range === '1h' ? 5 : 60) * 60 * 1000;
  return `${bucketLabel(startMs, range)}–${bucketLabel(endMs, range)}`;
};

export interface ChartPoint {
  start: number;
  label: string;
  span: string;
  ok: number;
  rate_limited: number;
  error: number;
}

export type InlineRange = '1h' | '24h' | '7d';
