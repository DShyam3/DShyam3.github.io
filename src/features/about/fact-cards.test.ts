import { describe, expect, it } from 'vitest';
import { PLACES_FALLBACK_TOTAL } from '@/features/travel/memberships';
import { currentRole, dayNumber, featuredFavourite, latestCity, newestOf, travelFacts, type FavouriteTitle } from './fact-cards';

const fav = (id: number, title: string, tmdb_id: number | null): FavouriteTitle => ({
  id, title, tmdb_id, poster: null, media_type: 'movie',
});

describe('featuredFavourite', () => {
  const items = [fav(3, 'Wall-E', 10681), fav(1, 'Interstellar', 157336), fav(2, '3 Idiots', 20453)];

  it('shows the chosen title when it is still a favourite', () => {
    expect(featuredFavourite(items, '20453', 0)).toEqual({ item: items[2], chosen: true });
  });

  it('ignores whitespace around the stored id', () => {
    expect(featuredFavourite(items, ' 157336\n', 0)?.item.title).toBe('Interstellar');
  });

  it('falls back to the day pick when the chosen title was removed', () => {
    expect(featuredFavourite(items, '999', 0)).toEqual({ item: items[1], chosen: false });
  });

  it('turns over daily in id order, wrapping round the list', () => {
    expect([0, 1, 2, 3].map((day) => featuredFavourite(items, undefined, day)?.item.id)).toEqual([1, 2, 3, 1]);
  });

  it('copes with a day before the epoch', () => {
    expect(featuredFavourite(items, undefined, -1)?.item.id).toBe(3);
  });

  it('is null with no favourites', () => {
    expect(featuredFavourite([], '157336', 5)).toBeNull();
  });

  it('never matches a row with no TMDB id', () => {
    expect(featuredFavourite([fav(1, 'Untracked', null)], 'null', 0)?.chosen).toBe(false);
  });
});

describe('dayNumber', () => {
  it('counts whole UTC days', () => {
    expect(dayNumber(new Date('1970-01-02T00:00:00Z'))).toBe(1);
    expect(dayNumber(new Date('1970-01-02T23:59:59Z'))).toBe(1);
  });
});

describe('travelFacts', () => {
  // A stand-in for the UN set: buildMemberships only reads membership from it.
  const sovereign = new Set(['FR', 'GB', 'JP', 'VA', 'US']);
  const continents = { FR: 'Europe', GB: 'Europe', JP: 'Asia', VA: 'Europe', US: 'North America', GI: 'Europe' };

  it('counts every place against the dataset, and UN states and continents apart', () => {
    expect(travelFacts(['FR', 'GB', 'JP', 'VA', 'GI'], sovereign, continents)).toEqual({
      places: 5, placesTotal: 6, countries: 4, total: 195, continents: 2,
    });
  });

  it('counts a repeated code once', () => {
    expect(travelFacts(['FR', 'FR'], sovereign, continents)).toMatchObject({ places: 1, countries: 1 });
  });

  it('leaves a code with no continent out of the continent count', () => {
    expect(travelFacts(['FR', 'XX'], sovereign, continents)).toMatchObject({ places: 2, countries: 1, continents: 1 });
  });

  it('waits for the country dataset rather than calling every visit a territory', () => {
    expect(travelFacts(['FR'], new Set(), continents)).toBeNull();
  });

  it('falls back to the Travel page\'s 250 places, as its header does', () => {
    expect(travelFacts(['FR'], sovereign, {})).toMatchObject({ places: 1, placesTotal: PLACES_FALLBACK_TOTAL, continents: 0 });
  });

  it('counts a continent only for its UN states, not for a territory there', () => {
    expect(travelFacts(['FR', 'PR'], sovereign, { ...continents, PR: 'North America' })).toMatchObject({ places: 2, countries: 1, continents: 1 });
  });

  it('reads zero with no visits', () => {
    expect(travelFacts([], sovereign, continents)).toEqual({ places: 0, placesTotal: 6, countries: 0, total: 195, continents: 0 });
  });
});

describe('currentRole', () => {
  const role = (order: number, end_date: string) => ({ title: `R${order}`, company: 'C', start_date: '2020', end_date, order });

  it('takes the first ongoing role in timeline order', () => {
    expect(currentRole([role(2, 'Present'), role(0, 'June 2026'), role(1, 'present')])?.order).toBe(1);
  });

  it('is null when every role has ended or has no end date', () => {
    expect(currentRole([role(0, 'June 2026'), role(1, '')])).toBeNull();
  });
});

describe('newestOf', () => {
  it('takes the row added last among those that match', () => {
    const rows = [
      { id: 'a', kind: 'essay', created_at: '2026-01-02T00:00:00Z' },
      { id: 'b', kind: 'essay', created_at: '2026-01-03T00:00:00Z' },
      { id: 'c', kind: 'note', created_at: '2026-01-04T00:00:00Z' },
    ];
    expect(newestOf(rows, (row) => row.kind === 'essay')?.id).toBe('b');
    expect(newestOf(rows, () => false)).toBeNull();
  });
});

describe('latestCity', () => {
  const now = new Date('2026-03-31T12:00:00Z');
  const city = (name: string, created_at: string | null) => ({ name, created_at });

  it('leaves out a city added in the last 30 days', () => {
    const cities = [city('Exampleton', '2026-02-01T12:00:00Z'), city('Sampleville', '2026-03-01T12:00:01Z'), city('Testford', null)];
    expect(latestCity(cities, now)?.name).toBe('Exampleton');
    expect(latestCity(cities, new Date('2026-03-31T12:00:01Z'))?.name).toBe('Sampleville');
    expect(latestCity(cities.slice(1), now)).toBeNull();
  });
});
