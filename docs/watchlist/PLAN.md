# Watchlist plan

Films and series: what to watch tonight, what is new, what was watched and what was thought of it.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md). Priorities and sizes are explained in the
[index](../README.md#how-to-read-a-plan).

App folder: `src/features/watchlist/`.

## Next, in order

1. **WAT-F3**, the rewatch log. It is the largest and changes how a watch is stored.
2. The signed-in browser checks under *Not checked*: they have waited since November.

## Bugs

| ID | Pri | Size | What | Where |
|---|---|---|---|---|
| WAT-B13 | P3 | S | **Four "not found" answers every night count as errors in Dev.** Three are films Wikidata lists as related that TMDB no longer has; one is a saved show whose TMDB page is gone. "Not found" is an answer, not a failure: record it as one, and stop asking for the three. The show never updates until it is added again from search: say so on it | `lookupFetch` in `supabase/functions/_shared/wikidata-lookups.ts:72`, `fetchTMDB` in `watchlist-cron-sync/index.ts:385`. Needs both functions deployed |
| WAT-B14 | P3 | S | **One episode's IMDb score is asked for every night and refused every night** since 2026-12-31. Find which, and wait longer after each refusal | the episode fallback in `watchlist-cron-sync/index.ts`, near line 1988 |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| WAT-F3 | P1 | L | Rewatch log: a second and third date, without losing the first | a table; one row per watch |
| WAT-F4 | P2 | S | A one-line note on a title or a watch | a column |
| WAT-F5 | P2 | S | Pin a countdown. The reading side exists; nothing sets it | nothing |
| WAT-F6 | P2 | M | "Now on your services" when something on the list arrives there | what the sync already stores |
| WAT-F7 | P2 | M | Custom lists, such as "Comfort rewatches" | two tables |
| WAT-F8 | P2 | S | Export the diary and ratings as CSV | nothing |
| WAT-F9 | P3 | M | Edit several titles at once | nothing |
| WAT-F10 | P3 | M | Releases as a calendar feed | share the mechanism with the Finance calendar link |
| WAT-F11 | P3 | S | A yearly goal | nothing |
| WAT-F15 | P3 | S | Fill the IMDb scores that are missing. Suspected: OMDb, the free source, is slow to add new titles. On 2026-12-26, 25 titles with 200 or more TMDB votes had been asked about and had none, most of them from 2026 | ask OMDb for two of them by hand first. A series TMDB gives no IMDb id for needs one typed in |
| WAT-F16 | P2 | M | **When you watch**, all years together: day of the week, season, how long a series takes, and time of day once enough watches have one. Year in review already has months, the busiest day and films against series | few watches hold a time, so WAT-F17 first for hours. Leave out dates that only copy the day it aired |
| WAT-F17 | P2 | M | **What you watched on Netflix, Prime Video and Disney+**, from their files, through the same review list as Letterboxd and Trakt | Netflix gives a file on the account page. Prime Video needs the script the owner found (`caret-collective/watch-history-exporter-for-amazon-prime-video`), which gives date and time: read it first, run it once by hand on Amazon's page, and only the file reaches the site, unlike the standing link refused in 8.J. Disney+ has an export on request, a PDF to turn into a CSV. Test each with a real file; keep none in the repository |
| WAT-F18 | P3 | M | How far into a title you are, from a Jellyfin server at home | the server first. No public way to read this from Netflix, Prime Video or Disney+ is known |
| WAT-F13 | P3 | S | Say when a series has stalled | enough dated watches; see 8.B below |
| WAT-F12 | P3 | M | Compare taste with a friend's exported file | optional |
| WAT-F19 | P1 | M | **Show less at once.** **Today:** one thing to watch now, then only the sections that have something. Out now, Upcoming, Updates and the calendar each show a heading today when empty. The calendar folds to this week. **Library:** one row for the list and search, with type and sort inside Filters. **Diary:** "Edit date" moves inside the opened entry, and older weeks fold | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| WAT-F21 | P2 | M | **Everything named opens.** Genre, status, shelf and service on a title open the Library filtered to them; a title in Stats, Year in review or a person's list opens that title; a series name opens that franchise, not the list of all; a person gets an address, so Back returns to them | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction). The Library filters and `?title=` exist; a person and a franchise need an address |
| WAT-F24 | P2 | M | **Personalised trends.** Give timely, well-matched new releases and weekly trends a chance to rank higher. | Reuse the existing weekly and last-30-days feeds and the separate film and series scores. WAT-F6 can add availability where already known. Weekly popularity alone cannot show how fast a title is rising. |
| WAT-F25 | P2 | S | **Explain a suggestion.** Show the strongest reason in the open title, including a matching favourite, genre or person when supported by the data. | Reuse the existing reason on each card and the scoring evidence from WAT-F24. Pair with WAT-F21 for opening a named title, person or genre and WAT-F19 for keeping detail off the grid. |
| WAT-F26 | P2 | S | **Check signed-in Library loading.** Look for calendar retries and compare TV request timing with navigation before changing the packed view. | The [local comparison](../../performance/dev-loading-baseline.md#corrected-browser-comparison) found that a healthy calendar listing let TV, Travel and Inventory preload. A refused listing delayed all three. Keep retry scheduling in SIT-F31. Preserve counts, fallback and offline replay. |

## Cleanups

| ID | Size | What |
|---|---|---|
| WAT-C2 | S | One copy of the favourite rules (`WatchlistDetailDialog.tsx`, `watchlist-shelves.ts`) and of "today as a local day" (five copies) |
| WAT-C3 | M | Split `watchlist-cron-sync/index.ts` (2,323 lines) and `WatchlistContext.tsx` (1,131) |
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
  interested, skipped titles eligible again after 90 days, the taste line from the whole library, the
  Rate what you've watched queue. Diary, Franchises, the import review, the Paused label, the Mark as watched
  date menu, and the IMDb, Rotten Tomatoes and Metacritic scores.
- **A real Trakt export.** The importer was written against the documented shape. `last_watched_at` is the
  latest play, not the first: confirm before trusting dates on films watched twice.
- **The eleven fixes, signed in on a phone:** an edit made during a library refresh, marking a season still
  airing "watched so far", a date changed in the Diary, and watch dates after Resync. Also a real failed
  episode-group call from TMDB.
- **Parting a real joined show, and joining one that has its own entry, signed in.** Tested with invented data only.
- **The platform switches on a real phone.**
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
