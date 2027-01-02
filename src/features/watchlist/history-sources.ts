import { TOP_CAST_SIZE } from './credits';
import type { DiscoveryItem } from './discovery';

/**
 * Sources for HAVE YOU ALREADY WATCHED? that read the owner's whole history
 * rather than franchises: the directors and leads of the films they have
 * watched most, whose other well-known films they have likely seen too.
 * Rules over rows; nothing here is guessed by a model.
 */

export type PersonRole = 'director' | 'actor';
export interface HistoryPerson { name: string; role: PersonRole; watched: number; loved?: boolean }

/** A watched film's credits, as stored on `movies`, with optional personal rating/favourite signals. */
export interface WatchedFilmCredits {
  directors: string[] | null;
  top_cast: string[] | null;
  rating?: number | null;
  favourite?: boolean;
}

/** How many of each role are asked about in a week. */
export const PEOPLE_PER_ROLE = 4;
/** The pool those rotate through, most-watched first. */
const CANDIDATES_PER_ROLE = 12;
/** Fewer watched films than this is not a pattern. */
const MIN_WATCHED: Record<PersonRole, number> = { director: 3, actor: 4 };
/**
 * "Likely seen" means widely seen: a credit with fewer TMDB votes than this
 * is too obscure to ask about.
 */
export const MIN_CREDIT_VOTES = 1000;
/** At most this many titles per person, so one person cannot fill the grid. */
export const TITLES_PER_PERSON = 6;

const clean = (name: string) => name.trim().replace(/\s+/g, ' ');

const filmPersonWeight = (film: WatchedFilmCredits): number => {
  if (film.rating != null && film.rating < 6) return 0.5;
  const base = film.rating != null
    ? (film.rating >= 8 ? 2.5 : 1.5)
    : 1;
  return base + (film.favourite ? 1.5 : 0);
};

/**
 * The people asked about this week: the directors and leads of the films you
 * watched and rated highest, rotating weekly through the top
 * `CANDIDATES_PER_ROLE` of each so a different few lead each week. Ties go by
 * watched count then name, so the order is the same on every device.
 */
export function historyPeople(films: readonly WatchedFilmCredits[], week: number, perRole = PEOPLE_PER_ROLE): HistoryPerson[] {
  const stats: Record<PersonRole, Map<string, { watched: number; score: number; loved: boolean }>> = {
    director: new Map(),
    actor: new Map(),
  };
  for (const film of films) {
    const weight = filmPersonWeight(film);
    const isLoved = (film.rating == null || film.rating >= 6) && (Boolean(film.favourite) || (film.rating ?? 0) >= 8);
    for (const [role, names] of [['director', film.directors], ['actor', film.top_cast]] as const) {
      // Once per film, however the names are repeated.
      for (const name of new Set((names ?? []).map(clean).filter(Boolean))) {
        const prev = stats[role].get(name);
        if (prev) {
          prev.watched += 1;
          prev.score += weight;
          if (isLoved) prev.loved = true;
        } else {
          stats[role].set(name, { watched: 1, score: weight, loved: isLoved });
        }
      }
    }
  }
  return (['director', 'actor'] as const).flatMap((role) => {
    const candidates = [...stats[role]]
      .filter(([, s]) => s.watched >= MIN_WATCHED[role])
      .sort(([a, x], [b, y]) => Number(y.loved) - Number(x.loved) || y.score - x.score || y.watched - x.watched || a.localeCompare(b, 'en'))
      .slice(0, CANDIDATES_PER_ROLE);
    if (!candidates.length || perRole < 1) return [];
    // Reserve one favourite only when the rotation could miss every favourite.
    const reserve = perRole > 1 && candidates[0][1].loved && candidates.filter(([, s]) => !s.loved).length >= perRole;
    const selected = reserve ? candidates.splice(0, 1) : [];
    const slots = perRole - selected.length;
    const start = ((week * slots) % candidates.length + candidates.length) % candidates.length;
    if (candidates.length <= slots) selected.push(...candidates);
    else for (let i = 0; i < slots; i++) selected.push(candidates[(start + i) % candidates.length]);
    return selected.map(([name, s]) => {
      return { name, role, watched: s.watched, ...(s.loved ? { loved: true } : {}) };
    });
  });
}

export interface PersonSearchResult { id: number; name: string; known_for_department?: string }

/**
 * The TMDB person a stored name means: an exact name match only, preferring
 * the department the name was stored under, then whoever TMDB ranks first.
 * No exact match is no person, never the nearest name; two people with the
 * same name and department can still be confused.
 */
export function matchPerson(results: readonly PersonSearchResult[], person: HistoryPerson): PersonSearchResult | null {
  const want = clean(person.name).toLowerCase();
  const exact = results.filter((result) => typeof result.id === 'number' && clean(result.name ?? '').toLowerCase() === want);
  const department = person.role === 'director' ? 'Directing' : 'Acting';
  return exact.find((result) => result.known_for_department === department) ?? exact[0] ?? null;
}

/** A `person/{id}/combined_credits` entry, with the fields Discover shows. */
export interface PersonCreditEntry {
  name?: string;
  first_air_date?: string;
  id?: number;
  media_type?: string;
  title?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  original_language?: string;
  genre_ids?: number[];
  vote_average?: number;
  vote_count?: number;
  character?: string | null;
  /** Billing position in the cast, 0 first. */
  order?: number;
  job?: string | null;
  adult?: boolean;
}

const playsThemself = (character?: string | null) => /\b(self|himself|herself|themselves)\b/i.test(character ?? '');
/**
 * A lead, as the watched counts are: billed in the top `TOP_CAST_SIZE`, as
 * `top_cast` is stored, and credited.
 */
const isLead = (entry: PersonCreditEntry) =>
  typeof entry.order === 'number' && entry.order < TOP_CAST_SIZE
  && !playsThemself(entry.character) && !/uncredited/i.test(entry.character ?? '');

/**
 * A person's best-known released films, as Likely seen tiles: films they
 * directed, or led (see `isLead`), with at least
 * `MIN_CREDIT_VOTES` votes, most voted first, at most `TITLES_PER_PERSON`.
 * Films only: the counts come from watched films, and an actor's TV credits
 * are mostly guest and talk-show spots.
 */
/** Boost applied in YOU MIGHT LIKE when a film shares a director/lead from your ≥ 8 or favourited films. */
export const PEOPLE_AFFINITY_BOOST = 0.25;

/**
 * First matching director or lead from a highly rated or favourited film per movie.
 */
export function lovedPeopleByMovie(
  people: readonly HistoryPerson[],
  creditsByPerson: readonly ({ cast?: readonly PersonCreditEntry[]; crew?: readonly PersonCreditEntry[] } | undefined)[],
): Map<string, HistoryPerson> {
  const matches = new Map<string, HistoryPerson>();
  for (let i = 0; i < people.length; i += 1) {
    const person = people[i];
    const credits = creditsByPerson[i];
    if (!person.loved || !credits) continue;
    const entries = person.role === 'director'
      ? (credits.crew ?? []).filter((entry) => entry.job === 'Director')
      : (credits.cast ?? []).filter(isLead);
    for (const entry of entries) {
      if (entry.media_type === 'movie' && !entry.adult && typeof entry.id === 'number' && Number.isInteger(entry.id) && entry.id > 0) {
        const key = `movie:${entry.id}`;
        if (!matches.has(key)) matches.set(key, person);
      }
    }
  }
  return matches;
}

export function personHistoryItems(
  person: HistoryPerson,
  credits: { cast?: readonly PersonCreditEntry[]; crew?: readonly PersonCreditEntry[] },
  todayIso: string,
): DiscoveryItem[] {
  const entries = person.role === 'director'
    ? (credits.crew ?? []).filter((entry) => entry.job === 'Director')
    : (credits.cast ?? []).filter(isLead);
  const byId = new Map<number, PersonCreditEntry>();
  for (const entry of entries) {
    if (entry.media_type !== 'movie' || entry.adult || typeof entry.id !== 'number' || !Number.isInteger(entry.id) || entry.id <= 0) continue;
    const date = (entry.release_date ?? '').slice(0, 10);
    if (!entry.title || !date || date > todayIso || (entry.vote_count ?? 0) < MIN_CREDIT_VOTES) continue;
    byId.set(entry.id, entry);
  }
  const reason = person.role === 'director'
    ? `Directed by ${person.name}; you have watched ${person.watched} of their films`
    : `With ${person.name}; you have watched ${person.watched} of their films`;
  const shortReason = person.role === 'director' ? `By ${person.name}` : `With ${person.name}`;
  return [...byId.values()]
    .sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0) || (a.title ?? '').localeCompare(b.title ?? '', 'en'))
    .slice(0, TITLES_PER_PERSON)
    .map((entry): DiscoveryItem => ({
      id: entry.id!,
      title: entry.title,
      release_date: entry.release_date,
      poster_path: entry.poster_path ?? null,
      backdrop_path: entry.backdrop_path ?? null,
      overview: entry.overview ?? '',
      original_language: entry.original_language,
      genre_ids: entry.genre_ids,
      vote_average: entry.vote_average,
      vote_count: entry.vote_count,
      media: 'movie',
      kind: 'recommendation',
      seedKey: `person:${person.role}:${person.name}`,
      reason,
      shortReason,
    }));
}

const MAX_ANNOUNCED_PER_PERSON = 3;

export const personCreditDate = (entry: PersonCreditEntry) =>
  (entry.media_type === 'tv' ? entry.first_air_date : entry.release_date)?.slice(0, 10) ?? '';
const creditTitle = (entry: PersonCreditEntry) => (entry.title ?? entry.name ?? '').trim();

const isAnnouncedLead = (entry: PersonCreditEntry) =>
  !playsThemself(entry.character) &&
  !/uncredited/i.test(entry.character ?? '') &&
  (entry.order == null || entry.order < TOP_CAST_SIZE);

/**
 * Unreleased and undated ("announced, not dated") films from directors and
 * actors you rated ≥ 8 or favourited, so Discover's Upcoming catches projects
 * before a release date exists. Dated releases come first (soonest first),
 * followed by undated announced titles.
 */
export function personAnnouncedItems(
  people: readonly HistoryPerson[],
  creditsByPerson: readonly ({ cast?: readonly PersonCreditEntry[]; crew?: readonly PersonCreditEntry[] } | undefined)[],
  todayIso: string,
  media: 'all' | 'movie' | 'tv' = 'all',
): DiscoveryItem[] {
  const byId = new Map<string, { item: DiscoveryItem; date: string; isDirector: boolean }>();

  for (let i = 0; i < people.length; i += 1) {
    const person = people[i];
    const credits = creditsByPerson[i];
    if (!person.loved || !credits) continue;

    const entries = person.role === 'director'
      ? (credits.crew ?? []).filter((entry) => entry.job === 'Director')
      : (credits.cast ?? []).filter(isAnnouncedLead);

    let addedForPerson = 0;
    const candidates = entries
      .filter((entry) => {
        if ((entry.media_type !== 'movie' && entry.media_type !== 'tv') || (media !== 'all' && entry.media_type !== media) || entry.adult || typeof entry.id !== 'number' || !Number.isInteger(entry.id) || entry.id <= 0) {
          return false;
        }
        if (!creditTitle(entry)) return false;
        const date = personCreditDate(entry);
        // Keep future-dated releases and undated ("announced, not dated") titles.
        return !date || date > todayIso;
      })
      .sort((a, b) => {
        const da = personCreditDate(a);
        const db = personCreditDate(b);
        if (da && db && da !== db) return da.localeCompare(db);
        if (da && !db) return -1;
        if (!da && db) return 1;
        return creditTitle(a).localeCompare(creditTitle(b), 'en');
      });

    for (const entry of candidates) {
      if (addedForPerson >= MAX_ANNOUNCED_PER_PERSON) break;
      const date = personCreditDate(entry);
      const kind = entry.media_type === 'tv' ? 'tv' : 'movie';
      const key = `${kind}:${entry.id}`;
      const existing = byId.get(key);
      const isDirector = person.role === 'director';
      if (existing && (existing.isDirector || !isDirector)) continue;

      const shortReason = isDirector ? `Next from ${person.name}` : `Upcoming with ${person.name}`;
      const reason = isDirector
        ? `Directed by ${person.name}${date ? '' : ' · Announced (date TBC)'}`
        : `Starring ${person.name}${date ? '' : ' · Announced (date TBC)'}`;

      byId.set(key, {
        date,
        isDirector,
        item: {
          id: entry.id!,
          ...(kind === 'movie' ? { title: creditTitle(entry), release_date: date || undefined }
            : { name: creditTitle(entry), first_air_date: date || undefined }),
          poster_path: entry.poster_path ?? null,
          backdrop_path: entry.backdrop_path ?? null,
          overview: entry.overview ?? '',
          original_language: entry.original_language,
          genre_ids: entry.genre_ids,
          vote_average: entry.vote_average,
          vote_count: entry.vote_count,
          media: kind,
          kind: 'upcoming',
          reason,
          shortReason,
        },
      });
      addedForPerson += 1;
    }
  }

  return [...byId.values()]
    .sort((a, b) => {
      if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.date && !b.date) return -1;
      if (!a.date && b.date) return 1;
      return (a.item.title ?? a.item.name ?? '').localeCompare(b.item.title ?? b.item.name ?? '', 'en');
    })
    .map((entry) => entry.item);
}
