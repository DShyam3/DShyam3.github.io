import type { FavouriteItem, WatchlistItem } from './watchlist-types';
import type { TMDBResult } from './useTMDB';
import { tmdbIdsOf } from './title-ref';

/** Match by TMDB identity, then the same exact title fallback as the add mutation. */
export function findExistingTitle(items: WatchlistItem[], result: TMDBResult): WatchlistItem | undefined {
  const category = result.media_type === 'tv' ? 'TV Shows' : 'Movies';
  const name = result.title || result.name || '';
  const year = (result.release_date || result.first_air_date || '').slice(0, 4);
  const storedTitle = year ? `${name} (${year})` : name;
  return items.find((item) => item.category === category && tmdbIdsOf(item).includes(result.id))
    ?? items.find((item) => item.category === category && item.title.toLowerCase() === storedTitle.toLowerCase());
}

/** Match a favourite by TMDB identity, then the add mutation's legacy title fallback. */
export function findExistingFavourite(
  favourites: FavouriteItem[],
  result: TMDBResult,
): FavouriteItem | undefined {
  const name = (result.title || result.name || '').toLowerCase();
  return favourites.find((fav) => fav.media_type === result.media_type && fav.tmdb_id === result.id)
    ?? favourites.find((fav) => !fav.tmdb_id && fav.media_type === result.media_type && fav.title.toLowerCase() === name);
}

