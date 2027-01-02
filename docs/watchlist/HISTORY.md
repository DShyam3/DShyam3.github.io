# Watchlist history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

**Favourite categories: derived from stored facts, not frozen at write time —
2026-09-12.**

The favourites grid grouped by a `category` string written once, on insert,
from a ternary over TMDB's `original_language`. Two things were wrong with it,
and only one was the visible bug.

The visible one: `ko` fell through to `Others`, so every Korean title sat in
the catch-all, and `ja` mapped straight to `Anime`, which is wrong for every
Japanese live-action drama ever added. The fix for that alone is a one-line
`case`, and it was the wrong fix.

The real one: a value derived at write time cannot improve when the rule does.
Adding a `case 'ko'` would have corrected the next Korean title added and left
every existing row where it was, because nothing recomputes a string that was
already stored. The same argument that keeps arithmetic in the codebase rather
than in a model applies to a grouping: if it is derivable, derive it, and store
what it derives from.

So `favourites` gained `original_language`, `origin_country` and `genre_ids`
(migration `20260912120000`), and `src/features/watchlist/favourite-category.ts`
derives the bucket on read. `Anime` now requires the Animation genre *and*
Japan, which is what separates an anime from a Japanese live-action drama —
a distinction the language-only mapping could not make at all.

What TMDB does not provide is the buckets themselves. It has no "K-Drama",
"Bollywood" or "Anime" genre; those are this project's editorial choice and
always were. What changed is that the choice is now a tested rule over stored
facts rather than a ternary over one field, which is why `Bollywood` can mean
Hindi-language rather than Indian-origin and say so.

The derivation returns **null** rather than `Others` when the facts are too
thin to decide, and the caller falls back to the row's stored string. This is
the load-bearing part and it took a review to get right. `original_language`
is the only fact that can produce `Hollywood` or `Bollywood`, so a row
carrying country and genre but no language must not derive a confident
`Others` — it would overrule a stored `Hollywood` that was correct. `Others`
therefore means "a known language matching no bucket", never "some facts, no
match". Absent that distinction the migration would have silently reclassified
rows it had no basis to touch.

The same distinction decides when a row is finished syncing: the backfill
writes `[]`, not null, for an array TMDB had nothing for. Null means never
fetched. Without that there is no value the sync can write to mark such a row
done, so it would be re-fetched on every run forever and, since the list keeps
query order, permanently occupy the head of the capped batch and starve every
row behind it.

### 8.A-C Watchlist News — three decisions closed

**The news page is the watchlist's front door, and the unit is the show, not the
episode — 2026-09-13.**

The first build of the watchlist home listed episodes, and a show that dropped
three in a week filled three rows with near-identical text. The insight was that
the unit of action is the show: one card per show, with a poster, a title, and a
sentence that folds the count and the latest episode into a clause. "3 new
episodes, latest S1E5 on 13 Sep" is more useful than three identical rows saying
when each one aired. More structurally, opening the watchlist should answer
"what do I watch now" before "what do I own", so the News view became the
default at `/watchlist` and the grid became a named sibling at `/watchlist/library`.

**Platform changes and status transitions are history, recorded by a trigger into
`watchlist_events` — 2026-09-13.**

The News page includes a Platform changes section (shows that moved between
streaming services). A show's `platform` column is a single value the sync
overwrites; a single column cannot carry a change, so detecting it in TypeScript
would mean duplicating the logic a second time in the sync function (per README
line 101: "The duplication is deliberate"). The solution is the same one that
puts the `watched_at` timestamp elsewhere: a trigger on `tv_shows` and `movies`
that records changes into `watchlist_events` as they happen. That table is 8.D's
change feed arriving early, with the watchlist as the first consumer.

Two facts make the trigger safe: a trigger runs once, at the exact moment the
change is committed, so `new.platform` is the value actually written. And every
row carries `occurred_at = now()` at commit time, which is fixed per transaction.
A later data migration (20260913) that needs to reconcile synced rows with the
trigger's recorded history can do so by comparing `created_at` on the trigger row
against the change in the source — because `created_at` on the watchlist tables is
also `now()` at insert time, and will not have changed since.

**When applied migrations are rewritten, reconcile with a data migration, not
by re-running the applied file — 2026-09-12.**

Schema versioning diverges when a migration file is edited after it has been
applied to production. `20260912090000_watchlist_created_at` added `created_at`
columns with a default and an explicit backfill. A later discovery showed the
backfill was wrong for what the timestamp represents: new columns added to an
existing table are backfilled by Postgres even when nullable and even when the
file says bare `ADD COLUMN` and adds the default in a second statement. The
result was that all 676 seasons and 7,896 episodes got stamped with the
migration's exact timestamp, making the news feed believe they all arrived on
the same day.

The fix was a second migration (`20260913090000_watchlist_created_at_unbackfill`)
that nulled that timestamp, instead of editing the first file after it was
applied. Editing would have looked safe — the second state is the desired one.
But `supabase migration list` would have shown no record of the change, the
applied hash on the server would not have matched the file hash on any later
deployment, and the next person opening the repo would find local schema and
remote schema disagreeing. Writing a new migration preserves the history of both
the mistake and its remedy, so the database and the repo agree on what happened.

**A season or episode is an announcement only if it appears more than an hour
after its show was first tracked — 2026-09-14.**

When a show is added to the watchlist, the TMDB sync inserts its entire back
catalogue in one batch, which the announcements feed reads as news. Two shows
added on 2026-09-13 read as 4 seasons and 54 episodes of "announcements" until
the feed's rule was changed; the sync itself was not. A show's first-seen time is
the earliest `created_at` among its seasons (`tv_shows` has no such column), and a
show with any season whose `created_at` is NULL predates tracking altogether. A
row counts only if it appears more than one hour after that first-seen time —
long enough to absorb one add or sync batch, short enough that a season TMDB
gains later is still news. Exactly one hour does not count.

**Finished means shows only, because films record no watched state.** The
`movies` table has no `watched` or `status` column, so "hide what I have
finished" is applied to TV alone: a season is finished when every episode
released so far is watched, and a show is caught up when its latest released
episode is. Films stay visible until a watched state is stored for them; no
heuristic stands in for one.

**A title appears once, in priority order Watch Next, Out Now, Updates.** The
same show was surfacing in all three at once. The exclusion sets are built from
the rows actually rendered, not re-derived. Platform and status changes are
exempt, because they are different news about the same title.

**One week/month switch, pointing both ways.** Upcoming and Updates share a
single page-level choice: this week covers today through seven days ahead for
Upcoming and today back to seven days ago for Updates, both ends inclusive, so
the same word means the same span in each direction. Out Now stays fixed at a
week, because it answers "what is new right now" rather than a range the
reader browses.

**Card walls on tablets size to width, not screen height — 2026-09-15.**

Before this, the shared `CardGrid` component sized cards on tablets (768–1279px)
the same way as desktops: fit-to-screen-height, so whole rows fill the viewport.
On an iPad mini in portrait (768×1024) this gave 115px cards with 5 columns; in
landscape (1024×768) it gave one row of ~210px cards. The width-only sizing rule
now applies to tablets as well as phones: cards are kept at 150–180px wide with
columns filling the available width. The same iPad in portrait now shows 4 columns
at 177px; in landscape, 6 columns at 156px. Laptops and desktops (1280px and wider)
keep fit-to-screen-height: 10 columns at 121px on a 1440×900 display. On a
tablet the whole-rows sum had no good answer in either orientation, so the fit
now starts at 1280px (`FIT_TO_SLICE` in CardGrid.tsx) — and only with a fine
pointer, because width cannot tell a big tablet from a laptop: an iPad Pro 13
on its side (1366px) fitted ten 115px cards across. A touch screen with no
mouse sizes on width at any width, the card growing with it up to 13rem.


**One width-driven layout contract, with explicit distance viewing — 2026-09-21.**

The tablet-only exception above is superseded: shared card grids now size by
available width on laptops and desktops too. Fitting whole rows to viewport
height made cards smaller on short windows and introduced different reading
sizes for otherwise similar devices. Stable base type, bounded content widths
and wrapping controls now carry one layout across brands and orientations.
Touch affordances follow pointer capability rather than a tablet-width guess.

TV mode is chosen in the menu and persisted, rather than inferred from pixel
resolution: a 4K desk monitor and a television viewed across a room need different
scales. The mode increases type and controls and adds spatial focus navigation.
This implementation is local; physical devices and actual TV remotes still need
validation.


**Keep show context beside episode browsing — 2026-09-21.**

Series details now give the episode rail its own scroll area, so browsing a long
season does not move the poster and show information out of view. Tablet layouts
stack the rail below that context; larger layouts place it alongside. Long show
information remains independently scrollable to avoid clipping. Episode names
are always visible, removing the extra reveal action. The earlier hidden-title
behavior is superseded.

**Weekly schedule and episode progression use the rows already in the tree — 2026-09-21.**

Scheduling continues to use the existing `weekly_schedule` day rows. When a
title is added from News, its release weekday is the sensible default while
the admin can still choose another weekly day. Episode progression is derived
deterministically from each episode's `release_date` and watched rows: the
next unwatched released episode is actionable, while future episodes remain
unreleased and unavailable until their release date.

**News scheduling supports weekly and one-off release dates — 2026-09-21.**

The schedule dialog offers an automatic weekly release-day mode and a one-off
calendar date. TV shows default to weekly on their release weekday; films
default to their specific release date. The `schedule_mode` and
`schedule_date` migration adds this distinction to the existing schedule rows.
The migration is prepared locally but has not been applied to the database.

#### 8.K Server-side watchlist sync and per-function spam protection — 2026-09-22

**The watchlist sync runs only server-side.** The browser kept its own copy of
the sync in `WatchlistContext.tsx`, deliberately duplicated with
`watchlist-cron-sync` because Deno cannot import from `src/`. The browser copy
called TMDB through `tmdb-proxy`, which allows 60 requests a minute per IP. A
full sync of the library (1,167 titles when this closed) makes one call per title
plus one per recent season, so a manual run failed most titles every time; the
nightly cron, calling TMDB directly, finished in about a minute. The Sync
buttons now call the function with the admin's session, and the browser copy
and its tests are deleted. That also retires the standing hazard of keeping two
copies of the rules in step.

**Limits are enforced by the function, not the button.** A disabled button
stops a double click, not a second tab, a reload or a script. Each function
that spends a third-party call refuses excess with 429 and `retry_after`, and
keeps its state in `rate_limits`, the service-role-only table `tmdb-proxy`
already counted in, so no schema was added. Scheduled service-role runs are
exempt.

**Sliding cooldowns for the syncs, fixed windows elsewhere.** `check_rate_limit`
counts per clock-aligned window. For a sync, "one per ten minutes" has to mean
ten minutes after the last run; a fixed window lets two runs through a second
apart across a boundary. `_shared/cooldown.ts` inserts one row per claim, then
looks for any other claim in the window: if there is one, it deletes its own
row and refuses. Two racing claims both refuse and retry shortly, so a race
costs a retry, never a second run. Per-minute caps (single-title resync, logo
cache) keep the fixed window, where boundary bursts do not matter.

### Watchlist calendar — retain the weekday while caught up

**Finite episode plans keep the saved preference dormant — 2026-09-24.**
A weekly schedule is a preferred watching day, not permission to repeat a title
forever. The calendar projects remaining known episodes one per saved weekday,
respecting release dates, and hides the plan when there are none left. It keeps
the schedule row so a later announced season can resume on the chosen weekday;
catching up does not delete the owner's preference. Unknown dates remain TBC
instead of implying an indefinite release schedule. This is a local projection
over existing rows and needs no new migration.

### Watchlist trigger — SECURITY DEFINER closes the direct-insert path — 2026-09-29

**`log_watchlist_event()` is now SECURITY DEFINER, not SECURITY INVOKER.**

The trigger is meant to be the only writer of `watchlist_events`. Originally it
was INVOKER because the argument relied on RLS — `watchlist_events` carried an
"Admin insert" policy and `authenticated` held INSERT. That is a direct-insert
path: any admin in an authenticated session could write arbitrary rows into a
table that should only the trigger can write. The `entity_id` column has no
foreign key because the trigger is the integrity boundary, not the schema.

As SECURITY DEFINER, the trigger writes as its owner (postgres), which owns the
table and is exempt from RLS (the table does not carry `FORCE ROW LEVEL
SECURITY`), so the caller no longer needs INSERT. The "Admin insert" policy and
the `authenticated` INSERT grant were both dropped. `search_path` is pinned to
empty with every name in the body schema-qualified, so no function planted in
the public schema could run as postgres through the name resolution. EXECUTE is
revoked from PUBLIC, anon and authenticated; firing a trigger does not check
EXECUTE on its function (only `CREATE TRIGGER` does), so the revoke cannot stop
the triggers on `tv_shows` and `movies`, and service_role keeps its default
grant. The body is unchanged. Closure: migration `20260929202643`.

### Films get no watched state — owner decision — 2026-09-29

**`movies` has no `watched` column, and the News page keeps listing films after
they have been watched.**

The watchlist tracks which shows you are watching and what you should see next.
Films are one-time events, and the owner decided there is no value in recording
that you have watched them — you see them once and move on, and the listing is
as much a history of what you have seen as forward guidance. Closing the Phase 8
item `8.I #5` ("Store a watched state for films") means the column does not get
added; the News page keeps showing films after watch without being able to
filter them out the way it filters TV shows. Closure: moved from `8.I` to `8.J`
in the plan.

### Watchlist nightly sync sharded across three parts — 2026-10-06

**watchlist-cron-sync edge function now accepts shard/shards POST body keys;
pg_cron jobs post three calls at 06:00, 06:10, 06:20 UTC; sync_log gained
nullable shard and shard_count columns (CHECK both null or coherent).**

The function ran ~1.7–2.0 s for the whole library (~1,180 titles), hitting
the 2 s edge-function CPU limit and being killed (reason CPUTime) on 29 Sep
and 2, 4, 5 Oct before writing its sync_log row. The history panel showed "MISSED
— No execution recorded" although pg_cron had fired. Splitting the run into
three parts via ID sharding (id % 3) cuts the TMDB work per invocation to a
third; every part still reads the whole library, so the per-part CPU is
unmeasured until the first three-part night. The decision
prioritised per-part log rows over one row per day because a part killed for
CPU writes nothing, hiding behind its siblings; the history panel now labels
rows "part n/3" and counts a day complete only when every part logged (or a
whole-library row exists from the Sync button). The oldest day fetched is not
part-checked because the 20-row load can cut it mid-day. The function rejects
any body key outside category/id/shard/shards or an unparseable body (400 error),
preventing a typo from becoming a full run. Closure: `watchlist-cron-sync`
edge function, migration 20261006090000, `src/features/watchlist/sync-logic.ts`

#### 7.P2 Watchlist pagination — 2026-10-07

**The decision:** reads whose row count grows with the library, with no date window or explicit cap, are paged; windowed and capped reads stay single.

Pagination was first built for the ledger (finance_transactions, 3,770 rows, ordered by date+id with count 'exact'). This decision closes whether to apply the same pattern to watchlist queries. `movies` was 889 rows, read in one request ordered by title: about 110 rows from silently losing the end of the alphabet. Pagination is cheap on plain tables. Seven reads now page: `movies`, `tv_shows` and `favourites` in the library load; upcoming episodes, upcoming movies, every season of the shows behind recent announcements, and premiere-season episodes for a set of shows. Deliberately kept single: date-windowed reads (recent episodes 86 rows, recent movies, watchlist_events 82), the two announcement reads (already capped at 1,000 with a failed flag), `.limit(1)` reads, weekly_schedule (1 row), and the `watchlist_up_next` view (268 rows, one per show; count 'exact' would compute it twice per load). Closure: `src/features/watchlist/WatchlistContext.tsx`, `src/features/watchlist/useWatchlistNews.ts`, shared `src/integrations/supabase/select-all-pages.ts` (EPISODE_EMBED gained `id`). Proven live 2026-10-07 by curl: an unpaged premiere read over six real shows returned 1,000 of 1,254 rows; the paged read's count honoured the `!inner` filter (0-999/1254, 1000-1253/1254).
and `SyncDetailDialog.tsx`.

### Library shelves by status; News split into Following and Discover — 2026-11-17

Status is the primary axis of the Library, and type (films or series) is a
filter that applies to every shelf, not a tab of its own. "Caught up" is not
"Watched": a running series with every aired episode watched sits on Up to date
and returns to Watching by itself when the next episode airs, because its shelf
is computed from air dates; Finished holds only watched films and series that
ended and were watched to the end. News has two tabs, Following and Discover,
with no blended "For you" feed, because one list that mixed the owner's releases
with suggestions answered two questions at once and buried both. This supersedes
the 2026-09-29 decision that films get no watched state: films now carry a
watched flag, set by Mark as watched or by Seen it.

Closure: `src/features/watchlist/library-state.ts` (`libraryShelf`) and
`src/features/watchlist/discovery.ts`, shown in `src/pages/WatchlistNews.tsx`.

## Personal ratings in their own owner-only table — 2026-11-18

Scores moved off the public `movies`, `tv_shows`, `tv_show_seasons` and
`tv_show_episodes` rows into `watchlist_ratings`, readable only through
`(SELECT public.is_admin())` policies. The alternative, column privileges
(revoke table SELECT from anon, grant every column but the score), keeps one
table but turns every future column on four tables into a grant someone must
remember, and breaks any anonymous `select('*')`; the credits columns landing
the same day would have been the first casualty. A separate table makes
privacy the default for anything rating-shaped. The library read stays public
and never carries scores; the owner's session lays them on from their own
query, so they never enter the shared library cache either.


## Ratings are public, read-only to visitors — 2026-11-18

Reverses the owner-only decision in "Personal ratings in their own owner-only
table", the same day. The owner wants the comparison visible: a title's
rating sits beside TMDB's average, and the year in review's top-rated films
and seasons show to everyone. The scores are opinions about public titles,
not personal data, so there is no reason to hold them back from visitors.
Writes stay admin-only: `watchlist_ratings` gets an open SELECT, and its
INSERT, UPDATE and DELETE keep `(SELECT public.is_admin())`. The scale is
unchanged, main's 0.5–10 in 0.5 steps.

## TMDB's average is the comparison — 2026-11-18

Rotten Tomatoes and Metacritic have no public API, so the watchlist shows
TMDB's user average beside the owner's rating. It is an average of TMDB's
users, not critics, so it is labelled that way and shown with its vote count.
Under 50 votes reads "few votes". Nothing shows until the nightly sync has
stored votes, rather than a placeholder.

## "When watched" goes through set_watched — 2026-11-18

The `movies` and `tv_show_episodes` triggers stamp `now()` whenever watched
flips, so a plain UPDATE cannot store a chosen date. The `set_watched` RPC
takes a `when`, and any value other than now goes through it. Date-only values
are stored at local noon, so a day does not shift across midnight in another
timezone. A future date is refused. An unaired episode gets null, because no
air date means no honest date. "Date unknown" stores watched with a null
`watched_at`, as 8.B requires: watched, date unknown, excluded from anything
time-bucketed.

## Paused is a fourth library state, series only — 2026-11-18

Paused is added to main's `library_state` values (active, paused, hidden,
stopped) rather than a separate tracking column, because the states already
answer the one question the column would have asked. Only series can be paused;
films have nothing to resume. A paused series leaves Your Week and keeps its
shelf. It stays in News, unlike Stopped watching and Hidden, which leave it.

## Import keeps the earlier date and never overwrites a rating — 2026-11-18

The same film is often logged on several services, and the earliest watch is
the first time it was seen, so an existing earlier date is kept. An existing
rating is the owner's own, so a re-import never overwrites it. New titles
default to unticked: a file should not add a library's worth of titles without
review. The import is a one-time file read. A live Trakt or Simkl integration
stays unbuilt (8.J stands); the file is reviewed before anything is saved.

## Diary public, with a season cascade guard — 2026-11-18

Diary and year in review are public because watch dates were already public
data on the library rows, and the scores are public under the reversal above.
The owner alone edits dates and runs the import.

The season trigger `update_episodes_watched_status` cascades a season's watched
flag to its episodes. When the UPDATE came from an episode trigger
(`pg_trigger_depth() > 1`), it returns without cascading. Before the guard,
unmarking one episode of a fully watched season, or a newly synced episode
joining one, unmarked the whole season and wiped its watch dates. The fix is
migration `20261118190243_watchlist_tracking`; it is not applied yet.

## OMDb replaces TMDB's average — 2026-11-18

Reverses "TMDB's average is the comparison" above, the same day and before
anything shipped. The owner judged TMDB's user average not useful: few people
vote there, so the figure is thin for anything outside the most popular
titles. The scores now come from OMDb, one lookup per title by IMDb id: IMDb's
weighted user rating and vote count, Rotten Tomatoes' Tomatometer and
Metacritic's critic score. OMDb is an unofficial aggregator, chosen because
Rotten Tomatoes and Metacritic publish no API; IMDb's own daily data files were
the alternative, official but IMDb-only and a large daily download. The key
(`OMDB_API_KEY`) is an Edge Function secret, never in the client, and the free
tier's 1,000 requests a day sets the budget: at most 300 lookups per nightly
part, oldest `scores_checked_at` first, refreshed weekly. The TMDB vote columns
were removed from the unapplied migration rather than added and dropped.
Seasons have no outside score.

### Library categories derive from TMDB facts — 2026-11-18

The Library uses TMDB's genre IDs, original language and origin country as facts and computes category memberships from reusable rules. A title can be Cartoon, Action and Sci-Fi at once without copied title records. Media type stays the film/series filter, watch progress stays the status shelf, and Favourites retains its older grouping. OMDb offers less structured category data for this library, while TMDB is already its source for title details and nightly updates. Anime and K-Drama (TV) are project rules over TMDB facts, not TMDB genre names. Missing origin facts do not become a guessed category; sync can fill them later. The new facts columns are nullable, and reads and writes tolerate the old schema while the migration is pending.

Closure: `src/features/watchlist/library-categories.ts`, `library-query.ts`, `useTMDB.ts`, `watchlist-cron-sync/index.ts`, and `supabase/migrations/20261118201834_watchlist_tmdb_categories.sql`. The migration is applied to hosted and `watchlist-cron-sync` v20 is deployed.

### Upcoming holds every dated wait; Up to date keeps the open-ended one — 2026-11-18

Amends "Library shelves by status; News split into Following and Discover" above. Up to date read "S3 in 2d" as upcoming, and the owner asked for the shelf that shows what is coming up to be easier to see ("This would be easier to actually see what is coming up"). So Upcoming now means waiting on a known date, whether or not the series was started: a title not out yet, or a series already caught up on whose next episode or season has a date. Up to date keeps its name and holds only the open-ended wait, a running series with no next date known. A series moves to Upcoming when its date appears, and to Watching when the episode airs. Discover's "Because you're waiting for X" seed stays saved titles not out yet: the owner chose new titles only, so a series with a dated return does not seed suggestions.

Closure: `src/features/watchlist/library-state.ts` (`libraryShelf`, `nextRelease`, `countdownRelease`).

### Grouped film collections and TV spin-offs in Discover and Franchises — 2026-11-18

Discover previously mixed sequels, trilogies and spin-offs from franchises already in the library into the flat `YOU MIGHT LIKE` grid alongside genuinely new titles. Splitting "have you already watched the rest of what you started?" from "discover new" needs no AI model and no hardcoded franchise lists: film trilogies and series come from TMDB's `belongs_to_collection` (`movies.collection_id` and `collection/{id}`), while connected TV spin-offs (such as *The Big Bang Theory* → *Young Sheldon* → *Georgie & Mandy's First Marriage*) come from Wikidata's `P2512` (*spin-off*) edges keyed by TMDB TV ID (`P4983`), queried server-side through `tmdb-proxy` (`endpoint=wikidata/tv-spinoffs`) so the browser CSP `connect-src` stays unchanged and rate limiting still applies. Connected components of spin-off edges are grouped deterministically in release order (`tvFranchisesFromLinks`), excluding same-title international remakes unless Wikidata names a shared franchise (`P8345`). Incomplete film collections and TV spin-off universes appear under `HAVE YOU ALREADY WATCHED?` on Discover (and on `/watchlist/franchises`, where they can be saved as viewing orders), with `Add to library`, `Seen it` (using `WatchedWhenMenu` so back-catalogue watches do not stamp today by default) and `Not interested`, and their entries are excluded from `YOU MIGHT LIKE` so the grid stays for discovering new titles.

Closure: `supabase/functions/tmdb-proxy/index.ts` (deployed v17), `src/features/watchlist/franchise.ts` (`tvFranchisesFromLinks`), `src/features/watchlist/useDiscovery.ts`, `src/features/watchlist/components/DiscoverySection.tsx`, and `src/pages/WatchlistFranchises.tsx`.

### Watching holds mid-season and kept-up series; season gaps go to To watch — 2026-11-19

Watching held every started series, so a show that had finished a season and was waiting on the next one sat on Watching with nothing to watch. The owner's rule: Watching is what is being watched now, a couple of episodes into a season. So Watching holds a series part-way through a season (a watched episode and an aired one still to watch), and a weekly show kept up with as it airs (every aired episode of a started season watched, the next one due within two weeks, earlier seasons skipped or not). A longer wait is a break, not watching now: the series is caught up and its next episode sits on Upcoming. A title ticked before its local air date counts as kept up with, not as between seasons. A started series at a season boundary, or with only some seasons ticked, goes to `To watch`, and its pill says where it picks up: `S5 next`, the first season after the last one watched that has aired episodes left. Films are unaffected. The owner's words: "should only be what I am currently watching like already started couple episodes in a season"; a series that finished a season with the next one out goes to "To watch"; a weekly show you're caught up on with a dated next episode is "Watching"; the moved shows' pill reads "S5 next".

Discover's "Because you're watching X" seed keeps the broad meaning: any started series with episodes in play, mid-season, kept up with, or between seasons. Narrowing it to the Watching shelf would have cut the seeds from about 22 to 2 (the owner's count on the live data, not re-run here). The owner chose "Any started show".

The pill text is now the pure, tested `statusLabel`, which the shelf rule shares, so a card's pill and its shelf cannot disagree. The shelf hints say what each shelf holds.

Closure: `src/features/watchlist/library-state.ts` (`libraryStatus`, `nextSeasonToWatch`, `statusLabel`).

### Discover ranks collections by add order, and its request budget is fixed — 2026-11-20

`HAVE YOU ALREADY WATCHED?` ranked franchise cards by latest activity, which meant `created_at` on the library rows. The library fills `created_at` from the release date (`library-query.ts`), and `movies` and `tv_shows` have no add-time column, so that sort was in effect ordering by release year. A live SQL check put Hangover 4th and Harry Potter 16th of 201 collections by add order. The order now uses the newest library row id in each franchise, which is the add order. Film and series ids come from separate tables and are not comparable, so films and series take turns, film first, and each media type is sorted on its own. Release and watch dates do not count. The known limit: marking an existing to-watch film watched does not move its franchise up. Fixing that needs a last-touched column and a migration, which is not done.

The request budget is also a decision. `tmdb-proxy` allows 60 calls a minute per IP. Discover spends a fixed amount per visit: opening costs 25 calls, and automatic top-ups add at most 26, once per visit. The counters do not re-arm, so a visit cannot keep fetching. Only a 429 from `getMovieDetails` is retried (at 5s, 20s and 40s). The watch-history import opts out, because it waits on its own. A rate-limited collection or spin-off lookup now throws rather than caching an empty result, so the limit is never stored as an answer.

Closure: `src/features/watchlist/franchise.ts` (`orderByNewestAdded`), `src/features/watchlist/useDiscovery.ts`, `src/features/watchlist/tmdb-retry.test.ts`. Not browser-verified; not deployed.

### Film universes come from Wikidata P179 through a fixed registry — 2026-11-20

TMDB groups films by collection only, so the Marvel Cinematic Universe showed as an Avengers and an Iron Man collection, and neither was complete once each was seen. A universe needs a source that names its members, and Wikidata's "part of the series" (`P179`) does: each film points at the universe, with its TMDB id as `P4947`. The first attempt used `wdt:P179` alone and missed most films. Iron Man (`Q192724`) carries P179 at preferred rank, while the other films sit at normal rank, so the query reads every non-deprecated statement (`p:P179/ps:P179`). `P8345` (media franchise) was the other option and was rejected: for the MCU it holds only shorts and TV specials. Wikidata's English labels are often missing for films, so titles, posters and dates come from TMDB.

The universe is a server-side registry in `tmdb-proxy` (MCU = `Q642878`), and the endpoint takes no id from the caller. A caller-named id would make the proxy an open Wikidata query, and a row per universe keeps the endpoint shape fixed; adding a universe is one row. Keyword discovery on TMDB was the alternative and was not used. The lookup fans out to about 45 TMDB calls, so it has its own limit of six calls per ten minutes per caller, and it throws rather than caching an empty or failed answer.

Closure: `supabase/functions/tmdb-proxy/index.ts` (`wikidata/film-universes`), `src/features/watchlist/franchise.ts` (`filmUniversesFromMembers`, `collectionsInsideUniverses`), `src/features/watchlist/useDiscovery.ts`. Committed as `30e0a877` on `claude/sleepy-solomon-a6e0fc`, not pushed; `tmdb-proxy` not deployed. The SPARQL was checked live with curl on 2026-11-20 (45 TMDB ids, 42 dated); the endpoint has not run end to end.

### Discover orders collections by an owner-activity stamp, not row id — 2026-11-20

The 2026-11-20 entry above ranks `HAVE YOU ALREADY WATCHED?` by the newest library row id. Row id was the only add signal, and it cannot say when a title was last touched: `created_at` on a library item is its release date. Marking an old film watched did not move its collection. A watched_at-based recent tier was tried and dropped, because one bulk logging session put 40 collections in it.

The order now uses `last_activity_at` on `movies` and `tv_shows`, set by database triggers on owner actions only: adding a title; marking a film watched or unwatched, or changing its watch date; changing Library visibility (`library_state`, any value); and marking an episode, or a season through the existing cascade, watched, unwatched or re-dated, which stamps its show. Series are stamped from their episodes because `tv_shows` has no watched columns. Watchlist-cron-sync writes never move it: the triggers name the columns they watch, and an `IS DISTINCT FROM` check stops a no-op write from stamping.

Collections with any touched title rank first, latest first, films and series together. Existing rows stay NULL with no backfill. Every stamp postdates every untouched add, so untouched collections rank after touched ones by row id, films and series taking turns, which is the old order. Until the migration is applied, every collection is untouched and the order is unchanged.

Known and open: hiding a title or marking it Stopped watching also stamps it, and a history import stamps every imported title with one `now()`, so imported collections rise together. Both are open in `REHAUL_PLAN.md`.

Status: the migration is applied to hosted (`yvtiybyuifkiwyrnjebe`, 2026-11-21) and the code is on main as `36324d8d`, deployed by Pages run `44899327331`. Read-only check: both columns, the three triggers, and 0 of 1,227 films and 0 of 423 series stamped, as designed. Not verified: the owner's own order on live. The visitor check saw the copy and the library read, but no cards rendered.

### Discover's activity stamp: hides count, and an import is one moment — 2026-11-21

The 2026-11-20 entry above left two questions open. Both are now closed, and the code stands as built. Hiding a title or marking it Stopped watching stamps `last_activity_at` and raises its collection in Discover, like any other Library visibility change. It is an owner action on that franchise, and the rule stays one rule ("any owner action") rather than a list of exceptions. A history import (`import_watch_history`) gives every imported title the same timestamp, the transaction's `now()`, so imported collections rise together and tie, broken by name. The import is one owner action at one moment. Each title's historical watch date stays in `watched_at`; `last_activity_at` records when the owner acted, not when they watched.

No code change. This closes the "Known and open" paragraph of the 2026-11-20 entry above.

### The sync keeps anything watched or rated — 2026-11-21

`watchlist-cron-sync` deletes a season or episode only when nothing of the owner's is on it. Every season delete (TMDB dropped it, emptied it, or it is a stale Season 0 special) and every episode delete (TMDB dropped it, or blanked its air date) is checked against `watched` and `watchlist_ratings` at delete time, and an episode delete also filters out watched rows in the same statement. A kept episode stays and still counts in progress totals, since the owner's watch state and rating are on it. A watched duplicate Season 0 stays.

The reason is the cascade. Deleting a season or episode removes its watch state and its ratings (`watchlist_ratings` cascades on both), and the sync cannot put those back, while it can always restore the TMDB rows. So the sync keeps owner data over TMDB's list, and accepts the cost: progress totals can include an episode TMDB no longer lists, and a duplicate special can stay. A short read keeps everything; a failed read fails the title.

Known and open: the season delete is not atomic. Something watched or rated between the read and the delete can still cascade away; closing that needs a SQL function, and is not done.

Closure: `supabase/functions/_shared/owner-data.ts`, `supabase/functions/watchlist-cron-sync/index.ts`. Committed as `1f63bea1` on the feature branch, not pushed or deployed.

### Discover collection walk: nightly parts cache over a batch proxy endpoint — 2026-11-22

The walk asked tmdb-proxy once per film collection in the library, paced: about nine minutes for a fresh visitor, 218 calls. A batch endpoint was rejected. tmdb-proxy's limiter (`check_rate_limit`) adds 1 per call; a batch call counted once would let one visitor, or a loop of curl calls, spend 20 times today's per-visitor TMDB ceiling. Counted per id, it still caps at 60 ids a minute, so 218 takes over four minutes. Weighted counting needed a migration anyway. Either way every fresh visitor would still cost 218 TMDB calls.

The cron already fetched every collection nightly for its own sync. Storing what it fetched costs one upsert per collection, and a visitor costs 0 TMDB calls. Table `watchlist_collection_parts` is public read; writes are for the service role only.

A row holds exactly what the walk reads, normalised the same way the walk normalises TMDB's response. Anything a row cannot repeat exactly (the same part id twice, a date that is not a calendar date, a title over 300 characters) is not stored, so the walk asks TMDB for that collection. A vitest runs the cron's row builder through the walk's reader. Live check: 218 of 218 collections gave identical entries from the table and from TMDB.

Rows are used for 48 hours, which allows one missed nightly run and no more. A collection with no fresh rows goes to tmdb-proxy as before, and if the read fails, every collection does.

The walk still waits for the Wikidata TV spin-off lookup in All. How many film groups the walk needs depends on the spin-off groups, and walking on without them would change which cards show.

### Discover answers: Skip is not Not interested — 2026-11-22

"Skip these" (formerly "None of these") says no to a page of suggestions, not to having seen them. It hides a title from Coming soon and You might like for 90 days, and never from Have you already watched?. Not interested hides a title across Discover and dims it on Franchises.

Precedence: Not interested outranks a skip whenever either was given; otherwise the later answer wins. The client merge and a BEFORE UPDATE trigger (`tr_watchlist_dismissed_suggestions_keep_stronger`) apply the same rule, so a stale device cannot weaken an answer. The reviewer found the gap this closes: a later skip could silently downgrade a Not interested for every device.

Backfill from timestamps. Rows that share a `created_at` came from one statement (the bulk button, or a browser handover), so they are recorded as Skip. The exception is the earliest group, the first handover, which held per-title clicks, so it is kept as Not interested. A wrong skip is the costlier guess: it returns a title the owner had already refused, whereas a wrong Not interested only hides one that could have come back.

Liked and didn't like are not a new thumbs signal. They are the existing personal rating (0.5 to 10). The library already prompts "Watched, rate it?" and seeds read ratings, so a second control would split one answer across two places. There were no ratings at all on 2026-11-22.

Finding that set the order of the next step: of 79 collections in the parts cache on 2026-11-22, 7 released films were missing, and all 7 had been turned down one at a time. Step 1 alone therefore does not fill Have you already watched?; the whole-history step does.

Closure: `ec6881fa` on main, migration `20261122192738_watchlist_dismissal_reasons`. Live check was signed out only; the signed-in owner path is open in `STATE.md`.

### Wikidata lookups read from a nightly cache, keyed by the visitor's seed list — 2026-11-22

Discover's spin-offs and film universes each made a live `tmdb-proxy` call to Wikidata on every visit. A fresh walk waited 17.5s on one spin-off call. Each lookup now has a row in `watchlist_wikidata_cache` (jsonb results, `synced_at`, public read, service-role writes). `watchlist-cron-sync` fills both on the last nightly shard, and the browser reads a row only while it is under 48 hours old. The lookup code is one file, `supabase/functions/_shared/wikidata-lookups.ts`, run by both `tmdb-proxy` and the cron, so the two functions must be deployed together.

Three decisions:

1. **One row per lookup, keyed by the whole seed list, not one row per link.** The proxy's answer depends on the whole list: at most 400 seeds, siblings for only the first 15 franchises, posters for only the first 60 targets, and link order decides group names. A per-link cache cannot reproduce that answer. The browser therefore uses the spin-off row only for exactly the seed list it would have sent (signed-out visitors: TV shows not hidden or stopped, sorted). Any other list, including the signed-in owner's, goes to the proxy as before.
2. **The cache stores answers without sibling shows.** The sibling-franchise query (`747dd7e5`) hit its 8s timeout on about 15 of 16 live proxy calls, so visitors already received answers without siblings. Storing only complete answers would have left the table empty. The cron does require every TMDB poster and date lookup to have answered before it stores a spin-off answer, and a spin-off row for another seed list is deleted.
3. **Film universes in the same change.** One more row, and it also spares visitors that lookup's limit of 6 per 10 minutes at the proxy.

Closure: `f618f259` on `claude/tv-spinoff-links-cache`, not pushed. Migration `20261122195334`, applied to hosted and recorded at its file name's version. Live check was signed out, with the local dev and production builds reading the live backend; the live site's client half waits for the push.

### Discover's whole-history step: Not seen is its own answer, not a third reason — 2026-11-22

Likely seen now reads the whole watch history, not a recent window. Not seen is its own table, `watchlist_not_seen`, not a third reason beside Not interested and Skip. Whether you have seen a title and whether you want it suggested are independent questions. One row per title carrying both would let a later answer to one erase the other.

History is people, not years. Directors and leads of the most-watched films are looked up in TMDB by name. Only names are stored, so the lookup is an exact-name match, and no exact match means no person. Actor tiles use only the top three billed, credited roles, matching how `top_cast` is stored: the reviewer caught an uncredited cameo (Ted, Ryan Reynolds) getting a tile the first time round. An era source was dropped. 70% of watched films are 2005-2019, which the all-time most-voted pool already covers.

Likely seen and YOU MIGHT LIKE open together, so no title shows in one and then moves to the other (the reviewer's bug). People lookups get eight more seconds, then join the end of the list. Once a section is open it stays open for the week, for that sign-in and tab.

Closure: `fc16742f` on main, migration `20261122201711_watchlist_not_seen`. The signed-in owner path is open in `STATE.md`.

### Taste profile: two profiles, status weights, fixed with the first page — 2026-11-22

Rules over rows, not a model. A title's weight comes from the owner's rating when there is one: 8 or more is +3, 6 or more is +1.5, under 6 is −2. Without a rating it comes from library status: seen or part-seen is +1, To Watch +0.25, Stopped −1, Hidden 0. A favourite adds +2. Genre comes from the title's genre ids (series ids mapped onto film ids), decade from its year, and language from its original language. Each title's score is 0.6 genre, 0.2 decade and 0.2 language, each relative to the strongest of the same sign and clamped to ±1.

Saved counts a quarter of a watch. At 0.5, 1,021 saved films outweighed 379 watched films and named Drama and the 2020s as the taste. Films and series are separate profiles: series leaned Drama (283 of about 400), films leaned Comedy, Action and Adventure.

Weights read `libraryStatus`, not the shelf. The reviewer caught series between seasons or waiting on a return being weighted as backlog.

The profile is fixed with the first page and travels with the pages like the seeds, so it waits for ratings. The reviewer caught it freezing before ratings and re-picking on return.

Not interested and skips are not in the profile: they store no genres. That is the next plan item.

Closure: `fbe288dd` on main, live via `00527d91`. No migration.

### Discover answers carry their title's facts, so dislikes count — 2026-11-23

Not interested and skips now store the title's TMDB genre ids, original language and release year. The taste profile can then weigh what the owner turns down, not only what they like. Rules over rows, as before; no model scores anything.

Four decisions:

1. **A dislike is a share, scaled by how many there are.** A genre's dislike share is set against its like share, and the dislike side is multiplied by d / (d + 20). One answer after a reset is as large a share as hundreds, so without the scale a single Not interested would name its genre as avoided. At the owner's volume it counts almost fully.
2. **A title from this year or later does not count against its decade.** COMING SOON shows only the next six months, so turning those down says what was shown, not which decades are disliked. Genre and language still count.
3. **The library outranks an answer.** An answer on a title in the library or favourites is left out of the profile. The title's status, rating and favourite already say more.
4. **Facts describe the title, not the answer.** The table's trigger function (`watchlist_dismissed_suggestions_keep_stronger`) keeps the facts across later answers, so a writer without them, an old client or a franchise entry knowing only the year, never erases them. No genres is stored as null, never an empty list, so the backfill (rows whose facts are all null) cannot skip a row a client half-filled.

The 1,679 existing answers were filled from TMDB by `scripts/backfill-dismissal-facts.mjs`, which writes SQL and never writes to a database: 1,666 got genres, 13 only a language or year. A rerun after the deploy filled 15 more rows that the old live client wrote in between. Hosted now holds 1,694 answers, none without facts.

Closure: `8d8ca5fc` on main, migration `20261123135113_watchlist_dismissal_facts` applied to hosted on 2026-11-23. The SQL test `supabase/tests/watchlist_dismissal_facts.sql` passes against real migrations on scratch Postgres and fails against a no-op trigger. The signed-in owner check is still open in `STATE.md`.

### Wildcards: well-loved titles outside the usual genres, rationed on screen — 2026-11-23

YOU MIGHT LIKE is built from the owner's own titles, so a large library makes most of its suggestions already known. Wildcards are a separate source: well-loved titles from a genre the library does not usually watch, shown so the list can reach past its seeds. Rules over rows and TMDB facts; no model picks them.

Four decisions:

1. **Outside the usual is a fraction of the best-liked genre.** A genre is outside the usual when its taste value is under a quarter of the best-liked genre's, and the profile is not turned away from it (the same −0.02 threshold the summary's "away from" uses). A series genre that is two film genres (Action & Adventure, Sci-Fi & Fantasy) is usual if either half is, and avoided if either half is. Series-only genres (Reality, Talk, News, Soap) can be usual or avoided too, so the exclusions are written in every series genre id, not only the ones a wildcard can be drawn from.
2. **One turn per genre per visit, first page only.** Genres take turns page by page, least liked first, starting one further on each week. Each genre gets one turn per visit and asks for TMDB's first page only. Each call returns 20 titles and a page shows at most two wildcards, and some pools are tiny: measured live with the exclusions, one western series and six War & Politics series. A second page would often come back empty. An empty first page yields no wildcard that turn, and nothing walks further to find one.
3. **Well-loved means 7.5 or more, with enough votes.** The query is TMDB discover with the genre included and without the profile's three best-liked usual genres plus every avoided genre. The bar is a TMDB average of 7.5 or more, with at least 500 votes for films and 200 for series. Results are sorted by vote count, and wildcards keep TMDB's order rather than being ranked by fit, because fit would pick the titles nearest the usual genres. TMDB's without-genres leaves out a title with any listed genre; comma and pipe were verified live to behave the same. A wildcard tagged Western and Action is still mostly Action, which is why the usual genres are excluded and not just the requested one.
4. **Rationed against what is on screen, not what was ever shown.** One wildcard comes in for every five other titles on screen. Without a cap, a first browser check showed 8 of 14 tiles were wildcards. The count is of what is on screen, so answering tiles cannot let wildcards creep up: the reviewer reproduced a creep to 8 of 12 under the first rule, so the count was fixed to what is on screen. A title already on screen always stays, even one that came back as a wildcard after first showing as a seed's suggestion, so answering one tile never takes another away.

Two knock-on effects. Discover's share of tmdb-proxy's 60 calls a minute went from 40 to 42. The sections' first pages in All are 14 calls now, two of them wildcards, and pages keep at least 14 while the walk takes its 28, so the first page still goes at once. That leaves 18 a minute for the owner's own adds, Seen it and searches. Wildcard answers are recorded as `you_might_like`, so no answer source and no migration were needed.

Closure: in the tree on `discover-dislikes`, not committed and not pushed, so not shipped or live. Checked on a local production build at localhost:5173, signed out only: a wildcard appeared as "Beauty and the Beast — Wildcard · Family" and was one of 7 tiles once rationed; its dialog gave the reason; dismissing a regular tile kept the wildcard, a new suggestion took the freed place, and no new wildcard came in. The reviewer's findings (the creep, the vanishing tile, series-only genres, empty pages) were fixed with tests; the fixes were not re-reviewed. The signed-in owner check is open in `STATE.md`.

### Episode ratings: TMDB season payloads, OMDb ?Season=N, and derived season averages — 2026-11-24

Amends the 2026-11-17 note that seasons have no outside score. Episode rows now store `imdb_id`, `imdb_rating`, `tmdb_rating` and `tmdb_votes`, and season headers show derived IMDb and TMDB episode averages (`avg`).

Six decisions:

1. **One OMDb call per season via `?i=tt...&Season=N`, never per episode.** Querying 13,645 episodes individually would take two weeks against OMDb's 1,000-call daily free tier; `?Season=N` returns a whole season's episode IMDb IDs and ratings in one call (~1,079 eligible regular seasons across the library). Seasons share `OMDB_MAX_PER_RUN = 300` with title-level OMDb refreshes, ordered oldest `tv_show_seasons.scores_checked_at` first: active or recent seasons refresh after 7 days, settled seasons after 30 days.
2. **`set_season_omdb_scores` is an `UPDATE`-only `service_role` RPC.** A PostgREST batch `upsert` on `(season_id, episode_number)` requires `INSERT` payloads and would create ghost episode rows whenever OMDb lists episodes TMDB does not (specials, split finales, DVD numbering). The RPC updates `imdb_id` and `imdb_rating` on existing `tv_show_episodes` rows only and stamps `tv_show_seasons.scores_checked_at` in a single round trip.
3. **TMDB episode scores ride `tv/{id}/season/{n}`, with a one-time settled-season backfill gated on `episodes_checked_at`.** Active seasons already fetch `tv/{id}/season/{n}`; `tmdb_rating` and `tmdb_votes` are saved from that payload. Settled seasons backfill once while `tv_show_seasons.episodes_checked_at IS NULL` (up to 200 seasons per run). Stamping the season rather than checking whether every episode row has votes prevents watched removed episodes (kept by owner-data protection) from triggering an endless re-backfill. `storedMovie` and `storedShow` also now include `tmdb_rating` and `tmdb_votes` in dirty checks.
4. **Shard 2 (the Wikidata shard) lowers both backfill caps.** Because the third nightly shard also runs the Wikidata spin-off and film-universe cache refresh, its per-run caps drop from 200 to 120 settled TMDB seasons and from 300 to 200 OMDb calls so the invocation stays inside Edge Function worker limits.
5. **Episode scores load lazily on show open, not in the initial library query.** `library-query.ts` omits the four episode score columns so the ~13,600-episode mount payload stays compact; `WatchlistContext` loads them on demand in `loadShowEpisodes`, `refreshOne` and `addWatchlistItem`, with pre-migration column fallbacks.
6. **Season outside scores are derived locally over episode rows.** Neither TMDB nor OMDb provides a reliable standalone season score, so `SeasonEpisodeList` computes IMDb and TMDB episode averages deterministically in the client via `summarizeExternalScores` (`rating-summary.ts`) and labels them `avg`.

Closure: migrations `20261124204936_watchlist_episode_scores.sql` and `20261124211553_watchlist_season_omdb_rpc.sql` are applied to hosted (`yvtiybyuifkiwyrnjebe`), and `watchlist-cron-sync` v34 is deployed live. Both TMDB (`1,080 / 1,082` regular seasons) and OMDb (`1,079 / 1,079` eligible seasons, completed on `2026-11-25 06:00–06:20 UTC`) backfills are complete on hosted. Reviewed by `reviewer` (Opus); all 5 findings were fixed and verified by tests, lint, typecheck and build, without a second reviewer pass.

### TV franchises from each show's own media franchise, read in separate queries — 2026-11-25

Discover's and Franchises' TV cards came only from Wikidata spin-off links (`P2512`). Wikidata holds almost none between Star Wars series, so the Star Wars group was empty, and the sibling query (`P179` by statement and rank) timed out on every call. A seed cap of 400 also dropped the 34 newest of 434 library shows.

Four decisions:

1. **Siblings come from the seed's own media franchise (`P8345`), as well as spin-off links.** A show's franchise is recorded on the show itself, where spin-off links are sparse. Both run in the same lookup; the spin-off query keeps its own 30 s timeout.
2. **`P179` is read as truthy statements in its own query.** The statement-and-rank form timed out on every call, so it runs in parallel with the `P8345` query and is best effort: if it fails, the `P8345` siblings still appear. Abandoned projects, web series, story arcs and five-part episodes are excluded.
3. **The cron stores no TV franchise row when its franchise queries failed.** A bad night would otherwise replace a good cached answer with a smaller one. The old row stays until a run succeeds.
4. **Seed cap 1,000, matching the cache table's `cardinality(seed_ids) <= 1000`.** Client persisted query keys moved from v2 to v3 so a browser cannot keep an answer built under the old rules. The tmdb-proxy endpoint keeps its own limit of 12 per 10 minutes.

Measured live against Wikidata with no TMDB key: 117 links; the Star Wars group has 23 series; MCU TV has 8 series (adding Echo, Inhumans and VisionQuest).

Closure: in the tree, not committed. The cache row is not refreshed and the edge functions are not deployed, so nothing is live. Order to ship is in `STATE.md`.

### Manual TV status follows a changed TMDB status — 2026-11-25

The owner can correct a show's series status, for example marking it Ended while TMDB still says Returning Series. Comparing each sync with the displayed status would immediately undo that correction. The sync therefore stores TMDB's last observed status separately. It leaves a manual choice alone while TMDB repeats that value; when TMDB reports a different value, it updates both the displayed status and the baseline. A new show stores its initial TMDB status as the baseline, and the migration backfills existing shows from their stored statuses. This gives the correction a clear end without making it permanent.

Closure: the picker, sync rule, and baseline migration are in commit `83c6bf9e` on `main`. The current handoff reports the migration applied to local and hosted Supabase and the function deployed; this documentation pass could not independently query hosted Supabase.

### A title can join several flat Library Franchises — 2026-11-25

The existing `franchise` field names one group and also guides TMDB/Wikidata franchise matching. Replacing it with a list would change that matching and make an existing correction ambiguous. The primary field stays; `additional_franchises` on films and shows holds extra owner-chosen Library Franchise memberships. Cards combine both fields and deduplicate each title within a card. A larger group is an explicit membership on each title, not a parent-child rule that silently changes smaller groups.

Adding or removing a membership updates one database row atomically through an admin-only RPC. Saving the whole array from a title detail held open in another tab could erase a newer edit. The database checks each name and bounds the array as well as the UI. Two migrations, `20261125213300_watchlist_additional_franchises.sql` and `20261125214206_watchlist_franchise_membership_rpc.sql`, are applied to local and hosted Supabase according to the current handoff; the owner-signed-in UI is not browser verified.

### Rate what you’ve watched: three provisional calls confirmed as built — 2026-11-26

The owner confirmed the three calls made provisionally for Discover's rating queue (`rating-queue.ts`, `RateWatchedEntry.tsx`). The code already matched them, so nothing changed in the tree. Context on the hosted database that day: 429 watched films with no rating, 0 film or series ratings in `watchlist_ratings`, and 0 hidden titles.

1. **A series is asked for its overall rating only once it is `Completed`, `Caught up` or `Stopped watching`, never mid-season.** A low score given mid-season would drop the show from the suggestion seeds for good, since a rating under 6 never seeds. Library's "Finished — rate the show?" already waits the same way, so the two prompts agree.

2. **Hidden titles (`library_state === 'hidden'`) are never asked.** Hiding keeps a title out of the taste profile, and a rating would bring it back in.

3. **Skips are kept per browser (localStorage `watchlist-rating-queue-skips`), not synced like Discover's other answers.** A skip only moves a title to the back of the queue and never hides it, so a device not knowing another device's skip costs little. Syncing would need a new owner-only table and a hosted migration for no real gain.

Closure: no code change. The queue's behaviour is as built; the signed-in browser check of the queue is still open in `REHAUL_PLAN.md` under Discover as taste data.

### A saved but unwatched film is unanswered for HAVE YOU ALREADY WATCHED? — 2026-11-27

Why: With a large library, every dated missing collection instalment had already been marked Not interested, so the section's franchise cards counted nothing and showed "No incomplete series, spin-offs or likely seen titles found". Films already saved but never logged were invisible to it.

Decision: A released film in the library but not yet watched counts as unanswered, alongside titles missing from the library. It may have been seen and not logged, and the section's copy already promises "so you can log what you've seen". Its `Seen it` marks the saved film watched instead of adding it a second time, and `Not seen` answers no, since a saved film is usually one still to watch and must not hold a card open forever. Only the owner, who can answer, gets these cards, and a film marked Stopped watching counts as answered. Likely seen's empty grid pages on past its automatic pages only while the section is shown, so the deeper reads never run unseen.

Closure: `unseenFilmCount` in `src/features/watchlist/franchise.ts` with its gate in `useDiscovery.ts`, tested in `franchise.test.ts`. On `origin/main` as `a486dcae`, live on Pages via deploy `46070577186`. The same `Seen it` also appears on the Franchises page for the admin, because `EntryList` is shared.

Follow-up, 2026-11-27: only a franchise already started (a title watched, or a series in progress and not stopped) asks about its saved films, with `Not seen` offered on the same terms (`franchiseStarted`). On Pages, collections merely saved (Open Season, 0 of 4 watched) filled the section with questions about films still to watch, and the owner chose started franchises only. On `origin/main` as `adf3cb0b`, live on Pages via deploy `46136844637`.

### Watchlist works offline, and the open title and Library view live in the address — 2026-12-05

Why: The Watchlist had to open with no connection, and a detail view that resized as its data arrived was corrected by the owner. The query cache was one snapshot of 8.6 MB that took 48 ms to clone on every save, which is too costly to keep writing for an offline reopen. The Library's place also had to survive a reload and Back.

Decision:

1. **Build-time service worker, scoped to the Watchlist.** `scripts/service-worker.js`, emitted by `serviceWorkerPlugin` in `vite.config.ts`, precaches the shell and only the Watchlist's chunks, so a first visit to another section does not fetch everything. Page loads are network-first with a 4 s fall back to the stored index. `/assets/` is cache-first and matched with `ignoreVary`, because hashed files never change.
2. **The query cache is persisted per query.** One IndexedDB record per query, writing only what changed, instead of one snapshot. Watchlist keys are kept 30 days, everything else 24 h. Ratings are persisted because they have been publicly readable since 2026-11-18.
3. **Offline edits are stored as the end state per row.** Never a toggle, so a replay cannot undo itself. They sit in localStorage and are replayed through `set_watched` with `p_when` `'at'`, so the diary keeps the real watch time (`src/features/watchlist/offline-edits.ts`).
4. **The offline admin flag only decides what renders.** `AuthContext` keeps it as localStorage `admin-answer`. It is cleared on every `SIGNED_OUT` and whenever `is_admin` answers no. The database checks every replayed write.
5. **Title addresses use the history stack.** Opening a title pushes one entry, opening another from there replaces it, and closing pops the entry it pushed (`src/features/watchlist/useTitleInAddress.ts`).
6. **Owner decision, 2026-12-05.** The Watchlist shows aggregate scores (IMDb, Rotten Tomatoes, Metacritic, TMDB) and the owner's own rating only, with no user or critic review text.

Closure: Lands uncommitted on branch `worktree-watchlist-steady-offline`, based on `a054839f`. Checks were green on 2026-12-05 (see `STATE.md`). Not verified on iOS Safari, nor against a real network-offline run or a live replay. `STATE.md` carries those.

### Watchlist DB time is in client reads, not sync writes — 2026-12-06

Why: Watchlist pages were slow to read. Measured on hosted 2026-12-06 with `pg_stat_statements` (reset 2026-10-25): sync writes were 106k calls and 96 s of DB time; client reads (anon and authenticated) on `movies`, `tv_shows`, `tv_show_seasons` and `tv_show_episodes` were 32k calls and 2,003 s. The reads cost twenty times more, so they were the target.

Decision:

1. **Sync writes are not batched into an RPC.** Episode writes were already batched per season, with a skip-unchanged compare. The 123,570 lifetime episode updates came mostly from older sync code, so an RPC would save little. The owner chose to fix the reads instead.
2. **The premiere-season episodes read starts from seasons.** Filtering episodes on an embedded season column walked all 14,027 episodes; on hosted it went from 198 ms to 1.2 ms. The read throws if PostgREST's per-embed cap (1,000 rows) could have cut a season's list.
3. **`tv_shows (title, id)` index.** The library read sorted about 2 MB of nested JSON after building it and spilled to disk at hosted `work_mem` (2 MB). Locally it went from 100 ms to 80 ms.
4. **The recent-announcements read was already fixed** by batch A's `tv_show_episodes_created_at_idx`: 81–111 ms mean before, about 27 ms per page after.
5. **Rejected: a covering episode index `(season_id) INCLUDE (...)`.** It gave no gain; update churn keeps heap fetches high (3,463 per library read).
6. **Left as is.** Announcements download a newly added show's whole back catalogue for 30 days: 4,425 rows now, 3,356 of them from the bulk adds of 2026-11-18 to 11-21. `isAnnouncement` filters them in the browser, because a server-side filter would copy its one-hour rule into SQL. Site warmup prefetches the library (1.78 MB of JSON, 254 KB without episodes) on every page for every visitor. That is a product call.

Closure: The premiere-season rewrite is in `20e1f970` on `origin/main`, live on Pages (deploy succeeded 21:58 UTC). The index migration `20261206220000_tv_shows_title_index` is not on hosted yet, so its gain is local only; `STATE.md` carries the push.

### Watchlist overlapping reads: premiere check moves to the library; title details stay separate — 2026-12-07

Why: Today's Out Now read a TV premiere's season episodes in its own query, though the library had already loaded every episode's release date and watched state. Title details read a disjoint set of columns (overview, credits, trailers, backdrops, cinema facts, episode titles and scores), but both reads touched the same `movies` and `tv_shows` rows.

Decision:

1. **The premiere check reads the library.** Today's Out Now decides from the loaded `watchlist` whether a premiere's season is finished. Only episode-1 premieres within 30 days are checked, so a season would need about 970 unaired episodes to reach PostgREST's 1,000-row cap. The truncation guard from `5154e388` is therefore removed. This supersedes the seasons-first premiere read and its guard in the 2026-12-06 entry above; that entry is not edited.
2. **Marking an episode watched hides a finished premiere at once,** online or offline, instead of on the next visit. Today makes one request fewer per visit.
3. **Title details are not merged into the library.** Merging would add about 2.4 MB of JSON to every visitor's library read, for columns only the detail view uses. Details load only for the owner, in idle time, so detail views open offline. Forced library reloads happen after a sync, not per edit, so details are not refetched on each toggle.

Accepted risk (reviewer, Opus): a cached library (up to 10 minutes, or restored from IndexedDB) older than a sync that added aired episodes can hide a premiere until the library refetches. The deleted query was cached the same way (news family persisted, same `staleTime`).

Closure: Pushed in `d1472336`; Pages deploy succeeded 2026-12-07. Checks of 2026-12-07 are in `STATE.md`. The browser check ran on the local stack only.

### Likely seen lives inside For you, and an empty mix-in does not page the pool — 2026-12-07

Why: Likely seen sat in its own part of Discover, apart from the For you recommendations, and when it found nothing it walked all 50 pool pages on TMDB, which slowed recommendation loading.

Decision: Likely seen is a source inside For you, not a separate part. Its tiles take turns with recommendations in one grid, and each tile keeps its own answers. When Likely seen is mixed into For you and finds nothing, it takes only its automatic pool pages, so it cannot starve recommendation paging of TMDB calls.

Closure: On the tree, uncommitted, 2026-12-07; not pushed. The browser check was signed out only, and no likely-seen tile appeared, so the mixed-in behaviour is held by the unit test and not by a rendered check. Peer edits to the same hook (TV person credits) are not part of this. Closed later the same day, uncommitted: the separate Likely seen section, the All layout and None of these (with its paging and Undo) are deleted, so Likely seen never walks past its automatic pool pages anywhere, and the mixed-in case is no longer a special path.

### Discover's seeds are weighted by what they say about taste, and logging answers by appending — 2026-12-07

Why: Every seed took the same share of a page, so a backlog of hundreds of saved titles crowded out what the owner had actually watched or loved. A saved title says little about taste until it is watched. Likely seen also counted agreement from saved titles, which says nothing about whether a film was seen.

Decision: A seed's share of a page follows its weight: a favourite or a 9 and up gives up to 6 suggestions, a seen or part-seen title 4, a saved-only title 2. Likely seen's agreement counts only seen seeds, at two or more titles and 500 TMDB votes. A title marked seen or rated 8 and up during a visit is asked about at once, and its suggestions join the end of the grid, so tiles already shown never move.

Closure: On the tree, uncommitted, 2026-12-07; not pushed. The instant path is held by a unit test only (`justLoggedSeeds`), not by a browser check.

### Unrecoverable catch-up watch dates are "date unknown", not release dates — 2026-12-08

Why: On 17-18 Nov 2026 the owner marked old titles watched as catch-up, before the "when did you watch it?" picker shipped (`08084859`, 18 Nov 19:56). Each row took the click time, so Year in Review showed November at 1,190 h and a busiest day of 1,039 h. No other source holds the real dates, so they cannot be recovered.

Decision: Those dates become NULL ("date unknown") rather than release dates. A release date is wrong for anything caught up on later, and NULL is already the state of most older watches. Year in Review and Diary count dated watches only, and the footer names the undated count. Single-episode toggles still stamp now() by design, and Trakt and Letterboxd imports keep their file dates. Picking "Just now" for a whole old show still stamps every episode today; that is the owner's explicit choice, not a bug.

Scope: 1,361 episodes and 100 films watched on 17-18 Nov, released before 2026-10-01, with `watched_edited_at` null. Three recent-release episodes stay dated.

Closure: Migration `20261208100000_clear_bulk_mark_watch_dates` applied to hosted 2026-12-08 via `supabase db push --linked` (dry-run first); committed and pushed in `15f4e39f`. It restores `last_activity_at` on 37 shows and 100 films, because the touch triggers would otherwise reorder Library; 0 mismatches against the local backup `backups/watch-dates-2026-12-08.json`.

### The For you grid waits for recommendations, not for Likely seen — 2026-12-08

Why: The grid waited for both sources, so it stayed empty for as long as Likely seen took to read the watched films and look up their directors and actors (up to 1.5s), even when the recommendations were ready.

Decision: The grid shows once both media's first recommendation pages are in. Likely seen tiles join as they arrive. Every tile keeps its place, so a late Likely seen tile goes after the recommendations already on screen. Strict alternation from the first tile is given up for speed; the 2026-12-07 rule that the two take turns holds from there on.

Closure: On the tree, uncommitted, 2026-12-08; not pushed. Held by a unit test in `discovery.test.ts`; not checked in a browser, because the dev preview is blocked by a peer's in-progress edit.

### The nightly TV spin-off lookup gets 60 seconds; the browser keeps 8 — 2026-12-08

Why: With 471 seed shows, the sibling franchise queries hit the 8s limit every night, so `watchlist_wikidata_cache` never got a `tv-spinoffs` row. Every browser then asked Wikidata live once a day (average 11.7s, p90 about 27s over three days, some 502 and 408).

Decision: The browser path keeps 8s, because a person waits on it. The nightly cron gets 60s (`WIKIDATA_FRANCHISE_TIMEOUT_MS`), because nobody waits on it. Measured locally on 2026-12-08 with the real 471-seed list: the whole lookup took 43s, the siblings answered, and 118 links were found.

Closure: On the tree, uncommitted, 2026-12-08; `watchlist-cron-sync` not deployed. Unverified until the next nightly log reads `Wikidata cache: tv-spinoffs ... stored`.

### The nightly spin-off lookup has its own 50-second floor; the rest of the pass keeps running — 2026-12-08

Why: With the 60-second limit the spin-off lookup takes about 43 seconds, but the pass started with as little as 30 seconds left (`WIKIDATA_PASS_MIN_MS`), so on short nights the run's signal cut it and nothing was stored. Raising the whole pass's floor would also have skipped the critic and watch links, which run beside it and finish in less.

Decision: When fewer than 50 seconds of the nightly pass remain (`WIKIDATA_SPINOFF_MIN_MS`), only the `tv-spinoffs` lookup is skipped; critic and watch links still run. The log line reads `Wikidata cache (Ns left): ...`.

Closure: On the tree, uncommitted; deployed as `watchlist-cron-sync` v57 (2026-12-08 15:56 UTC) from the uncommitted tree, so hosted is ahead of git. Unverified until the next nightly log reads `Wikidata cache (Ns left): tv-spinoffs ... stored`.

### Watchlist Discover prioritises favourites and viewing history — 2026-12-11

Public reads returned 103 favourites, 508 watched films out of 1,588, and no
personal ratings. At a quarter of a watch per save, the backlog could still
outweigh explicit favourites. Of 2,060 dismissals, 1,314 were bulk skips and
746 were individual Not interested answers. A page skip says little about
each title. A save now counts as a tenth of a watch and a skip as a tenth of
a direct rejection. A favourite adds four watches of weight unless a rating
under 6 overrides it. Scores and recent watches outrank franchise membership
within their respective lists.

Waiting for both media types and all sources made the slowest response decide
when the grid appeared. For you now shows up to four filtered matches early,
one per source. Each source ranks its own candidates and keeps its preview
within its allowance. A match repeated by a later source gets no special
priority there. The grid favours recommendations three to one over Likely
seen when both are available. With the nightly collection cache, three
batches, one widely watched page and two directors and two actors fit the
42-call minute in All.

### Discover shares Upcoming rows across months — 2026-12-12

Grouping twelve releases by month left a single January card in its own row
while the next suggestions were ready. Upcoming keeps the release date on
each card and fills one grid with up to 24 titles. The displayed batch also
defines the scope of Skip these, so a larger cache cannot cause a click to
skip releases the owner has yet to see.

Discover gives the first library, answer and suggestion requests priority
over speculative background reads. On a slow connection the browser can be
idle while those requests are still waiting for data.

### Discover learns from individual dismissals — 2026-12-13

Skipping a batch means the owner wants a different selection for now. Treating each skip as a tenth of a dislike let one batch outweigh an explicit answer. This supersedes the 90-day pause and the old weight. All skips now pause suggestions for 24 hours and carry zero weight, including past skips. Franchise cards stay available.

`Not interested` hides a title across Discover until reverted. Both the browser and database keep it over a later skip from a stale device. New answers immediately influence unseen matches, with a stronger effect for repeated dismissals sharing the same genres and language. Keeping the order of displayed titles lets the owner continue browsing undisturbed.

Before the two actions were separated, the 1,679 existing answers were classified by timestamp. Shared timestamps counted as skips except for the first handover of 44 per-title clicks. A misclassified skip can therefore return to suggestions after a day.

### Discover batch skips pause for 90 days again — 2026-12-14

Decision: `Skip these` hides a batch from Discover suggestions for 90 days (`SKIP_DAYS = 90`) while keeping zero taste weight.

Reason: a 24-hour pause caused skipped titles to reappear every day. Restoring the 90-day window keeps daily browsing fresh without reverting skips back into negative taste signals.

Boundary: `src/features/watchlist/discovery-answers.ts`, `src/features/watchlist/components/DiscoverySection.tsx`, `src/features/watchlist/useDismissedSuggestions.ts` (uses `SKIP_MS`), and `FEATURES.md`. Franchise cards and `TonightSection`'s 24-hour "Not tonight" snooze are unchanged.

Existing skips use the same 90-day window, measured from the original skip date.

### Discover weighs close matches and limits popular picks — 2026-12-14

Increasing the weight of all favourites helped films but hurt series in offline comparisons. Matching the whole genre set and original language of a favourite or a title rated at least 8 improved the ordering for both. The bonus is capped so direct dismissals of similar titles still count.

Weekly trends and popular releases from the past 30 days each get at most one place per medium. They need a positive match and a genre the viewer likes. Library requests start first so the optional lists cannot take their first places in the request queue.

### Discover starts weekly trends alongside the library — 2026-12-15

Waiting for the library before fetching weekly trends delayed the first useful suggestions. Starting just the film and series trend lists early leaves 14 of the first 16 requests for title matches, wildcards and Likely seen. New releases still wait for library recommendations to start. Showing trends waits for personal filters and cached recommendations so a fast response cannot displace a saved match or briefly show a skipped title.

### Next episode, failed episode groups, undated episodes, overlapping reads — 2026-12-26

Closes WAT-B3, WAT-B4, WAT-B1 and WAT-B2. Four decisions:

1. **One next episode, everywhere it is named.** Today and Your Week each took the first unwatched episode, so a
   season the owner had skipped was named in place of the one under way. `nextEpisodeToWatch` (`library-state.ts`) is
   now the only rule: a season under way first, then a later season, a skipped one last. The Library's `S5 next`
   pill reads the same rule.
2. **A failed episode-group call fails the title and changes nothing.** The old fallback loaded the default seasons,
   which added duplicates beside the grouped ones. Failing loudly costs a little: a group TMDB deletes for good
   fails that title every night until its stored id is changed by hand. A silent fallback costs more, because the
   duplicates then take the owner's watch state.
3. **An undated episode counts as not aired for the season button.** The library held no undated episodes when this
   was decided, and the sync drops them, so the rule costs nothing today. It stops a tick marking an episode the
   owner cannot see.
4. **A library read that overlaps an edit is taken again.** Without this, the edit vanished until the next reload.
   Finance's `savedSince` in `profile-load.ts` already does this; the Watchlist now does the same.

### A season TMDB lists as its own show — 2026-12-26

Why: *Jury Duty* read Ended with one season, because its second season is a separate show on TMDB. A title is one show, so the later season could not be reached, and the sync read only the first show.

Decision:

1. **One column, `tv_shows.joined_shows`, and none on the season.** The joined show's season numbers run from its `first_season` up to the next part, and they belong to that show. Nothing is ever renumbered, so the season needs no column of its own.
2. **Rows are moved, never copied.** A joined show's season rows go to the title with their ticks, dates and scores, and go back when it is parted. Its own row is deleted; `joined_shows` keeps what only that row held. A copy could go out of step with the original.
3. **A season number that clashes is left out.** If the first show later gets a season that TMDB numbers the same as one of a joined show's, the first show's season is skipped, and the Resync message says so. Parting and rejoining fixes it.
4. **A join is refused** while the title or the last joined show has no seasons yet, and for a show split by an episode group.
5. **A joined title is not split by an episode group afterwards.**

Closure: migration `20261227170000_watchlist_joined_shows.sql`, `supabase/functions/watchlist-cron-sync`, `supabase/functions/_shared/series-parts.ts`, `src/features/watchlist/components/JoinShowDialog.tsx`. Not yet applied to hosted, deployed or live; the order is in `STATE.md`.

### Episode identity before score coverage — 2026-12-31

A shared air date can describe a whole season. Combining every result for that date can give unrelated episodes the same score. Season matching resolves unique title and date evidence first and reserves an ID across the show's seasons for the entire run. A held ID stays reserved even if a replacement looks valid, since the write could fail. Only explicit bundled parts qualify for averaging. Historical conflicts still need review.

### Keep each score with its episode ID — 2027-01-01

Episode numbers and dates can coincide across a release. Replacing a known ID requires a distinctive title and date match. A bundled episode keeps its current part ID when the response still contains it, regardless of order. Saving both versions together lets the owner trace a lost score without attaching it to a different ID. A stale or conflicting season write rolls back as a unit.

### A removed title and a refused episode are answers — 2027-01-01

TMDB's 404 for a title it removed counts as an answer in usage, not an error. The nightly run still asks: the calls are free, and asking is how a restored title comes back. The opened title says so when it needs something TMDB would have supplied; a fully filled title does not ask, so it stays quiet.

OMDb can refuse one episode with "Error getting data" while answering the rest. That episode is now marked checked and waits its normal turn. Nothing is marked when OMDb answered nothing else, or when the episode pass stopped after repeated errors, as that looks like an outage.

### A rewatch is its own row, and the first watch stays put — 2027-01-01

Counts, progress, statistics and the sync all read the first watch where it has always been. Turning it into one row per watch would have rewritten all of them to gain nothing visible. Rewatches are therefore an extra table, a plain day each, for the owner only, and are left out of hours watched because a season seen again has no reliable length.

### Give each source a turn before filling the grid — 2027-01-02

A single slow response could hold the grid at four cards even when enough matches had arrived to fill it. A quarter of a second gives several sources a chance to contribute. After that, available matches take the open places. A stronger match arriving later can appear further down the grid because titles already on screen keep their places.

### A date that repeats the release date is not a watch date — 2027-01-02

Most early rows were dated by copying the day a title came out. Charting those would show when programmes air, not when they were seen, so When you watch leaves them out, says how many, and starts at the first month with five real dates. A watch pressed on release day keeps its own time and counts. More than five hours marked within ten minutes of each other is catching up on old episodes, so it is left out too. Year in review still uses every date, as it always has.

The time of day is shown to the owner only, since it says when somebody is at home. Length is given for each season of a series rather than the whole series, because no series of several seasons has a real date on every episode yet.

### A note is private, in a table of its own — 2027-01-02

Films and series are public rows, so a column on them would have shown every note to visitors. Notes have their own owner-only table instead. They belong to a title; a note on a single watch was left out, as the Diary already says when. Joining two shows deletes one of them, so its note moves to the one kept.
