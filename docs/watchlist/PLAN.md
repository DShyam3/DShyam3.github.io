# Watchlist plan

Decisions that bind: [REHAUL_PLAN.md](../../REHAUL_PLAN.md) Part 1.

## Part 2 — What is left

### Watchlist News and Library — what is left

Open after the News and Library redesign, 2026-11-17. Its three migrations are applied to hosted; the redesign baseline `63fa21b6` is deployed (see STATE.md for local follow-up changes).

1. **Decide whether favourites become a flag on `movies` and `tv_shows`** instead
   of a separate table of copied titles.
2. **Signed-in admin check in a browser:** Add, Seen it, the rating picker, the
   rating prompts, the favourite toggle, ratings written to and read back from
   `watchlist_ratings`, and "Not interested" synced to
   `watchlist_dismissed_suggestions`. Only signed-out views are verified.
3. **Most watched episodes have no watch date.** On hosted, 2,447 of 2,532 watched
   episodes have no `watched_at`; the earliest dated one is 2026-09-13, and only 57
   dated watches fall before 17 November. A series finished before dating began
   therefore sorts after dated titles under Recently watched. Backfilling is not
   possible from what is stored.

### Watchlist as one place — what is left

Complete as of 2026-12-05 (all five items plus Step 1 review follow-ups landed on `main`).

### Discover as taste data — what is left

The owner's aim, 2026-11-22: Discover's answers become a record of what they
like, what they don't, and what they watched before tracking began, so
suggestions improve and older watches get logged. Step 1 (each answer stores
why and where: `reason`, `source`, `answered_at` on
`watchlist_dismissed_suggestions`, migration `20261122192738` applied to
hosted 2026-11-22) is shipped. So is step 2 (Likely seen from the whole
history, and Not seen in `watchlist_not_seen`, migration `20261122201711`
applied to hosted 2026-11-22). Step 3 (the taste profile, ordering YOU MIGHT
LIKE) is shipped (`fbe288dd`, live via `00527d91`). Answers carrying their
title's genres, so dislikes count, are shipped: migration
`20261123135113_watchlist_dismissal_facts` applied to hosted 2026-11-23, and
the 1,679 existing answers filled from TMDB the same day (SQL written by
`scripts/backfill-dismissal-facts.mjs`, which never writes to a database;
1,666 got genres, 13 only a language or year). The rest is below, in this
order, because each step reads the one before.

Decided, with reasons:
- **Liked / didn't like is the personal rating** (0.5–10, `watchlist_ratings`),
  not a second signal. The library already asks "Watched — rate it?" and seeds
  already read ratings (8 and up lead, under 6 never seed). A thumbs control
  beside it would split one answer into two. On 2026-11-22 there were no
  ratings at all, so the profile in step 3 must work without them.
- **Every score stays rules over rows**, per Part 1: the profile is weights
  computed from stored answers and covered by tests; no model ranks.
- **Not seen is its own table**, `watchlist_not_seen`, not a third reason
  beside Not interested and Skip. Whether you have seen a title and whether
  you want it suggested are independent answers; one row per title would make
  a later answer to one question erase the other. Not seen hides a title only
  from Likely seen.
- **The taste profile is two profiles**, films and series, by genre (series
  genres mapped onto films'), decade and original language. On 2026-11-22
  the owner's series leaned to Drama (283 of about 400) and their films to
  Comedy, Action and Adventure; one blended profile ranked drama films first.
- **Dislikes are a share, not a sum.** Each value's like share less at most
  half its dislike share. Turned-down suggestions are drawn from near the
  owner's taste, so raw sums would mark their favourite genres down most;
  1,679 answers would also outweigh the library. On 2026-11-22 the owner's
  turned down titles were 24% Drama, 17% Comedy, 7% Crime.
- **A few dislikes count for little.** A share of one answer is as large as
  a share of hundreds, so the dislike side is scaled by d / (d + 20): one Not
  interested after a reset would otherwise name its genre as avoided. At the
  owner's hundreds of answers per media it counts almost fully.
- **A title's decade counts against only before this year.** COMING SOON
  shows only the next six months, so turning those down says what was shown,
  not which decades are disliked: 229 of the 1,679 answers were 2026–2027
  titles. Genre and language still count. Each dimension's parts are measured
  against its largest value either way, so a decade barely below zero stays
  barely below zero.
- **The library outranks an answer.** An answer about a title in the library
  or the favourites is left out of the profile: the title's status, rating
  and favourite already say more.
- **Facts describe the title, not the answer.** The table's trigger keeps
  them across later answers, so a writer that lacks them (an old client, a
  franchise entry, which knows only the year) never erases them. New answers
  carry them from the tile; older rows are filled from TMDB by the backfill.
  No genres is null, never an empty list, so the backfill (rows whose facts
  are all null) cannot skip a row a client half-filled.
- **Weights read the library status, not the shelf.** A series between
  seasons or waiting on a return is part-watched, not backlog.
- **History is people, not years.** Likely seen reads the directors and leads
  of the most-watched films (names are all the library stores, so each is
  looked up on TMDB by exact name, at most two calls a person, kept a day in
  the browser; no exact match is no person). An era source
  was dropped: 70% of watched films are from 2005–2019, which the all-time
  most-voted pool already covers.

1. **Browser check, signed in as the owner**, of steps 1 to 3 and dislikes.
   Check that the first For you matches respect dismissals on a second device.
   Verify Not interested and Skip these in Upcoming and For you save their source, a skip
   can be upgraded to Not interested, skipped titles can return to Likely seen
   after 24 hours, and Not seen is written to
   `watchlist_not_seen`. Check the taste line from the owner's whole library
   (hidden titles included), Seen it's rating offer on a Discover tile, and the
   Rate what you’ve watched queue (its count per tab, order, number keys, S, 0 as 10,
   skips kept and ordered last on reopen).
### Watchlist Diary, Franchises, import and public ratings — what is left

Merged to main, deployed, and migration `20261118190243_watchlist_tracking` applied to hosted. Decisions are in `REHAUL_HISTORY.md` under 2026-11-18.

1. **Browser verification of every new screen.** None has been run: Diary (both
   tabs), Franchises, the import review, the Paused label, the Mark as watched
   date menu, the IMDb / RT / Metacritic scores, and the public rating read, plus the signed-in admin
   checks.
2. **Trakt export format**: check the importer's parsing against a real Trakt
   export. It was written against the documented shape.
3. **Trakt watched-movies date.** `last_watched_at` is the latest play, not the
   first. Confirm the importer uses it that way before trusting dates on films
   watched more than once.
4. **Favourites as a flag** and the other open items under "Watchlist News and
   Library" above still stand.
5. **Cron sync, what is still open.** The episode upsert and season-delete fixes
    (`261065c4`, `f99bbc8a`) and the watched-or-rated guard on every season and
    episode delete (`837670f8`) are live in `watchlist-cron-sync` v28 (2026-11-22,
    deployed from this branch; on main after the push). The owner approved the
    guard and its trade-off (a kept episode still counts in progress totals; a
    watched duplicate Season 0 stays). Not yet seen run by a scheduled sync. The
    deploy workflow's new `npm run test:functions` step has not yet been seen to
    run in CI. Open: (b) The season delete is not
    atomic: an episode watched or rated in the round trip between the read and the
    delete can still cascade away, and so can a rating added between
    `ratedEpisodes` and an episode delete. Closing it needs a SQL function, so a
    migration (`migration` agent); optional. (c) Only the helpers in
    `supabase/functions/_shared/owner-data.ts` are unit-tested
    (`owner-data.test.ts`, run by `npm run test:functions`); the function is not.

## Part 3 — Phase 8, the collections feature layer

### 8.B Two columns, and what must not be backfilled

Neither column needs a TMDB call. Both change what is derivable.

**`tv_show_episodes.watched_at timestamptz`** — the `watched` boolean records
that an episode was seen and destroys when. Without a timestamp there is no
stalled-show detection, no watch history, and no year in review. It is the
cheapest column in this phase and it gates four features.

**It must be left null for existing rows.** Backfilling to `now()` would state
that every episode ever watched was watched on the migration date, and a
fabricated timestamp reads exactly like a real one — the same failure 7.P
exists to prevent, in a column rather than a sentence. Every consumer treats
null as *watched, date unknown* and excludes it from anything time-bucketed.

**`created_at timestamptz not null default now()`** on `tv_show_seasons` and
`tv_show_episodes` — the announcements feed is `where created_at > now() -
interval '7 days'`, because the sync inserts a season row exactly when TMDB
gains the season.

The trap is the same one inverted: backfilled rows all take the migration
timestamp, so on day one the feed claims the entire library was announced at
once. Three ways out were considered — seed the backfill to the show's own
`release_date`, stamp it and gate every consumer on a fixed floor of the
migration's timestamp, or leave pre-existing rows null.

**Null won, and this paragraph originally chose the floor.** Both leave the
feed empty for a week, so they differ only in what happens afterwards. The
floor is correct exactly as long as every future consumer remembers a magic
constant that nothing enforces; null is correct by construction, because
`created_at > <cutoff>` is UNKNOWN for a null row and it drops out of a rolling
window on its own. It also makes the column agree with `watched_at` directly
above it rather than arguing against it.

One Postgres detail makes or breaks this: `ADD COLUMN ... DEFAULT now()`
backfills every existing row **even when the column is nullable**. The column
has to be added bare and given its default in a second statement, or the
fabrication arrives anyway.

### 8.J Non-builds

Also not built: Trakt or Simkl integration. Trakt's scrobbling only reaches
media played through a server this site does not run, and Simkl's Netflix
coverage depends on a Chrome extension holding a logged-in Netflix session and
reporting history to a service whose own consent notice names 210 advertising
partners. Neither clears the bar in Part 1 for what this site sends outward.
What was worth taking from Trakt is its `last_activities` delta shape, and the
`created_at` column in 8.B is that idea at a tenth of the cost.
