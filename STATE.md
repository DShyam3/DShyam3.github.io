Updated 2026-12-07. Branch `main` = `origin/main`.
**Pushed, not verified live:**
- Watchlist Stats, Year in Review & Franchises UI redesign (`src/components/ui/bar-list.tsx`, `src/features/watchlist/components/PosterCarousel.tsx`, `src/pages/WatchlistFacts.tsx`, `src/pages/WatchlistDiary.tsx`, `src/features/watchlist/components/diary/YearReviewView.tsx`, `src/features/watchlist/cool-facts.ts`, `src/features/watchlist/year-review.ts`, `src/features/watchlist/year-review.test.ts`, `src/features/watchlist/components/franchise/FranchiseCard.tsx`, `src/features/watchlist/components/franchise/EntryList.tsx`, `src/pages/WatchlistFranchises.tsx`): stacked `BarList`, bar-attached column labels + dashed reference rules + interactive decades, `PlatformLogo` marks, `pt-4` toolbar clearance, Stats defaults to All roles with 2:3 editorial portraits, scrollable 20-item `PosterCarousel` on Highest Rated & Top Shows, and full-width dense Franchise expansion with 2-column `EntryList`.
- Today's Out Now premiere check now reads the loaded library instead of its own season/episode query. Files: `src/pages/WatchlistNews.tsx`, `src/features/watchlist/useWatchlistNews.ts`, `src/features/watchlist/watchlist-utils.ts`.
**Pushed and deployed, not yet run by cron:** TrueLayer history fix (`supabase/functions/truelayer-sync/index.ts`, `supabase/functions/_shared/truelayer-transaction-query.ts` + `.test.ts`, `src/features/finance/components/BankAccountsSection.tsx`): a 403 on an old window ends the history import like 400/422, and a failed window is not re-requested in the same run. `truelayer-sync` v54 deployed 2026-12-07 21:23 UTC (JWT verification still off; unauthenticated call returns 401).
Both pending migrations (`20261206220000`, `20261206230000`) are applied to hosted Supabase. Verified by SQL on hosted, not by a live title add.

## Shipped on `origin/main`

- **Watchlist DB read speed** (`20e1f970`, live on Pages, deploy succeeded 21:58 UTC): the seasons-first premiere read (198 ms to 1.2 ms on hosted) is replaced by the library check above. `tv_shows (title, id)` index is on hosted (index-only scan, 9.6 ms). Decision in `REHAUL_HISTORY.md`. The truncation guard (`5154e388`) went with it.
- **Watchlist detail cinema facts, offline replay, title routing** (`20e1f970`, peer): offline edits replay through `set_watched`; title addresses use the history stack. Writes `cinema_facts` and `announced`. Its migration `20261206230000` is now on hosted.
- **Watchlist Today scroll fix & unified Your Calendar** (`WatchlistNews.tsx`, `YourWeek.tsx`): ultrawide pane scrolling works; 7-day selector strip with a selected-day detail card.
- **Stable Library sub-nav & faster tab switching** (`WatchlistPage.tsx`, `LanguageGroupedSections.tsx`): sub-nav no longer jumps across tabs; 48-card slicing keeps 600+ item shelves instant.
- **Diary side-by-side calendar & GitHub heatmap** (`DiaryCalendar.tsx`, `DiaryHeatmap.tsx`, `WatchlistDiary.tsx`): month calendar and 52-week year heatmap on `xl+`, with list/calendar toggle.
- **Discover speed, 2-tab UX & personalisation** (`WatchlistNews.tsx`, `useDiscovery.ts`, `taste-profile.ts`, `useSiteWarmup.ts`): `Upcoming` and `For you` tabs; TV season ratings in taste; `discovery` and `collection-parts` persisted and warmed.
- **Favourites language & curated grid** (`library-query.ts`, `WatchlistFavourites.tsx`): inherited TMDB facts; poster grid with language filter and detail dialog.
- **Year in Review & Stats polish** (`YearReviewView.tsx`, `WatchlistFacts.tsx`): watch-time hero bento, monthly rhythm chart, Stats defaults to Cast with peak-decade callout.
- Supabase audit batch A (`d0da0cc6`; unused `watchlist_up_next` view dropped, `20261206210000`, hosted 2026-12-06); API usage daily rollup (`0cb4bfc8`); monthly credit score reminder; News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).

## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-07 | 0 errors, 0 warnings (Watchlist charts redesign; TrueLayer fix) |
| `npm run typecheck` + `typecheck:functions` (deno) | 2026-12-07 | 0 errors |
| `npm run test:functions` | 2026-12-07 | 155 passed (TrueLayer Deno tests included) |
| `npm run build` | 2026-12-07 | green |
| Vitest `spacing-grid.test.ts` | 2026-12-07 | passed |
| Vitest `src/features/watchlist/` | 2026-12-07 | 56 files, 762 tests passed (before charts edit) |
| Vitest `src/features/finance/` | 2026-12-07 | 15 files, 222 tests passed |
| `impeccable detect src/`; on `localhost:8081/watchlist` | 2026-12-07 | 0 anti-patterns in src; 17 findings on `/watchlist`, all pre-existing (see open) |
| Reviewer (Opus) | 2026-12-07 | no bugs in Watchlist or TrueLayer diffs; Watchlist cache risk accepted (see open) |
| Browser, local stack | 2026-12-07 | old request gone; premiere hides when its aired episode is marked watched, returns on revert (local only) |
| Hosted cron + migrations | 2026-12-07 | overnight 12-06/07: every pg_cron job succeeded, every HTTP call 200; `rollup_api_usage` wrote 12-06 (177 rows); both migrations applied, columns, functions, triggers, grants, index present |
| `graphify update .` + floorplan refresh + recent work + build | 2026-12-07 | done for the Watchlist change |

## Still open / unverified

- **Today library check, pushed, and live title add:** Pages deploy and live behaviour not checked; no title added on the live site, so the write path is unverified. Accepted risk (reviewer): a cached library (up to 10 minutes, or restored from IndexedDB) older than a sync that added aired episodes can hide a premiere until the library refetches. The deleted query had the same cache rule.
- **Migrations:** peer `20261206230000` reviewed only for prerequisites, not a full review. `20261206220000` was applied to the local stack with psql, so local `schema_migrations` does not record it (harmless, `IF NOT EXISTS`).
- **Not verified on live Pages or hardware:** Today scroll fix & Watchlist overhaul; Library card-contained scrolling; iOS Safari SW/back-swipe/focus; offline edit replay; iPhone Universal Link handoff; Travel EXIF upload. Watchlist read speed: library plan verified on hosted, real page load not re-measured.
- **Impeccable findings on `/watchlist`:** 17, all in existing page styles (accent borders on rounded cards, nested cards, one low-contrast pair, cream background, blinking cursor). Not touched by this diff. Pre-existing, open.
- **Favourites backfill (hosted):** all 102 `public.favourites` rows have `original_language`, `origin_country`, `genre_ids`. `watchlist-cron-sync` still does not backfill standalone favourites not in `movies`/`tv_shows`.
- **Batch A & API usage:** live Discover Coming soon, live finance ledger and live `/dev` not opened after Pages deploy. Low priority, open: Hugging Face `api/models` returns 401 on 56 calls on 12-06 (news-sync looks up gated or gone repos every 2h; no token sent). Credit score reminder: verified on local stack only; owner call open on bureau dismissal/removal.
- **Owner action, urgent:** consents for Santander (expired 16:38 UTC), Lloyds, American Express and HSBC (19:32-19:48 UTC) all expired 2026-12-07. Their syncs fail from the 2026-12-08 05:00 run until reconnected in the app.
- **TrueLayer 403 fix:** deployed, unverified until the 2026-12-08 05:00 UTC run shows Revolut synced with no 403s. Revolut history before 2024-11-16 was never fetched; reaching it needs a reconnect plus lifting the 8-window cap on the first run after connecting (not done).
- **Reviewer risks accepted, not fixed:** a non-boundary failure on one source's old window still freezes sibling sources' progress and `last_synced_at` for that connection; a source new to an existing connection whose first window gets a boundary status is marked complete silently.
- **Amex "Platinum Cashback Everyday":** last transaction 2026-09-19 though its card sync returns 200. Not investigated (may just be unused).

## Next (in order)

1. Owner reconnects Santander, Lloyds, American Express and HSBC in the app; then check the 2026-12-08 05:00 UTC run: Revolut synced, no 403s.
2. On live Pages, confirm Today Out Now still lists unfinished premieres and the season-episodes request is gone.
3. Visually spot-check the new Watchlist pages (Today ultrawide scroll, Discover 2 tabs, Favourites grid, Diary calendar, Year in Review, Stats).
4. Roadmap track: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), Finance tax-year decision. Optional: fold the four inline `watchlist.find` lookups in `WatchlistNews.tsx` into one Map (reviewer nit, skipped).

## Blockers

- Four bank consents expired 2026-12-07 (Santander, Lloyds, American Express, HSBC): owner must reconnect in the app before their syncs work.
