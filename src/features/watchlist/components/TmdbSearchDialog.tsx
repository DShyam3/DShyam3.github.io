import type { ReactNode } from 'react';
import { Plus, Search, X } from '@/components/ui/icons';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { ActionButton } from '@/components/shared/ActionButton';
import { cn } from '@/lib/utils';
import type { TMDBResult } from '@/features/watchlist/useTMDB';
import { releaseYear } from '@/features/watchlist/watchlist-utils';

interface TmdbSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional custom trigger, such as Discover's full-width search bar. */
  trigger?: ReactNode;
  /** Label on the button that opens the dialog. */
  triggerLabel: string;
  title: string;
  /** Screen-reader description of what the dialog does. */
  description: string;
  searchLabel: string;
  placeholder: string;
  query: string;
  onQueryChange: (value: string) => void;
  results: TMDBResult[];
  loading: boolean;
  /** Stable key per result -- favourites key on media type too. */
  resultKey: (result: TMDBResult) => string;
  onSelect?: (result: TMDBResult) => void;
  /** Per-result buttons when selection needs another step, such as a watch date. */
  renderActions?: (result: TMDBResult) => ReactNode;
  /** Greys the row out and blocks clicks, e.g. while adding or once added. */
  isDisabled?: (result: TMDBResult) => boolean;
  /** Right-hand status area: media-type tags, "Adding...", "Added". */
  renderStatus?: (result: TMDBResult) => ReactNode;
  /** Hides the result list entirely, e.g. for categories with no search. */
  searchDisabled?: boolean;
  getPosterUrl: (path: string) => string | null;
}

const yearOf = (result: TMDBResult) => {
  const date = result.release_date || result.first_air_date;
  return releaseYear(date) ?? 'N/A';
};

/**
 * The TMDB lookup dialog, shared by "Add to Watchlist" and "Add to Favourites".
 *
 * Both were written out separately in WatchlistPage -- roughly 340 lines of
 * near-identical markup differing only in what a click does and what appears
 * on the right of each row. Those are the two props that vary.
 */
export function TmdbSearchDialog({
  open,
  onOpenChange,
  trigger,
  triggerLabel,
  title,
  description,
  searchLabel,
  placeholder,
  query,
  onQueryChange,
  results,
  loading,
  resultKey,
  onSelect,
  renderActions,
  isDisabled,
  renderStatus,
  searchDisabled,
  getPosterUrl,
}: TmdbSearchDialogProps) {
  const showResults =
    !searchDisabled && query.length >= 2 && (results.length > 0 || loading);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          // Icon-only below sm: on a phone the Library toolbar holds News,
          // Library, Add and Sync on one row. The label stays accessible.
          <ActionButton icon={Plus} label={triggerLabel} labelClassName="sr-only sm:not-sr-only" />
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-3xl h-[600px] max-h-[90dvh] flex flex-col p-0 sm:p-0">
        <div className="p-4 pb-0 sm:p-6 sm:pb-0">
          <DialogHeader>
            <DialogTitle className="font-serif">{title}</DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-6 sm:pt-4">
          <div className="space-y-2 flex-shrink-0 mb-2">
            <Label htmlFor="tmdb-search">{searchLabel} *</Label>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <Input
                id="tmdb-search"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                required
                placeholder={placeholder}
                autoComplete="off"
                className="h-14 text-base pl-12 pr-12"
              />
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 hover:bg-transparent"
                  onClick={() => onQueryChange('')}
                >
                  <X className="w-5 h-5 text-muted-foreground" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 mt-4 -mx-4 px-4 sm:-mx-6 sm:px-6 border-t border-b border-border/50 bg-secondary/5">
            {showResults ? (
              <div className="divide-y divide-border/50">
                {loading ? (
                  <div className="p-12 text-base text-muted-foreground text-center animate-pulse">
                    Searching TMDB...
                  </div>
                ) : (
                  results.map((result) => (
                    <div
                      key={resultKey(result)}
                      className={cn(
                        'flex items-start gap-4 py-6 transition-[background-color] duration-200 -mx-4 px-4 sm:-mx-6 sm:px-6',
                        onSelect && 'cursor-pointer hover:bg-secondary/40',
                        isDisabled?.(result) && 'pointer-events-none [&_img]:opacity-60',
                      )}
                      onClick={onSelect ? (e) => {
                        e.preventDefault();
                        if (isDisabled?.(result)) return;
                        onSelect(result);
                      } : undefined}
                    >
                      <div className="h-32 w-20 flex-shrink-0 bg-secondary rounded-md overflow-hidden shadow-md">
                        {result.poster_path ? (
                          <img
                            src={getPosterUrl(result.poster_path) || ''}
                            alt={result.title || result.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div data-section="watchlist" className="missing-art h-full w-full flex items-center justify-center text-xs p-2 text-center">
                            No Poster
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col min-w-0 py-1 flex-1">
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span className="line-clamp-2 min-w-0 text-lg font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">
                              {result.title || result.name}
                            </span>
                            <span className="text-sm text-muted-foreground whitespace-nowrap">
                              ({yearOf(result)})
                            </span>
                          </div>
                          {renderStatus?.(result)}
                        </div>
                        {result.overview && (
                          <p className="text-sm text-muted-foreground line-clamp-3 leading-relaxed">
                            {result.overview}
                          </p>
                        )}
                        {renderActions?.(result)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground text-sm p-12 text-center">
                {query.length < 2
                  ? 'Start typing to see recommendations...'
                  : 'No recommendations found'}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
