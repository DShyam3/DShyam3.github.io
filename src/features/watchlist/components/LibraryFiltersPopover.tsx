import { Filter } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PlatformSwitches } from '@/features/watchlist/components/PlatformSwitches';
import { LIBRARY_CATEGORIES, type LibraryCategory } from '@/features/watchlist/library-categories';
import type { LibraryType } from '@/features/watchlist/library-state';
import { ALL_GENRES } from '@/features/watchlist/watchlist-shelves';
import { countPlatformsOff, platformsOff, platformsOffParam } from '@/features/watchlist/subscriptions';

interface LibraryFiltersPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  libraryType: LibraryType;
  selectedPlatform: string | null;
  onPlatformChange: (value: string | null) => void;
  selectedAutoCategory: LibraryCategory | null;
  onAutoCategoryChange: (value: LibraryCategory | null) => void;
  selectedGenre: string | null;
  onGenreChange: (value: string | null) => void;
  selectedStatus: string | null;
  onStatusChange: (value: string | null) => void;
  platformCounts: Record<string, number>;
  subscribedPlatforms?: ReadonlySet<string> | null;
  autoCategoryCounts: Record<LibraryCategory, number>;
  genreCounts: Record<string, number>;
  statusCounts: Record<string, number>;
  onReset: () => void;
  ariaLabel?: string;
  heading?: string;
}

export function LibraryFiltersPopover({
  open,
  onOpenChange,
  libraryType,
  selectedPlatform,
  onPlatformChange,
  selectedAutoCategory,
  onAutoCategoryChange,
  selectedGenre,
  onGenreChange,
  selectedStatus,
  onStatusChange,
  platformCounts,
  subscribedPlatforms,
  autoCategoryCounts,
  genreCounts,
  statusCounts,
  onReset,
  ariaLabel = 'Library filters',
  heading = 'Filter library',
}: LibraryFiltersPopoverProps) {
  const off = platformsOff(selectedPlatform, subscribedPlatforms);
  // Each service turned off counts, so the button says how many are. One with
  // nothing on this shelf has no switch to show for it.
  const activeFilterCount = countPlatformsOff(off, platformCounts) + [selectedGenre, selectedAutoCategory, selectedStatus].filter(Boolean).length;

  const getGenreCount = (genre: string) => genreCounts[genre] || 0;
  const getStatusCount = (status: string) => statusCounts[status] || 0;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {/* On a phone it shares a line with the films and series switch, and is its icon alone where the word does not fit. */}
        <Button variant="outline" className="h-11 gap-2 max-sm:order-4 max-sm:flex-1 [@container(max-width:21.5rem)]:px-2">
          <Filter className="h-4 w-4" />
          <span className="[@container(max-width:21.5rem)]:sr-only">Filters</span>
          {activeFilterCount > 0 && <span>({activeFilterCount})</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain space-y-4"
        style={{ maxHeight: 'min(480px, var(--radix-popover-content-available-height))' }}
        aria-label={ariaLabel}
      >
        <div className="flex min-h-11 items-center justify-between">
          <h3 className="font-medium">{heading}</h3>
          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(event) => {
                // The button goes with the last filter, so the keyboard stays in the panel.
                event.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus();
                onReset();
              }}
            >
              Reset
            </Button>
          )}
        </div>

        <PlatformSwitches
          off={off}
          onChange={(next) => onPlatformChange(platformsOffParam(next, subscribedPlatforms))}
          counts={platformCounts}
          subscribed={subscribedPlatforms}
        />

        <Select
          value={selectedAutoCategory ?? 'all'}
          onValueChange={(value) =>
            onAutoCategoryChange(value === 'all' ? null : (value as LibraryCategory))
          }
        >
          <SelectTrigger aria-label="Automatic category" className="w-full h-11 text-sm">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {LIBRARY_CATEGORIES.filter(
              (category) =>
                autoCategoryCounts[category] > 0 || selectedAutoCategory === category,
            ).map((category) => (
              <SelectItem key={category} value={category}>
                {category} ({autoCategoryCounts[category]})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={selectedGenre || 'all'}
          onValueChange={(v) => onGenreChange(v === 'all' ? null : v)}
        >
          <SelectTrigger aria-label="Genre" className="w-full h-11 text-sm">
            <div className="flex items-center gap-2 truncate">
              <Filter className="h-3 w-3 opacity-50" />
              <SelectValue placeholder="Genre" />
            </div>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Genres</SelectItem>
            {ALL_GENRES.filter((g) => getGenreCount(g) > 0).map((g) => (
              <SelectItem key={g} value={g}>
                <div className="flex items-center justify-between gap-4 w-full">
                  <span>{g}</span>
                  <span className="text-xs text-muted-foreground">({getGenreCount(g)})</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {libraryType !== 'movie' && Object.keys(statusCounts).length > 0 && (
          <Select
            value={selectedStatus || 'all'}
            onValueChange={(v) => onStatusChange(v === 'all' ? null : v)}
          >
            <SelectTrigger aria-label="Series status" className="w-full h-11 text-sm">
              <div className="flex items-center gap-2 truncate">
                <Filter className="h-3 w-3 opacity-50" />
                <SelectValue placeholder="Status" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {Object.keys(statusCounts)
                .sort()
                .map((status) => (
                  <SelectItem key={status} value={status}>
                    <div className="flex items-center justify-between gap-4 w-full">
                      <span>{status === 'Canceled' ? 'Cancelled' : status}</span>
                      <span className="text-xs text-muted-foreground">({getStatusCount(status)})</span>
                    </div>
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </PopoverContent>
    </Popover>
  );
}
