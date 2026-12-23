import { createElement } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Season } from '@/features/watchlist/useWatchlist';

let mockIsAdmin = false;
let mockNarrow = false;

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ isAdmin: mockIsAdmin }),
}));

vi.mock('@/hooks/use-media-query', () => ({ useMediaQuery: () => mockNarrow }));

import { SeasonEpisodeList } from './SeasonEpisodeList';

const multiSeasonFixture: Season[] = [
  {
    id: 101,
    season_number: 1,
    release_date: '2024-01-10',
    personal_rating: 9,
    episodes: [
      {
        id: 1001,
        episode_number: 1,
        title: 'Pilot',
        release_date: '2024-01-10',
        runtime: 52,
        watched: true,
        personal_rating: 8.5,
        imdb_rating: 8.7,
        tmdb_rating: 8.3,
        tmdb_votes: 12000,
      },
      {
        id: 1002,
        episode_number: 2,
        title: 'Second Hour',
        release_date: '2024-01-17',
        runtime: 48,
        watched: false,
        imdb_rating: 0,
        tmdb_rating: 0,
      },
      {
        id: 1003,
        episode_number: 3,
        title: 'Third Hour',
        release_date: '2024-01-24',
        runtime: 50,
        watched: false,
        imdb_rating: 9.1,
        tmdb_rating: 7.9,
      },
    ],
  },
  {
    id: 102,
    season_number: 2,
    release_date: '2025-02-01',
    episodes: [
      {
        id: 2001,
        episode_number: 1,
        title: 'Return',
        release_date: '2025-02-01',
        runtime: 45,
        watched: false,
        imdb_rating: 7.2,
        tmdb_rating: 6.8,
      },
      {
        id: 2002,
        episode_number: 2,
        title: 'Aftermath',
        release_date: '2025-02-08',
        runtime: 47,
        watched: false,
        imdb_rating: 7.6,
        tmdb_rating: 7.4,
      },
    ],
  },
];

function renderList({
  seasons = multiSeasonFixture,
  selectedSeason = 1,
  onRate,
  watchedKeys = new Set<string>(['42-s1-e1']),
}: {
  seasons?: Season[];
  selectedSeason?: number;
  onRate?: (rating: number | null, seasonNumber: number, episodeNumber?: number) => Promise<void>;
  watchedKeys?: ReadonlySet<string>;
} = {}) {
  return renderToStaticMarkup(
    createElement(SeasonEpisodeList, {
      seasons,
      showId: '42',
      selectedSeason,
      onSelectSeason: () => {},
      onRate,
      isEpisodeWatched: (id, s, e) => watchedKeys.has(`${id}-s${s}-e${e}`),
      isSeasonWatched: (id, season) =>
        season.episodes.length > 0 &&
        season.episodes.every((ep) => watchedKeys.has(`${id}-s${season.season_number}-e${ep.episode_number}`)),
    }),
  );
}

describe('SeasonEpisodeList', () => {
  beforeEach(() => {
    mockIsAdmin = false;
    mockNarrow = false;
  });

  it('renders the heatmap with season averages, per-episode runtimes, release dates, and Best -> Worst bar', () => {
    const markup = renderList({ selectedSeason: 1 });
    expect(markup).toContain('>IMDb<');
    expect(markup).toContain('>TMDB<');
    expect(markup).toContain('>8.7<');
    expect(markup).toContain('>9.1<');
    expect(markup).toContain('2h 30m'); // Season 1 total runtime (52 + 48 + 50)
    expect(markup).toContain('52m');
    expect(markup).toContain('10 Jan 24');
    expect(markup).toContain('>Best<');
    expect(markup).toContain('>Worst<');
  });

  it('shows PersonalRating for admins on watched episodes and season overall rating', () => {
    mockIsAdmin = true;
    const adminMarkup = renderList({
      selectedSeason: 1,
      onRate: async () => {},
    });
    expect(adminMarkup).toContain('Season 1 overall rating: 9/10');
    expect(adminMarkup).toContain('Episode 1 rating: 8.5/10');
    // Unwatched Episode 2 does not render a disabled rating strip.
    expect(adminMarkup).not.toContain('Episode 2 rating');
  });

  it('labels season column headers S1, S2 with watched state and supports Specials-only shows', () => {
    const partial = renderList();
    expect(partial).toContain('aria-label="S1, Season 1, 1 of 3 watched"');
    expect(partial).toContain('aria-label="S2, Season 2"');

    const done = renderList({ watchedKeys: new Set(['42-s2-e1', '42-s2-e2']) });
    expect(done).toContain('aria-label="S2, Season 2, watched"');

    const specials = renderList({ seasons: [{ id: 7, season_number: 0, episodes: [] }], selectedSeason: 0 });
    expect(specials).toContain('aria-label="Specials"');
    expect(specials).toMatch(/>Specials</);
  });

  it('renders worst-case data (empty season, missing dates and titles, long unbreakable title) cleanly', () => {
    const unbreakableTitle = 'Supercalifragilisticexpialidocious'.repeat(8);
    const emptySeasonMarkup = renderList({
      selectedSeason: 1,
      seasons: [{ id: 99, season_number: 1, episodes: [] }],
    });
    expect(emptySeasonMarkup).toContain('TBA');
    expect(emptySeasonMarkup).toContain('0 episodes');

    const worstEpisodeMarkup = renderList({
      selectedSeason: 1,
      seasons: [
        {
          id: 100,
          season_number: 1,
          episodes: [
            { id: 501, episode_number: 1, title: '' },
            { id: 502, episode_number: 2, title: unbreakableTitle, release_date: '2024-05-01', watched: true },
          ],
        },
      ],
      watchedKeys: new Set(['42-s1-e2']),
    });
    expect(worstEpisodeMarkup).toContain('Title unavailable');
    expect(worstEpisodeMarkup).toContain(unbreakableTitle);
    expect(worstEpisodeMarkup).toContain('min-w-0 break-words');
    expect(worstEpisodeMarkup).toContain('aria-label="Watched"');
  });

  it('wraps one or two seasons as tiles on a phone and keeps the grid from three', () => {
    mockNarrow = true;
    const two = renderList();
    expect(two).toContain('aria-label="Season 1 episode ratings"');
    expect(two).toContain('aria-label="Season 2 episode ratings"');
    expect(two).toContain('aria-label="S2, Season 2"');
    expect(two).not.toContain('role="grid"');

    const one = renderList({ seasons: multiSeasonFixture.slice(0, 1) });
    expect(one).toContain('aria-label="Season 1 episode ratings"');
    expect(one).not.toContain('aria-label="S1, Season 1');

    // An empty season is open: the lone tiles must say whose they are.
    const emptyOpen = renderList({
      selectedSeason: 2,
      seasons: [multiSeasonFixture[0], { id: 104, season_number: 2, episodes: [] }],
    });
    expect(emptyOpen).toContain('aria-label="S1, Season 1');

    const three = renderList({ seasons: [...multiSeasonFixture, { ...multiSeasonFixture[1], id: 103, season_number: 3 }] });
    expect(three).toContain('role="grid"');
  });

  it('lets rows grow and columns shrink past the 44px touch minimum, so cells never overlap', () => {
    const six = renderList({
      seasons: Array.from({ length: 6 }, (_, i) => ({ ...multiSeasonFixture[0], id: i + 1, season_number: i + 1 })),
    });
    expect(six).toContain('repeat(3, minmax(1.85rem, auto))');
    expect(six).toContain('!min-w-0');
  });
});
