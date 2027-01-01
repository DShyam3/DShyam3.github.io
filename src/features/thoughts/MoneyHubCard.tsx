import { Link } from 'react-router-dom';
import { Landmark } from '@/components/ui/icons';

export const MONEY_HUB_PATH = '/thoughts/money-hub';

/** The card for the Money Hub page; it wears the same face as the cards beside it. */
export function MoneyHubCard() {
  return (
    <Link
      to={MONEY_HUB_PATH}
      className="item-card group relative flex h-full flex-col overflow-hidden"
    >
      <div
        className="missing-art relative flex shrink-0 items-center justify-center overflow-hidden p-4"
        // Set by the collection page on the grid, so this box matches its neighbours'.
        style={{ aspectRatio: 'var(--card-aspect)' }}
      >
        <Landmark
          className="h-12 w-12 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105"
          aria-hidden="true"
        />
      </div>
      <div className="card-body flex flex-1 flex-col gap-1 p-3">
        <h3 className="card-title min-h-[2.5rem] line-clamp-2 text-sm font-medium transition-colors group-hover:text-primary">
          Money Hub
        </h3>
        <div className="card-meta flex min-h-[1rem] items-baseline justify-between gap-2">
          <p className="min-w-0 line-clamp-1 font-mono text-xs text-primary">Interactive</p>
        </div>
        <p className="card-sub min-h-[2rem] line-clamp-2 text-xs text-muted-foreground">
          How far a salary goes in another city.
        </p>
      </div>
    </Link>
  );
}
