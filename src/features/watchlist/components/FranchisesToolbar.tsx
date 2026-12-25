import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { NewOrderForm } from '@/features/watchlist/components/franchise/NewOrderForm';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { LibrarySubNav, WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { createOrder } from '@/features/watchlist/viewing-orders-query';
import { cn } from '@/lib/utils';

export const CATEGORIES = ['all', 'film-series', 'tv-spinoffs', 'orders', 'library'] as const;
export type FranchiseCategory = (typeof CATEGORIES)[number];
export type FranchiseProgress = 'all' | 'in-progress' | 'completed' | 'not-started' | 'stopped';
export type FranchiseSort = 'largest' | 'progress' | 'alphabetical';

export const PROGRESS_OPTIONS: readonly { key: FranchiseProgress; label: string }[] = [
  { key: 'all', label: 'All status' },
  { key: 'in-progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'not-started', label: 'Not started' },
  { key: 'stopped', label: 'Stopped watching' },
];

export const SORT_OPTIONS: readonly { key: FranchiseSort; label: string }[] = [
  { key: 'largest', label: 'Largest' },
  { key: 'progress', label: 'Most watched' },
  { key: 'alphabetical', label: 'A–Z' },
];

interface FranchisesToolbarProps {
  isAdmin: boolean;
  run: (action: () => Promise<unknown>, failure: string) => Promise<string | null>;
  categoryFilter: FranchiseCategory;
  setCategoryFilter: (next: FranchiseCategory) => void;
  categoryButtons: { id: FranchiseCategory; label: string; count: number }[];
  searchQuery: string;
  setSearchQuery: (next: string) => void;
  progressFilter: FranchiseProgress;
  setProgressFilter: (next: FranchiseProgress) => void;
  sortBy: FranchiseSort;
  setSortBy: (next: FranchiseSort) => void;
}

export function FranchisesToolbar({
  isAdmin,
  run,
  categoryFilter,
  setCategoryFilter,
  categoryButtons,
  searchQuery,
  setSearchQuery,
  progressFilter,
  setProgressFilter,
  sortBy,
  setSortBy,
}: FranchisesToolbarProps) {
  return (
    <div className="watchlist-toolbar space-y-4 py-2">
      <div className="flex min-w-0 flex-wrap items-center justify-start gap-x-3 gap-y-2">
        <WatchlistNav current="library" />
        <LibrarySubNav current="franchises" />
        {isAdmin ? (
          <div className="ml-auto">
            <NewOrderForm
              onCreate={(name) => run(() => createOrder({ name }), 'Could not create the order')}
            />
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Select value={categoryFilter} onValueChange={(value) => setCategoryFilter(value as FranchiseCategory)}>
          <SelectTrigger aria-label="Franchise categories" className="h-11 w-full sm:hidden">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {categoryButtons.map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                {cat.label} ({cat.count})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div
          className="hidden sm:flex flex-wrap items-center gap-1 rounded-3xl border border-border/70 bg-card/60 p-1"
          role="group"
          aria-label="Franchise categories"
        >
          {categoryButtons.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat.id)}
                className={cn(
                  't-press inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-xs sm:text-sm font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-foreground/80 hover:bg-muted/70 hover:text-foreground',
                )}
              >
                <span>{cat.label}</span>
                <span
                  className={cn(
                    'inline-flex min-h-5 items-center rounded-full px-2 font-mono text-xs tabular-nums',
                    active
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-muted text-muted-foreground',
                  )}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-1 basis-64 flex-wrap items-center justify-end lg:min-w-[min(100%,40rem)] gap-2">
          <div className="relative min-w-[13rem] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter franchises or titles…"
              aria-label="Filter franchises"
              className={cn('h-11 w-full pl-9', searchQuery && 'pr-10')}
            />
            {searchQuery ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="group/clear absolute right-0 top-0 h-11 w-11 text-muted-foreground hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
                aria-label="Clear franchise filter"
                onClick={() => setSearchQuery('')}
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors group-hover/clear:bg-secondary group-hover/clear:text-secondary-foreground group-focus-visible/clear:ring-2 group-focus-visible/clear:ring-ring">
                  <X className="h-4 w-4" />
                </span>
              </Button>
            ) : null}
          </div>

          <Select value={progressFilter} onValueChange={(value) => setProgressFilter(value as FranchiseProgress)}>
            <SelectTrigger aria-label="Completion status" className="h-11 w-auto lg:hidden">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PROGRESS_OPTIONS.map((opt) => (
                <SelectItem key={opt.key} value={opt.key}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SegmentedControl
            label="Completion status"
            options={PROGRESS_OPTIONS}
            value={progressFilter}
            onChange={setProgressFilter}
            className="hidden lg:inline-flex"
          />

          <Select value={sortBy} onValueChange={(value) => setSortBy(value as FranchiseSort)}>
            <SelectTrigger aria-label="Sort franchises" className="h-11 w-auto lg:hidden">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((opt) => (
                <SelectItem key={opt.key} value={opt.key}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <SegmentedControl
            label="Sort franchises"
            options={SORT_OPTIONS}
            value={sortBy}
            onChange={setSortBy}
            className="hidden lg:inline-flex"
          />
        </div>
      </div>
    </div>
  );
}
