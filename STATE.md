Updated 2026-12-07. Branch `main` = `origin/main`.
**Pushed, not verified live:** Today's Out Now premiere check now reads the loaded library instead of its own season/episode query. Files: `src/pages/WatchlistNews.tsx`, `src/features/watchlist/useWatchlistNews.ts`, `src/features/watchlist/watchlist-utils.ts`, plus these doc updates.
Both pending migrations (`20261206220000`, `20261206230000`) are applied to hosted Supabase. Verified by SQL on hosted, not by a live title add.

## Shipped on `origin/main`

- **Watchlist DB read speed** (`20e1f970`, live on Pages, deploy succeeded 21:58 UTC): the seasons-first premiere read (198 ms to 1.2 ms on hosted) is replaced by the library check above. `tv_shows (title, id)` index is on hosted (index-only scan, 9.6 ms). Decision in `REHAUL_HISTORY.md`.
- **Truncation guard** (`5154e388`, on `origin/main`): no longer needed; the library check above removes it.
- **Watchlist detail cinema facts, offline replay, title routing** (`20e1f970`, peer): offline edits replay through `set_watched`; title addresses use the history stack. Writes `cinema_facts` and `announced`. Its migration `20261206230000` is now on hosted.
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
| `npm run lint` | 2026-12-07 | 0 errors, 0 warnings (Today library check) |
| `npm run typecheck` | 2026-12-07 | 0 errors |
| `npm run build` | 2026-12-07 | green |
| Vitest `src/features/watchlist/` | 2026-12-07 | 56 files, 762 tests passed |
| `impeccable detect src/` | 2026-12-07 | 0 anti-patterns |
| `impeccable detect` on `localhost:8081/watchlist` | 2026-12-07 | 17 findings, all pre-existing (see open) |
| Reviewer (Opus) | 2026-12-07 | no bugs; cache risk accepted (see open) |
| Browser, local stack | 2026-12-07 | old request gone; premiere hides when its aired episode is marked watched, returns on revert (local only) |
| Hosted cron check | 2026-12-07 | overnight 12-06/07: every pg_cron job succeeded, every HTTP call 200; `rollup_api_usage` wrote 12-06 (177 rows, 12,157 requests) |
| `graphify update .` + floorplan refresh + recent work + build | 2026-12-07 | done for this change |
| Hosted migration push + SQL verify | 2026-12-07 | both applied; columns, functions, triggers, grants, index present |

## Still open / unverified

- **Today library check, pushed:** Pages deploy and live behaviour not checked when this was written. Accepted risk (reviewer): a cached library (up to 10 minutes, or restored from IndexedDB) older than a sync that added aired episodes can hide a premiere until the library refetches. The deleted query had the same cache rule.
- **Live title add on Pages after the push:** columns exist on hosted, but no title has been added on the live site to confirm the write path end to end. Not verified.
- **Peer migration `20261206230000`:** reviewed only for prerequisites before push. Not a full review. Unverified.
- **Local migration record:** `20261206220000` was applied to the local stack with psql, so `supabase_migrations.schema_migrations` does not record it locally. Harmless because of `IF NOT EXISTS`.
- **Watchlist read speed on hosted:** library read's hosted plan verified; real page load not re-measured.
- **Today scroll fix & Watchlist overhaul:** shipped on `origin/main`; not visually verified on live Pages or real phone hardware.
- **Impeccable findings on `/watchlist`:** 17, all in existing page styles (accent borders on rounded cards, nested cards, one low-contrast pair, cream background, blinking cursor). Not touched by this diff. Pre-existing, open.
- **Favourites backfill (hosted):** all 102 `public.favourites` rows have `original_language`, `origin_country`, `genre_ids`. `watchlist-cron-sync` still does not backfill standalone favourites not in `movies`/`tv_shows`.
- **Batch A & API usage:** live Discover Coming soon, live finance ledger and live `/dev` not opened after Pages deploy. Nightly cron and the 03:30 UTC rollup are observed for 12-06/07 (above). Low priority, open: Hugging Face `api/models` returns 401 on 56 calls on 12-06 (news-sync looks up gated or gone repos for size/licence every 2h; no token sent). TrueLayer `accounts/:id/transactions` returns 403 on 8 calls every day since at least 2026-11-28 (pre-existing, not investigated).
- **Credit score reminder:** verified on local stack only; owner call open on bureau dismissal/removal.
- **Unverified on real hardware / browser:** Library card-contained scrolling; iOS Safari SW/back-swipe/focus; offline edit replay; iPhone Universal Link handoff; Travel EXIF upload.

## Next (in order)

1. On live Pages, confirm Today Out Now still lists unfinished premieres and the season-episodes request is gone.
2. Visually spot-check the new Watchlist pages (Today ultrawide scroll, Discover 2 tabs, Favourites grid, Diary calendar, Year in Review, Stats).
3. Roadmap track: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), Finance tax-year decision.
- Optional, after 1: fold the four inline `watchlist.find` lookups in `WatchlistNews.tsx` into one Map (reviewer nit, skipped).

## Blockers

- None.
