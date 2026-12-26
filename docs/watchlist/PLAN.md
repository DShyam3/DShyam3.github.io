# Watchlist plan

Films and series: what to watch tonight, what is new, what was watched and what was thought of it.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md). Priorities and sizes are explained in the
[index](../README.md#how-to-read-a-plan).

App folder: `src/features/watchlist/`.

## Next, in order

1. **WAT-B1 to WAT-B4**: what gets marked, kept and suggested must be right before more is built on it.
2. **WAT-F1**, mark the next episode from Today, then **WAT-F2**, undo for "Season complete".
3. **WAT-F3**, the rewatch log. It is the largest and changes how a watch is stored.
4. The signed-in browser checks under *Not checked*: they have waited since November.

## Bugs

Found by reading the code on 2026-12-25. None is fixed. Discover's scoring was read but not hunted for bugs.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| WAT-B1 | P2 | S | "Mark season complete" also ticks episodes that have not aired | `WatchlistContext.tsx:858`, `components/SeasonEpisodeList.tsx:368` |
| WAT-B2 | P2 | M | An edit made while the Library is refreshing vanishes from the screen | `WatchlistContext.tsx:166`. Finance solved the same thing with `savedSince` in `profile-load.ts` |
| WAT-B3 | P2 | S | Watch tonight names the wrong episode when an earlier season was skipped | `tonight-picker.ts:113`, `calendar.ts:73`. Share one `nextEpisodeToWatch` |
| WAT-B4 | P2 | S | When TMDB's episode-group call fails, the sync falls back to the default seasons and adds duplicates | `supabase/functions/watchlist-cron-sync/index.ts:923`. A failed call must change nothing |
| WAT-B5 | P3 | S | When a season drops in one day, the "latest" episode named is an arbitrary one | `watchlist-utils.ts:369` |
| WAT-B6 | P3 | S | An old one-off plan stops a premiere being suggested | `calendar.ts:44,97` |
| WAT-B7 | P3 | S | "Series finished" on Stats does not match the Finished shelf | `cool-facts.ts:229` |
| WAT-B8 | P3 | S | After Resync, episode watch dates are missing until a reload | `watchlist-sync.ts:184` |
| WAT-B9 | P3 | S | Changing a date in the Diary leaves the Library's copy old | `WatchlistContext.tsx:920` |
| WAT-B10 | P3 | M | Franchise tiles count only the series loaded so far | `pages/WatchlistFranchises.tsx:159` |
| WAT-B11 | P3 | S | Upcoming cards never name the season | `pages/WatchlistNews.tsx:82` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| WAT-F1 | P1 | S | Mark the next episode watched from Today and Your Week | WAT-B3 first |
| WAT-F2 | P1 | S | Ask before "Season complete", or offer undo | with WAT-B1 |
| WAT-F3 | P1 | L | Rewatch log: a second and third date, without losing the first | a table; one row per watch |
| WAT-F4 | P2 | S | A one-line note on a title or a watch | a column |
| WAT-F5 | P2 | S | Pin a countdown. The reading side exists; nothing sets it | nothing |
| WAT-F6 | P2 | M | "Now on your services" when something on the list arrives there | what the sync already stores |
| WAT-F7 | P2 | M | Custom lists, such as "Comfort rewatches" | two tables |
| WAT-F8 | P2 | S | Export the diary and ratings as CSV | nothing |
| WAT-F9 | P3 | M | Edit several titles at once | nothing |
| WAT-F10 | P3 | M | Releases as a calendar feed | share the mechanism with the Finance calendar link |
| WAT-F11 | P3 | S | A yearly goal | nothing |
| WAT-F14 | P2 | S | **IMDb and TMDB averages for a season** back in its header, marked `avg`, beside your own. The owner said yes on 2026-12-26 | nothing: the episode scores are stored and loaded. Say how many episodes each average covers; a few have none |
| WAT-F15 | P3 | S | Fill the IMDb scores that are missing. Suspected: OMDb, the free source, is slow to add new titles. On 2026-12-26, 25 titles with 200 or more TMDB votes had been asked about and had none, most of them from 2026 | ask OMDb for two of them by hand first. A series TMDB gives no IMDb id for needs one typed in |
| WAT-F16 | P2 | M | **When you watch**, all years together: day of the week, season, how long a series takes, and time of day once enough watches have one. Year in review already has months, the busiest day and films against series | few watches hold a time, so WAT-F17 first for hours. Leave out dates that only copy the day it aired |
| WAT-F17 | P2 | M | **What you watched on Netflix, Prime Video and Disney+**, from their files, through the same review list as Letterboxd and Trakt | Netflix gives a file on the account page. Prime Video needs the script the owner found (`caret-collective/watch-history-exporter-for-amazon-prime-video`), which gives date and time: read it first, run it once by hand on Amazon's page, and only the file reaches the site, unlike the standing link refused in 8.J. Disney+ has an export on request, a PDF to turn into a CSV. Test each with a real file; keep none in the repository |
| WAT-F18 | P3 | M | How far into a title you are, from a Jellyfin server at home | the server first. No public way to read this from Netflix, Prime Video or Disney+ is known |
| WAT-F13 | P3 | S | Say when a series has stalled | enough dated watches; see 8.B below |
| WAT-F12 | P3 | M | Compare taste with a friend's exported file | optional |

## Cleanups

| ID | Size | What |
|---|---|---|
| WAT-C2 | S | One copy of the favourite rules (`WatchlistDetailDialog.tsx`, `watchlist-shelves.ts`) and of "today as a local day" (five copies) |
| WAT-C3 | M | Split `watchlist-cron-sync/index.ts` (about 2,270 lines) and `WatchlistContext.tsx` (about 1,080) |
| WAT-C4 | S | Test the sync handler, not only its helpers in `_shared/owner-data.ts` |

## Owner decides

- **Favourites as a flag** on `movies` and `tv_shows`, instead of a table of copied titles.
- **Undated old episodes**: accept that they stay undated and close the item. Nothing stored can date them.

## Decisions that bind

**Liked or not is the personal rating** (0.5 to 10, `watchlist_ratings`), not a second signal. Thumbs beside
it would split one answer into two. The ratings table can be empty, so everything must work without ratings.

**Every score is rules over rows**: weights computed from stored answers and tested. No model ranks.

**Not seen is its own table** (`watchlist_not_seen`). Whether you have seen a title and whether you want it
suggested are separate answers. Not seen hides a title only from Likely seen.

**The taste profile is two profiles**, films and series, by genre (series genres mapped onto films'), decade
and original language. One blended profile ranked drama films first.

- *Dislikes are a share, not a sum*: each value's like share less at most half its dislike share. Titles
  turned down sit near the owner's taste, so sums would mark their favourite genres down most.
- *A few dislikes count for little*: the dislike side is scaled by d / (d + 20).
- *A title's decade counts against only before this year*: turning down upcoming titles says what was shown.
- *The library outranks an answer*: an answer about a title in the library or favourites is left out.
- *Facts describe the title, not the answer*: a trigger keeps them across later answers. No genres is null,
  never an empty list, so the backfill cannot skip a half-filled row.
- *Weights read the library status, not the shelf*: a series between seasons is part-watched, not backlog.
- *History is people, not years*: Likely seen reads directors and leads of the most-watched films, looked up
  by exact name, two calls a person at most, kept a day in the browser.

**`watched_at` and `created_at` stay null for rows that predate them (8.B).** Null means *watched, date
unknown* and is left out of anything by date. A made-up date reads like a real one. `ADD COLUMN ... DEFAULT
now()` fills existing rows even when nullable, so add the column bare and set its default in a second step.

**Derive before fetch (8.0).** TMDB's `next_episode_to_air` says what airs next; the rows say what *you*
should watch next. Check the rows before adding a field to a call.

**No Trakt or Simkl link (8.J).** Trakt only sees media played through a server this site does not run, and
Simkl's Netflix coverage needs an extension holding a logged-in session. File import is built.

## Not checked

- **Signed in, in a browser.** News and Library: Add, Seen it, the rating picker and prompts, the favourite
  toggle, ratings written and read back. Discover: dismissals on a second device, a skip raised to Not
  interested, skipped titles back in Likely seen after 24 hours, the taste line from the whole library, the
  Rate what you've watched queue. Diary, Franchises, the import review, the Paused label, the Mark as watched
  date menu, and the IMDb, Rotten Tomatoes and Metacritic scores.
- **A real Trakt export.** The importer was written against the documented shape. `last_watched_at` is the
  latest play, not the first: confirm before trusting dates on films watched twice.
- `npm run test:functions` in the deploy workflow has not been seen to run in CI.

## Where it is going

- **Home:** currently watching, and the favourite film and series.
- **Thoughts:** an essay can link straight to a title (`?title=movie-12`).
- **Search:** by title, director, creator, cast, genre and personal note.
- **For taste:** Letterboxd (diary, lists, rewatches), Serializd (seasons and episodes), Sequel and Sofa (calm,
  Apple-like), JustWatch (where to stream it in the UK).

## Where it lives

| Part | Place |
|---|---|
| Pages | `src/features/watchlist/pages/`, parts in `src/features/watchlist/components/` |
| Functions | `supabase/functions/`: `watchlist-cron-sync`, `tmdb-proxy` |
| Tables | `supabase/schemas/20_watchlist.sql` |
