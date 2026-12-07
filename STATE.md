Updated 2026-12-07. Branch `main`, head is the guard commit on top of `20e1f970`, pushed to `origin/main`. Nothing uncommitted from this task.
Both pending migrations (`20261206220000`, `20261206230000`) are applied to hosted Supabase. Verified by SQL on hosted, not by a live title add.

## Shipped on `origin/main`

- **Watchlist DB read speed** (`20e1f970`, live on Pages, deploy succeeded 21:58 UTC): premiere-season episodes read starts from seasons (198 ms to 1.2 ms on hosted). `tv_shows (title, id)` index is on hosted (index-only scan, 9.6 ms). Decision in `REHAUL_HISTORY.md`.
- **Watchlist detail cinema facts, offline replay, title routing** (`20e1f970`, peer): offline edits replay through `set_watched`; title addresses use the history stack. Writes `cinema_facts` and `announced`. Its migration `20261206230000` is now on hosted.
- **Truncation guard** (`src/features/watchlist/useWatchlistNews.ts`): committed in this commit, pushed to `origin/main`.
- **Watchlist Today scroll fix & unified Your Calendar** (`WatchlistNews.tsx`, `YourWeek.tsx`): ultrawide pane scrolling works; 7-day selector strip with a selected-day detail card.
- **Stable Library sub-nav & faster tab switching** (`WatchlistPage.tsx`, `LanguageGroupedSections.tsx`): sub-nav no longer jumps across tabs; 48-card slicing keeps 600+ item shelves instant.
- **Diary side-by-side calendar & GitHub heatmap** (`DiaryCalendar.tsx`, `DiaryHeatmap.tsx`, `WatchlistDiary.tsx`): month calendar and 52-week year heatmap on `xl+`, with list/calendar toggle.
- **Discover speed, 2-tab UX & personalisation** (`WatchlistNews.tsx`, `useDiscovery.ts`, `taste-profile.ts`, `useSiteWarmup.ts`): `Upcoming` and `For you` tabs; TV season ratings in taste; `discovery` and `collection-parts` persisted and warmed.
- **Favourites language & curated grid** (`library-query.ts`, `WatchlistFavourites.tsx`): inherited TMDB facts; poster grid with language filter and detail dialog.
- **Year in Review & Stats polish** (`YearReviewView.tsx`, `WatchlistFacts.tsx`): watch-time hero bento, monthly rhythm chart, Stats defaults to Cast with peak-decade callout.
- Unused `watchlist_up_next` view dropped (`20261206210000`, hosted 2026-12-06).
- Supabase audit batch A (`d0da0cc6`); API usage daily rollup (`0cb4bfc8`); monthly credit score reminder; News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).

## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-06 | 0 errors, 0 warnings (after the guard) |
| `npm run typecheck` | 2026-12-06 | 0 errors |
| `npm run build` | 2026-12-06 | green |
| `impeccable detect src/` | 2026-12-06 | 0 anti-patterns |
| Vitest `useWatchlistNews.test.ts` / `watchlist-utils.test.ts` | 2026-12-06 | 5 passed / passed (117 across both earlier) |
| Reviewer (Opus) | 2026-12-06 | truncation risk fixed; hosted-push risk open; season_number filter nit skipped |
| Browser, local stack | 2026-12-06 | seasons-first request 200; old episodes request gone (local only) |
| `graphify update .` + floorplan refresh + build | 2026-12-06 | re-run after the guard; recent work recorded |
| Hosted migration push + SQL verify | 2026-12-07 | both applied; columns, functions, triggers, grants, index present |

## Still open / unverified

- **Live title add on Pages after the push:** columns now exist on hosted, but no title has been added on the live site to confirm the write path end to end. Not verified.
- **Peer migration `20261206230000`:** reviewed only for prerequisites before push (hosted had `last_activity_at`, `watchlist_ratings.updated_at`, `set_watched`). Not a full review. Unverified.
- **Local migration record:** `20261206220000` was applied to the local stack with psql, so `supabase_migrations.schema_migrations` does not record it locally. Harmless because of `IF NOT EXISTS`.
- **Watchlist read speed on hosted:** hosted query plan verified for both reads; real page load not re-measured.
- **Today scroll fix & Watchlist overhaul:** shipped on `origin/main`; not visually verified on live Pages or real phone hardware.
- **Favourites backfill (hosted):** all 102 `public.favourites` rows have `original_language`, `origin_country`, `genre_ids`. `watchlist-cron-sync` still does not backfill standalone favourites not in `movies`/`tv_shows`.
- **Batch A & API usage:** live Discover Coming soon, live finance ledger and live `/dev` not opened after Pages deploy. Not yet observed: first nightly runs since batch A and the rollup (03:30 UTC and 06:00 UTC on 2026-12-07).
- **Credit score reminder:** verified on local stack only; owner call open on bureau dismissal/removal.
- **Unverified on real hardware / browser:** Library card-contained scrolling; iOS Safari SW/back-swipe/focus; offline edit replay; iPhone Universal Link handoff; Travel EXIF upload.

## Next (in order)

1. Visually spot-check the new Watchlist pages (Today ultrawide scroll, Discover 2 tabs, Favourites grid, Diary calendar, Year in Review, Stats).
2. Dedupe overlapping reads: `titleDetailsQuery` and the library both read every `movies` and `tv_shows` row; the premiere read fetches episodes the library already holds.
3. Roadmap track: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), Finance tax-year decision.

## Blockers

- None.
