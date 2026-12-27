import type { TMDBSeasonSummary } from './tmdb-types';
import type { TitleRef } from './title-ref';
import type { WatchedWhen } from './watched-when';
import type { FavouriteCategory, TmdbFacts } from './favourite-category';
import type { TrackedPlatform } from './subscriptions';
import type { LibraryState } from './library-state';
import type { JoinedShow } from '../../../supabase/functions/_shared/series-parts';
import type { SyncLogEntry } from './watchlist-sync-helpers';

export interface Episode {
  personal_rating?: number | null;
  id?: number;
  episode_number: number;
  /**
   * Empty until the show's episodes are loaded in full. The grid only needs
   * episode_number and watched to compute a status badge; titles, runtimes
   * and air dates arrive when a detail dialog opens.
   */
  title: string;
  release_date?: string;
  runtime?: number;
  watched?: boolean;
  watched_at?: string | null;
  imdb_id?: string;
  imdb_rating?: number;
  tmdb_rating?: number;
  tmdb_votes?: number;
}

export interface Season {
  personal_rating?: number | null;
  id?: number;
  season_number: number;
  release_date?: string;
  episodes: Episode[];
  watched?: boolean;
  /** YouTube key of this season's trailer. Loaded with the episodes. */
  trailer_key?: string;
}

export interface WatchlistItem {
  announced?: boolean;
  cinema_facts?: import('../../../supabase/functions/_shared/cinema-facts').CinemaFacts;
  watched?: boolean;
  watched_at?: string | null;
  library_state?: LibraryState;
  personal_rating?: number | null;
  id: string;
  title: string;
  category: 'TV Shows' | 'Movies' | 'Upcoming';
  status?: string;
  description?: string;
  year?: number;
  runtime?: number;
  genres?: string[];
  genre_ids?: number[] | null;
  original_language?: string | null;
  origin_country?: string[] | null;
  image_url?: string;
  backdrop_url?: string;
  link?: string;
  created_at: string;
  streaming_platform?: string;
  streaming_platforms?: string[] | null;
  watch_links?: Record<string, string> | null;
  tmdb_id?: number;
  release_date?: string;
  seasons?: Season[];
  /** False until loadShowEpisodes has filled in the full episode rows. */
  episodesLoaded?: boolean;
  /**
   * False until loadItemDescription has fetched `overview`. Distinguishes
   * "not fetched yet" from "genuinely has no description", which matters
   * because the sync uses a missing description as a signal.
   */
  descriptionLoaded?: boolean;
  /**
   * YouTube key of the title's trailer, picked from TMDB's videos by the
   * sync. Loaded with the description, since only the detail view shows it.
   */
  trailer_key?: string;
  /**
   * Directors (films), creators (shows) and the top three billed actors,
   * from TMDB credits. Loaded with the description, since only the detail
   * view shows them.
   */
  directors?: string[];
  creators?: string[];
  top_cast?: string[];
  // TMDB returns the US spelling ('Canceled'); 'Cancelled' is kept for any
  // pre-existing stored rows using the British spelling.
  series_status?:
    'Returning Series' | 'In Production' | 'Ended' | 'Canceled' | 'Cancelled';
  /** OMDb scores, filled by the nightly sync; each absent when unknown. */
  imdb_id?: string;
  imdb_rating?: number;
  imdb_votes?: number;
  tmdb_rating?: number;
  tmdb_votes?: number;
  rt_score?: number;
  metascore?: number;
  /** Wikidata's page paths for the score links (`m/<slug>`, `movie/<slug>`); absent when unknown. */
  rt_id?: string;
  metacritic_id?: string;
  /** Films only: the TMDB collection (film series) it belongs to. */
  collection_id?: number;
  collection_name?: string;
  /** Custom franchise name stored directly in Supabase (movies + tv_shows). */
  franchise?: string | null;
  /** Extra custom groups; a title can appear in several Library Franchises. */
  additional_franchises?: string[];
  /** Shows only: other TMDB shows that are this title's later seasons. */
  joined_shows?: JoinedShow[];
  /**
   * When the owner last added, watched or re-filed this title, stamped by a
   * database trigger (never by the sync). Null for a title untouched since
   * the column was added; Discover then falls back to row-id order.
   */
  last_activity_at?: string | null;
}

export interface FavouriteItem {
  id: string;
  title: string;
  poster?: string;
  media_type: 'movie' | 'tv';
  tmdb_id?: number;
  created_at: string;
  /**
   * The bucket the grid groups by, *resolved* rather than stored: derived
   * from the TMDB facts below, and only falling back to the row's stored
   * `category` string when a row predates the facts columns. Nothing writes
   * this field directly.
   */
  category: FavouriteCategory;
  /** The stored TMDB facts the bucket is derived from. Null until synced. */
  facts: TmdbFacts;
}

/** What an add flow supplies. `category` is resolved, so it is not in here. */
export interface NewFavourite {
  title: string;
  poster?: string;
  media_type: 'movie' | 'tv';
  tmdb_id?: number;
  /**
   * The TMDB facts, when the add flow has them -- the favourites search does,
   * because `search/tv` and `search/movie` already return them. The
   * watchlist-to-favourites move does not, and relies on `category` below
   * until the facts sync reaches the row.
   */
  facts?: TmdbFacts;
  /**
   * Fallback bucket written to the legacy `category` column. Read only when
   * the facts are too thin to derive from, so it is a starting guess rather
   * than a decision.
   */
  category?: FavouriteCategory;
}

export interface AddWatchlistOptions {
  quiet?: boolean;
  skipRefresh?: boolean;
  /** When an item added as watched was watched; absent means now. */
  watchedWhen?: WatchedWhen;
  /** Pre-fetched TMDB seasons so TV adds do not refetch `tv/{id}`. */
  seasons?: TMDBSeasonSummary[];
}

export interface WatchlistContextType {
  watchlist: WatchlistItem[];
  favourites: FavouriteItem[];
  loading: boolean;
  syncing: boolean;
  /**
   * Percent done while syncing favourite facts. Null while a library sync
   * runs server-side, which reports nothing until it finishes.
   */
  syncProgress: number | null;
  /** Short step label for sharded server syncs (e.g. "1/3"). */
  syncStep: string | null;
  /** When the server's cooldown on a full sync ends; null when none is known. */
  syncAvailableAt: number | null;
  lastSyncTime: string | null;
  lastAutoSyncTime: string | null;
  nextAutoSyncTime: string;
  syncLog: SyncLogEntry[];
  autoSyncEnabled: boolean;
  syncWatchlist: () => Promise<void>;
  syncSingleItem: (ref: TitleRef) => Promise<void>;
  cancelSync: () => void;
  /** Resolves true once the title is in the library. `quiet` drops the
   *  success toast and `skipRefresh` the library re-read, for a batch (the
   *  import) that refreshes once at the end. */
  addWatchlistItem: (
    item: Omit<WatchlistItem, 'id' | 'created_at'>,
    options?: AddWatchlistOptions,
  ) => Promise<boolean>;
  isAddPending: (item: {
    tmdb_id?: number;
    title: string;
    category: string;
  }) => boolean;
  removeWatchlistItem: (ref: TitleRef) => Promise<void>;
  /** `when` says when it was watched (see set_watched); absent means now. */
  setMovieWatched: (item: WatchlistItem, watched: boolean, when?: WatchedWhen) => Promise<void>;
  setLibraryState: (item: WatchlistItem, state: LibraryState) => Promise<void>;
  setFranchise: (item: WatchlistItem, franchise: string | null) => Promise<void>;
  editAdditionalFranchise: (item: WatchlistItem, name: string, add: boolean) => Promise<void>;
  /** Makes another TMDB show this series' next seasons, taking the library's own copy of it in. */
  joinShow: (item: WatchlistItem, show: { tmdb_id: number; title: string }) => Promise<void>;
  /** Undoes joinShow: the show is its own title again if anything in it is ticked or scored. */
  partShow: (item: WatchlistItem, tmdbId: number) => Promise<void>;
  setSeriesStatus: (item: WatchlistItem, status: NonNullable<WatchlistItem['series_status']>) => Promise<void>;
  setPersonalRating: (item: WatchlistItem, rating: number | null, seasonNumber?: number, episodeNumber?: number) => Promise<void>;
  /**
   * Whether the owner's scores are in. `ready` too when there are none to
   * wait for (a visitor). Rating controls show only when ready, so a failed
   * read is never mistaken for "nothing rated".
   */
  ratingsStatus: 'loading' | 'ready' | 'failed';
  addFavourite: (item: NewFavourite) => Promise<void>;
  /** Fills in missing TMDB facts on existing favourites. Admin-only. */
  syncFavouriteFacts: () => Promise<void>;
  removeFavourite: (id: string) => Promise<void>;
  /** `watched` sets the mark rather than flipping it. False when it was not saved. */
  toggleEpisodeWatched: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
    watched?: boolean,
  ) => Promise<boolean>;
  /** `when` applies only when marking watched; unmarking clears the date. */
  toggleSeasonWatched: (
    showId: string,
    seasonNumber: number,
    when?: WatchedWhen,
  ) => Promise<void>;
  /** Corrects when already-watched rows were watched; null = unknown. One
   *  update for all the ids; rejects (no toast) if any row was not changed,
   *  so the caller can keep its form open and say so. */
  setWatchedDates: (kind: 'episode' | 'movie', ids: number[], watchedAt: string | null) => Promise<void>;
  isEpisodeWatched: (
    showId: string,
    seasonNumber: number,
    episodeNumber: number,
  ) => boolean;
  isSeasonWatched: (showId: string, season: Season) => boolean;
  getAutoStatus: (item: WatchlistItem) => string;
  loadShowEpisodes: (showId: string) => Promise<void>;
  loadItemDescription: (item: WatchlistItem) => Promise<void>;
  fetchData: () => Promise<void>;
  /** Owner-only active streaming services; null for signed-out visitors. */
  subscribedPlatforms: ReadonlySet<string> | null;
  toggleSubscription: (platform: TrackedPlatform) => Promise<void>;
}
