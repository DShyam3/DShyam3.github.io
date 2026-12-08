import { Link } from 'react-router-dom';
import {
  DHYAN_YEAR_HOURS_INPUT,
  HOURS_IN_YEAR,
  yearHours,
  type YearSliceKey,
} from '@/lib/year-hours';

export const YEAR_IN_HOURS_PATH = '/thoughts/year-in-hours';

const SLICE_COLOR: Record<YearSliceKey, string> = {
  sleep: 'hsl(var(--chart-3))',
  otherNeeds: 'hsl(var(--muted-foreground) / 0.55)',
  work: 'hsl(var(--chart-2))',
  fitted: 'hsl(var(--chart-4))',
  free: 'hsl(var(--chart-1))',
};

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

const PREVIEW_SLICES = (() => {
  const { slices } = yearHours(DHYAN_YEAR_HOURS_INPUT);
  const raw = slices
    .map((slice) => ({
      key: slice.key,
      hours: slice.hoursPerYear,
      color: SLICE_COLOR[slice.key],
    }))
    .filter((s) => s.hours > 0);
  const total = raw.reduce((sum, s) => sum + s.hours, 0) || HOURS_IN_YEAR;

  let offset = 0;
  return raw.map((slice) => {
    const arc = (slice.hours / total) * CIRCUMFERENCE;
    const dash = Math.max(0, arc - GAP);
    const dashOffset = -offset;
    offset += arc;
    return { key: slice.key, color: slice.color, dash, dashOffset };
  });
})();

/**
 * The card for the one thought that is a page rather than a stored row. It
 * wears the same face as the cards beside it so the wall keeps its rhythm,
 * with a miniature SVG preview of its 8,760-hour donut chart.
 */
export function YearInHoursCard() {
  return (
    <Link
      to={YEAR_IN_HOURS_PATH}
      className="item-card group relative flex h-full flex-col overflow-hidden"
    >
      <div
        className="missing-art relative flex shrink-0 items-center justify-center overflow-hidden p-4"
        // Set by the collection page on the grid, so this box matches its neighbours'.
        style={{ aspectRatio: 'var(--card-aspect)' }}
      >
        <div className="relative flex h-28 w-28 items-center justify-center transition-transform duration-300 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105">
          <svg
            viewBox="0 0 120 120"
            className="h-full w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              stroke="hsl(var(--border) / 0.5)"
              strokeWidth="12"
            />
            {PREVIEW_SLICES.map((slice) => (
              <circle
                key={slice.key}
                cx="60"
                cy="60"
                r={RADIUS}
                fill="none"
                stroke={slice.color}
                strokeWidth="12"
                strokeLinecap="butt"
                strokeDasharray={`${slice.dash} ${CIRCUMFERENCE - slice.dash}`}
                strokeDashoffset={slice.dashOffset}
              />
            ))}
          </svg>
          <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-xs font-semibold leading-none tabular-nums text-foreground">
              {HOURS_IN_YEAR.toLocaleString('en-GB')}
            </span>
            <span className="mt-1 font-mono text-xs leading-none text-muted-foreground">
              hrs
            </span>
          </span>
        </div>
      </div>
      <div className="card-body flex flex-1 flex-col gap-1 p-3">
        <h3 className="card-title min-h-[2.5rem] line-clamp-2 text-sm font-medium transition-colors group-hover:text-primary">
          A year in hours
        </h3>
        <div className="card-meta flex min-h-[1rem] items-baseline justify-between gap-2">
          <p className="min-w-0 line-clamp-1 font-mono text-xs text-primary">Interactive</p>
        </div>
        <p className="card-sub min-h-[2rem] line-clamp-2 text-xs text-muted-foreground">
          Where a year goes. Move the sliders.
        </p>
      </div>
    </Link>
  );
}
