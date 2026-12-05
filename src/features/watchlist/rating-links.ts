import type { WatchlistItem } from './WatchlistContext';

/**
 * Where each score pill in the title Inspector links to.
 *
 * IMDb and TMDB are the title's own pages, built from the stored ids. The
 * Rotten Tomatoes and Metacritic pages come from Wikidata's page ids
 * (`rt_id`, `metacritic_id`), read nightly by IMDb id. Without one, the pill
 * opens a search on the provider's own site: a slug guessed from the title
 * 404s often enough (remakes, year suffixes) that a search is the honest
 * fallback.
 */
export interface RatingLinks {
  imdb: string;
  rt: string;
  metacritic: string;
  tmdb: string;
}

type LinkFields = Pick<WatchlistItem, 'title' | 'category' | 'imdb_id' | 'tmdb_id' | 'rt_id' | 'metacritic_id'>;

export function ratingLinks(item: LinkFields): RatingLinks {
  const media = item.category === 'TV Shows' ? 'tv' : 'movie';
  const query = encodeURIComponent(item.title);
  // Metacritic puts the query in the path, where an encoded slash is refused.
  const pathQuery = encodeURIComponent(item.title.replace(/\//g, ' '));
  return {
    imdb: item.imdb_id ? `https://www.imdb.com/title/${item.imdb_id}/` : `https://www.imdb.com/find/?q=${query}`,
    // The ids match the columns' CHECK patterns (lowercase slug, no dots), so they drop straight into a path.
    rt: item.rt_id ? `https://www.rottentomatoes.com/${item.rt_id}` : `https://www.rottentomatoes.com/search?search=${query}`,
    metacritic: item.metacritic_id
      ? `https://www.metacritic.com/${item.metacritic_id}/`
      : `https://www.metacritic.com/search/${pathQuery}/?category=${media === 'tv' ? 1 : 2}`,
    tmdb: item.tmdb_id
      ? `https://www.themoviedb.org/${media}/${item.tmdb_id}`
      : `https://www.themoviedb.org/search/${media}?query=${query}`,
  };
}
