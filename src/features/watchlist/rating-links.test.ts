import { describe, expect, it } from 'vitest';
import { ratingLinks } from './rating-links';

describe('ratingLinks', () => {
  it('links a film to its own IMDb and TMDB pages and searches the rest', () => {
    expect(ratingLinks({ title: '12th Fail', category: 'Movies', imdb_id: 'tt23849204', tmdb_id: 1163258 })).toEqual({
      imdb: 'https://www.imdb.com/title/tt23849204/',
      rt: 'https://www.rottentomatoes.com/search?search=12th%20Fail',
      metacritic: 'https://www.metacritic.com/search/12th%20Fail/?category=2',
      tmdb: 'https://www.themoviedb.org/movie/1163258',
    });
  });

  it('uses the TV paths for a show', () => {
    const links = ratingLinks({ title: 'The Bear', category: 'TV Shows', imdb_id: 'tt14452776', tmdb_id: 136315 });
    expect(links.tmdb).toBe('https://www.themoviedb.org/tv/136315');
    expect(links.metacritic).toBe('https://www.metacritic.com/search/The%20Bear/?category=1');
  });

  it('links RT and Metacritic to the exact page once Wikidata gave their ids', () => {
    const links = ratingLinks({
      title: 'Interstellar',
      category: 'Movies',
      imdb_id: 'tt0816692',
      tmdb_id: 157336,
      rt_id: 'm/interstellar_2014',
      metacritic_id: 'movie/interstellar',
    });
    expect(links.rt).toBe('https://www.rottentomatoes.com/m/interstellar_2014');
    expect(links.metacritic).toBe('https://www.metacritic.com/movie/interstellar/');
  });

  it('falls back to search without ids and keeps slashes out of the Metacritic path', () => {
    const links = ratingLinks({ title: 'Fahrenheit 9/11', category: 'Movies' });
    expect(links.imdb).toBe('https://www.imdb.com/find/?q=Fahrenheit%209%2F11');
    expect(links.tmdb).toBe('https://www.themoviedb.org/search/movie?query=Fahrenheit%209%2F11');
    expect(links.metacritic).toBe('https://www.metacritic.com/search/Fahrenheit%209%2011/?category=2');
  });
});
