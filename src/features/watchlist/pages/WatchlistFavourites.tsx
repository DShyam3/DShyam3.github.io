import { useState, useEffect, useMemo, useCallback } from 'react';
import { Heart, RefreshCcw, Search, Trash2, X } from '@/components/ui/icons';
import { AppShell } from '@/components/layout/AppShell';
import { CountLabel } from '@/components/shared/CountLabel';
import { CardGrid } from '@/components/shared/CardGrid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useChoice, useSearchText } from '@/hooks/useChoice';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cn } from '@/lib/utils';
import {
  useWatchlist,
  type FavouriteItem,
  type WatchlistItem,
} from '@/features/watchlist/useWatchlist';
import { useTMDB, type TMDBResult } from '@/features/watchlist/useTMDB';
import { LibrarySubNav, WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { TmdbSearchDialog } from '@/features/watchlist/components/TmdbSearchDialog';
import { findExistingFavourite } from '@/features/watchlist/existing-title';
import { WatchlistDetailDialog } from '@/features/watchlist/components/WatchlistDetailDialog';
import {
  LIBRARY_CATEGORIES,
  libraryCategories,
  type LibraryCategory,
} from '@/features/watchlist/library-categories';
import {
  resolveFavouriteCategory,
  type TmdbFacts,
} from '@/features/watchlist/favourite-category';
import { tmdbIdsOf } from '@/features/watchlist/title-ref';
import { languageDisplayName } from '@/features/watchlist/language-groups';
import {
  LIBRARY_TYPE_OPTIONS,
  type LibraryType,
} from '@/features/watchlist/library-state';

const favouriteAutoCategories = (favourite: FavouriteItem) =>
  libraryCategories({
    category: favourite.media_type === 'tv' ? 'TV Shows' : 'Movies',
    ...favourite.facts,
  });

/**
 * The TMDB facts a search row already carries. `search/tv` returns all
 * three; `search/movie` omits origin_country, which the derivation covers
 * from original_language instead.
 */
const factsFor = (result: TMDBResult): TmdbFacts => ({
  original_language: result.original_language ?? null,
  origin_country: result.origin_country ?? null,
  genre_ids: result.genre_ids ?? null,
});

export default function WatchlistFavourites() {
  const { isAdmin } = useAuth();
  const {
    watchlist,
    favourites,
    addFavourite,
    removeFavourite,
    getAutoStatus,
    isEpisodeWatched,
    isSeasonWatched,
    toggleEpisodeWatched,
    loading,
    syncing,
    syncProgress,
    syncFavouriteFacts,
  } = useWatchlist();
  const {
    results: searchResults,
    searchMulti: tmdbSearchMulti,
    clearSearch: clearTmdbSearch,
    getPosterUrl,
    loading: searchLoading,
  } = useTMDB();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const [libraryType, setLibraryType] = useChoice<LibraryType>('type', ['all', 'movie', 'tv'], 'all');
  const [searchQuery, setSearchQuery] = useSearchText();
  const [kind, setKind] = useChoice<LibraryCategory | 'all'>('kind', LIBRARY_CATEGORIES, 'all');
  const selectedAutoCategory = kind === 'all' ? null : kind;
  const [selectedDetail, setSelectedDetail] = useState<WatchlistItem | null>(null);
  const [favDialogOpen, setFavDialogOpen] = useState(false);
  const [favSearchQuery, setFavSearchQuery] = useState('');
  const [favAddedItems, setFavAddedItems] = useState<Set<string>>(new Set());

  const searching = searchQuery.trim() !== '';

  // Map library titles by tmdb_id and normalised title so clicking a favourite opens its detail sheet.
  const libraryLookup = useMemo(() => {
    const byTmdb = new Map<string, WatchlistItem>();
    const byTitle = new Map<string, WatchlistItem>();
    for (const item of watchlist) {
      const media = item.category === 'TV Shows' ? 'tv' : 'movie';
      for (const id of tmdbIdsOf(item)) byTmdb.set(`${media}:${id}`, item);
      byTitle.set(`${media}:${item.title.trim().toLowerCase()}`, item);
    }
    return { byTmdb, byTitle };
  }, [watchlist]);

  const matchLibraryItem = useCallback(
    (fav: FavouriteItem): WatchlistItem | null => {
      if (fav.tmdb_id) {
        const hit = libraryLookup.byTmdb.get(`${fav.media_type}:${fav.tmdb_id}`);
        if (hit) return hit;
      }
      return libraryLookup.byTitle.get(`${fav.media_type}:${fav.title.trim().toLowerCase()}`) ?? null;
    },
    [libraryLookup],
  );

  const existingFavouriteFor = useCallback(
    (result: TMDBResult) => findExistingFavourite(favourites, result),
    [favourites],
  );

  const handleAddFavourite = useCallback(
    async (result: TMDBResult) => {
      const resultKey = `${result.media_type}-${result.id}`;
      if (findExistingFavourite(favourites, result)) return;
      try {
        await addFavourite({
          title: result.title || result.name || '',
          poster: result.poster_path
            ? getPosterUrl(result.poster_path) || undefined
            : undefined,
          media_type: result.media_type,
          tmdb_id: result.id,
          facts: factsFor(result),
        });
        setFavAddedItems((prev) => new Set(prev).add(resultKey));
      } catch {
        // addFavourite has already shown the failure.
      }
    },
    [addFavourite, favourites, getPosterUrl],
  );

  // Reset favourites dialog when it closes
  useEffect(() => {
    if (!favDialogOpen) {
      setFavSearchQuery('');
      setFavAddedItems(new Set());
    }
  }, [favDialogOpen]);

  // TMDB search for adding favourites
  useEffect(() => {
    const timer = setTimeout(() => {
      if (favSearchQuery.length >= 2) {
        tmdbSearchMulti(favSearchQuery);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [favSearchQuery, tmdbSearchMulti]);

  const typeScopedFavourites = useMemo(
    () =>
      favourites.filter(
        (favourite) =>
          libraryType === 'all' || favourite.media_type === libraryType,
      ),
    [favourites, libraryType],
  );

  const favouriteCategoryCounts = useMemo(() => {
    const counts = Object.fromEntries(
      LIBRARY_CATEGORIES.map((category) => [category, 0]),
    ) as Record<LibraryCategory, number>;
    typeScopedFavourites.forEach((favourite) =>
      favouriteAutoCategories(favourite).forEach((category) => {
        counts[category]++;
      }),
    );
    return counts;
  }, [typeScopedFavourites]);

  const languageOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let unknownCount = 0;
    for (const fav of typeScopedFavourites) {
      const code = fav.facts.original_language?.trim().toLowerCase() || '';
      if (!code) unknownCount += 1;
      else counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    const list = [...counts.entries()]
      .map(([code, count]) => ({
        code,
        label: languageDisplayName(code),
        count,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    if (unknownCount > 0) {
      list.push({ code: 'unknown', label: 'Unknown', count: unknownCount });
    }
    return list;
  }, [typeScopedFavourites]);
  const [selectedLanguage, setSelectedLanguage] = useChoice('language', languageOptions.map((option) => option.code), 'all');

  const filteredFavourites = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return typeScopedFavourites.filter((favourite) => {
      if (
        selectedAutoCategory &&
        !favouriteAutoCategories(favourite).includes(selectedAutoCategory)
      ) {
        return false;
      }
      if (selectedLanguage !== 'all') {
        const code = favourite.facts.original_language?.trim().toLowerCase() || '';
        if (selectedLanguage === 'unknown' ? code !== '' : code !== selectedLanguage) {
          return false;
        }
      }
      if (normalizedQuery && !favourite.title.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      return true;
    });
  }, [typeScopedFavourites, selectedAutoCategory, selectedLanguage, searchQuery]);

  const staleFactsCount = useMemo(
    () =>
      favourites.filter(
        (f) =>
          f.tmdb_id &&
          (f.facts.original_language == null ||
            f.facts.origin_country == null ||
            f.facts.genre_ids == null),
      ).length,
    [favourites],
  );

  const hasActiveFilters =
    Boolean(selectedAutoCategory) || selectedLanguage !== 'all' || searching;

  const toolbar = (
    // On a phone the two rows below are one, so Add can sit beside the films and series switch.
    <div className="watchlist-toolbar watchlist-library-toolbar py-2 sm:space-y-2 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-start gap-x-3 gap-y-2 max-sm:contents">
        <WatchlistNav current="library" />
        <LibrarySubNav current="favourites" />
        {isAdmin && (
          <div className="ml-auto flex items-center gap-2 max-sm:order-2">
            <TmdbSearchDialog
              open={favDialogOpen}
              onOpenChange={setFavDialogOpen}
              triggerLabel="Add"
              title="Add to Favourites"
              description="Search and add to your favourites."
              searchLabel="Search Movies & TV Shows"
              placeholder="Type a movie or TV show name..."
              query={favSearchQuery}
              onQueryChange={(value) => {
                clearTmdbSearch();
                setFavSearchQuery(value);
              }}
              results={searchResults}
              loading={searchLoading}
              getPosterUrl={getPosterUrl}
              resultKey={(r) => `${r.media_type}-${r.id}`}
              isDisabled={(r) =>
                favAddedItems.has(`${r.media_type}-${r.id}`)
                || Boolean(existingFavouriteFor(r))
              }
              onSelect={handleAddFavourite}
              renderStatus={(r) => {
                const key = `${r.media_type}-${r.id}`;
                return (
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="inline-flex min-h-5 items-center text-xs px-2 rounded font-medium bg-secondary text-muted-foreground">
                      {r.media_type === 'movie' ? 'Movie' : 'TV Show'}
                    </span>
                    <span className="inline-flex min-h-5 items-center text-xs px-2 rounded font-medium bg-muted text-muted-foreground border border-border">
                      Auto: {resolveFavouriteCategory(factsFor(r))}
                    </span>
                    {favAddedItems.has(key) ? (
                      <span className="whitespace-nowrap text-xs font-bold text-foreground">
                        Added
                      </span>
                    ) : existingFavouriteFor(r) ? (
                      <span className="whitespace-nowrap text-xs font-bold text-muted-foreground">
                        Already in favourites
                      </span>
                    ) : null}
                  </div>
                );
              }}
            />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:contents">
        <SegmentedControl
          className="max-sm:order-1"
          label="Show films, series or both"
          options={LIBRARY_TYPE_OPTIONS}
          value={libraryType}
          onChange={setLibraryType}
        />
        <div className="relative min-w-[12rem] flex-1 max-sm:order-3 max-sm:min-w-[9rem] max-sm:grow-[99]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search favourites"
            placeholder="Search favourites…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className={cn('h-11 w-full text-ellipsis pl-9', searchQuery && 'pr-10')}
          />
          {searchQuery && (
            <Button
              variant="ghost"
              size="icon"
              className="group/clear absolute right-0 top-0 h-11 w-11 text-muted-foreground hover:bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors group-hover/clear:bg-secondary group-hover/clear:text-secondary-foreground group-focus-visible/clear:ring-2 group-focus-visible/clear:ring-ring">
                <X className="h-4 w-4" />
              </span>
            </Button>
          )}
        </div>
        {languageOptions.length > 1 && (
          <Select value={selectedLanguage} onValueChange={setSelectedLanguage}>
            <SelectTrigger
              aria-label="Filter by language"
              className="h-11 w-auto min-w-[11rem] shrink-0 whitespace-nowrap max-sm:order-4 max-sm:grow text-sm"
            >
              <SelectValue placeholder="Language" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All languages</SelectItem>
              {languageOptions.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  {lang.label} ({lang.count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={kind}
          onValueChange={(value) => setKind(value as LibraryCategory | 'all')}
        >
          <SelectTrigger
            aria-label="Automatic category"
            className="h-11 w-auto min-w-[11rem] shrink-0 whitespace-nowrap max-sm:order-4 max-sm:grow text-sm"
          >
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {LIBRARY_CATEGORIES.filter(
              (category) =>
                favouriteCategoryCounts[category] > 0 ||
                selectedAutoCategory === category,
            ).map((category) => (
              <SelectItem key={category} value={category}>
                {category} ({favouriteCategoryCounts[category]})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );

  return (
    <AppShell title="Watchlist" subtitle="Favourites" toolbar={toolbar}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="space-y-1">
            <CountLabel
              count={loading ? undefined : filteredFavourites.length}
              noun={
                hasActiveFilters
                  ? filteredFavourites.length === 1
                    ? 'result'
                    : 'results'
                  : 'favourites'
              }
            />
            <p className="text-sm text-muted-foreground">
              {searching
                ? `Searching favourites for “${searchQuery.trim()}”.`
                : 'Your curated all-time favourites.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setKind('all');
                  setSelectedLanguage('all');
                }}
              >
                Clear filters
              </Button>
            )}
            {isAdmin && (staleFactsCount > 0 || syncing) && (
              <Button
                variant="outline"
                size="sm"
                onClick={syncFavouriteFacts}
                disabled={syncing}
              >
                <RefreshCcw
                  className={cn('h-4 w-4', syncing && 'animate-spin')}
                />
                {syncing && syncProgress !== null
                  ? `Refreshing ${syncProgress}%`
                  : `Fill details (${staleFactsCount})`}
              </Button>
            )}
          </div>
        </div>
        <div className="py-4">
          {loading ? (
            <CardGrid>
              {[...Array(12)].map((_, i) => (
                <Skeleton key={i} className="h-64 rounded-lg" />
              ))}
            </CardGrid>
          ) : filteredFavourites.length === 0 ? (
            <p className="text-center py-16 text-muted-foreground">
              {hasActiveFilters
                ? 'No favourites match the current filters.'
                : 'No favourites yet.'}
            </p>
          ) : (
            <CardGrid>
              {filteredFavourites.map((fav) => {
                const libraryMatch = matchLibraryItem(fav);
                const langCode = fav.facts.original_language?.trim().toLowerCase() || '';
                const subtitleParts = [
                  fav.media_type === 'tv' ? 'Series' : 'Film',
                  langCode ? languageDisplayName(langCode) : null,
                ].filter(Boolean);

                const cardBody = (
                  <>
                    <div className="aspect-[2/3] bg-muted relative overflow-hidden">
                      {fav.poster ? (
                        <img
                          src={fav.poster}
                          alt={fav.title}
                          className="w-full h-full object-cover transition-transform duration-500 motion-reduce:transition-none group-hover:scale-105"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-secondary/30">
                          <Heart className="h-8 w-8 text-muted-foreground/30" />
                        </div>
                      )}
                      {isAdmin && (
                        <div
                          className="card-actions absolute top-2 right-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={`Remove ${fav.title} from favourites`}
                            className="h-11 w-11 bg-background/80"
                            onClick={() =>
                              askDelete({
                                name: fav.title,
                                description: 'You can undo this for ten seconds.',
                                onConfirm: () => removeFavourite(fav.id),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                    <div className="space-y-1 p-3">
                      <h3 className="font-serif text-sm font-medium leading-tight">
                        <span
                          className="line-clamp-2"
                          style={{ textWrap: 'balance' }}
                        >
                          {fav.title}
                        </span>
                      </h3>
                      <p className="text-xs text-muted-foreground truncate">
                        {subtitleParts.join(' · ')}
                      </p>
                    </div>
                  </>
                );

                return libraryMatch ? (
                  <div
                    key={fav.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open details for ${fav.title}`}
                    onClick={() => setSelectedDetail(libraryMatch)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDetail(libraryMatch);
                      }
                    }}
                    className="item-card group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    {cardBody}
                  </div>
                ) : (
                  <div key={fav.id} className="item-card group">
                    {cardBody}
                  </div>
                );
              })}
            </CardGrid>
          )}
        </div>
      </div>

      {selectedDetail && (
        <WatchlistDetailDialog
          open
          onOpenChange={(open) => {
            if (!open) setSelectedDetail(null);
          }}
          item={selectedDetail}
          status={getAutoStatus(selectedDetail)}
          toggleEpisodeWatched={isAdmin ? toggleEpisodeWatched : undefined}
          isEpisodeWatched={isEpisodeWatched}
          isSeasonWatched={isSeasonWatched}
        />
      )}
      {deleteDialog}
    </AppShell>
  );
}
