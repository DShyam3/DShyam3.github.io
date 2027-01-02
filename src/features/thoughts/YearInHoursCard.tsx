import { Link } from 'react-router-dom';
import {
  DHYAN_YEAR_HOURS_INPUT,
  HOURS_IN_YEAR,
  yearHours,
  type YearSliceKey,
} from './year-hours';

export const YEAR_IN_HOURS_PATH = '/thoughts/year-in-hours';

const SLICE_COLOR: Record<YearSliceKey, string> = {
  sleep: 'hsl(var(--chart-3))',
  otherNeeds: 'hsl(var(--muted-foreground) / 0.55)',
  work: 'hsl(var(--chart-2))',
  fitted: 'hsl(var(--chart-4))',
  free: 'hsl(var(--chart-1))',
};

const PREVIEW_SLICES = yearHours(DHYAN_YEAR_HOURS_INPUT).slices.filter((slice) => slice.hoursPerYear > 0);

/**
 * The card for a thought that is a page rather than a stored row. It
 * wears the same face as the cards beside it so the wall keeps its rhythm,
 * with its year drawn as one bar.
 */
export function YearInHoursCard() {
  return (
    <Link
      to={YEAR_IN_HOURS_PATH}
      className="item-card group relative flex h-full flex-col overflow-hidden"
    >
      <div
        // Its bar is in several colours, which only paper shows.
        className="relative flex border-b border-border bg-well shrink-0 items-center justify-center overflow-hidden p-4"
        // Set by the collection page on the grid, so this box matches its neighbours'.
        style={{ aspectRatio: 'var(--card-aspect)' }}
      >
        <div className="w-full max-w-40 space-y-2" aria-hidden="true">
          <p className="font-mono text-2xl font-bold leading-none tabular-nums text-foreground">
            {HOURS_IN_YEAR.toLocaleString('en-GB')}
            <span className="ml-1 text-xs font-normal text-muted-foreground">hours</span>
          </p>
          <div className="flex h-3 gap-1">
            {PREVIEW_SLICES.map((slice) => (
              <span
                key={slice.key}
                className="ticks min-w-2"
                style={{ flex: `${slice.hoursPerYear} 0 0`, backgroundColor: SLICE_COLOR[slice.key] }}
              />
            ))}
          </div>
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
