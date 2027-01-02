import type { Cell } from '@/lib/csv';
import { localDay, type WatchRecord } from './diary';
import { noteKey } from './notes-query';
import type { Rewatch } from './rewatch';
import type { WatchlistItem } from './watchlist-types';

/** The diary and the scores as rows for a spreadsheet, headings first. For the owner: hidden titles are in them. */

type Row = Cell[];

const DIARY_HEADINGS = ['Date', 'Again', 'Type', 'Title', 'Season', 'Episode', 'Episode title', 'Minutes', 'My score', 'Service', 'Genres'];
const SCORE_HEADINGS = ['Type', 'Title', 'Season', 'Episode', 'My score', 'Note', 'IMDb', 'Rotten Tomatoes', 'Metacritic', 'TMDB'];

/** Every watch, latest first, then those with no date. A rewatch is its own row. */
export function diaryRows(items: readonly WatchlistItem[], records: readonly WatchRecord[], rewatches: readonly Rewatch[], timeZone?: string): Row[] {
  // The library leaves an episode's title out until its series is opened.
  const names = new Map(records.filter((record) => record.kind === 'episode').map((record) => [record.id, record.episodeTitle]));
  const day = (at?: string | null) => (at ? localDay(at, timeZone) : null);
  const rows: Row[] = [];
  for (const item of items) {
    const about = [item.streaming_platform, item.genres?.join(', ')];
    if (item.category === 'Movies' && item.watched) {
      rows.push([day(item.watched_at), null, 'Film', item.title, null, null, null, item.runtime, item.personal_rating, ...about]);
    }
    if (item.category !== 'TV Shows') continue;
    for (const season of item.seasons ?? []) {
      for (const episode of season.episodes) {
        if (!episode.watched) continue;
        rows.push([day(episode.watched_at), null, 'Episode', item.title, season.season_number, episode.episode_number,
          episode.title || names.get(episode.id ?? -1), episode.runtime, episode.personal_rating, ...about]);
      }
    }
  }
  for (const { kind, seasonNumber, title, watchedOn, runtime } of rewatches) {
    rows.push([watchedOn, 'Yes', kind === 'movie' ? 'Film' : seasonNumber === null ? 'Series' : 'Season', title, seasonNumber, null, null, runtime, null, null, null]);
  }
  const text = (cell: Cell) => String(cell ?? '');
  rows.sort((a, b) => text(b[0]).localeCompare(text(a[0])) || text(a[3]).localeCompare(text(b[3]))
    || Number(a[4] ?? 0) - Number(b[4] ?? 0) || Number(a[5] ?? 0) - Number(b[5] ?? 0));
  return [DIARY_HEADINGS, ...rows];
}

/** Every film, series, season and episode with a score or a note, by title. */
export function scoreRows(items: readonly WatchlistItem[], notes: Readonly<Record<string, string>>): Row[] {
  const rows: Row[] = [];
  for (const item of [...items].sort((a, b) => a.title.localeCompare(b.title))) {
    const film = item.category === 'Movies';
    if (!film && item.category !== 'TV Shows') continue;
    const note = notes[noteKey(film ? 'movie' : 'show', item.id)];
    if (item.personal_rating != null || note) {
      rows.push([film ? 'Film' : 'Series', item.title, null, null, item.personal_rating, note, item.imdb_rating, item.rt_score, item.metascore, item.tmdb_rating]);
    }
    for (const season of item.seasons ?? []) {
      if (season.personal_rating != null) rows.push(['Season', item.title, season.season_number, null, season.personal_rating]);
      for (const episode of season.episodes) {
        if (episode.personal_rating != null) rows.push(['Episode', item.title, season.season_number, episode.episode_number, episode.personal_rating, null, episode.imdb_rating, null, null, episode.tmdb_rating]);
      }
    }
  }
  return [SCORE_HEADINGS, ...rows];
}
