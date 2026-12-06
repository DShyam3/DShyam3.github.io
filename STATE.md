Updated 2026-12-06. Branch `main`. Watchlist overhaul (Today scroll & Your Calendar, Discover 2-tab speed & personalisation, Favourites curated grid & language fix, Diary calendar & GitHub heatmap, Stats & Year in Review polish, stable Library sub-nav) committed and pushed to `origin/main`. Unrelated local DB/query edits (`useWatchlistNews.ts`, `20_watchlist.sql`, `20261206220000_tv_shows_title_index.sql`) left uncommitted.

## Shipped on `origin/main`

- **Watchlist Today scroll fix & unified Your Calendar** (`WatchlistNews.tsx`, `YourWeek.tsx`): removed the extra `div.space-y-4` wrapper so ultrawide (`>= 2200px`) pane scrolling works without clipping; redesigned inline `YourWeek` into a heatmap-style 7-day selector strip (defaulting to Today) with an interactive selected-day detail card below, keeping the full grid in the `Full screen` dialog.
- **Stable Library sub-nav & faster tab switching** (`WatchlistPage.tsx`, `WatchlistFinished.tsx`, `WatchlistFavourites.tsx`, `WatchlistFranchises.tsx`, `LanguageGroupedSections.tsx`): aligned `LibrarySubNav` right beside `WatchlistNav` (`justify-start gap-3` + `ml-auto` on page actions) so it no longer jumps across tabs; added progressive 48-card slicing in `LanguageGroupedSections` so switching to 600+ item shelves like `Finished` is instant.
- **Diary side-by-side calendar & GitHub heatmap** (`DiaryCalendar.tsx`, `DiaryHeatmap.tsx`, `WatchlistDiary.tsx`): Month Calendar and classic GitHub-style 52-week Year Heatmap sit side-by-side on desktop (`xl+`) with matching dot-matrix picker popups (12-month visual picker on the calendar, year picker on the heatmap), circular `<` `>` arrows, a compact `List view` / `Calendar view` toggle button, and on-demand selected-day details.
- **Discover speed, 2-tab UX & stronger personalisation** (`WatchlistNews.tsx`, `DiscoverySection.tsx`, `useDiscovery.ts`, `taste-profile.ts`, `wikidata-cache-query.ts`, `collection-parts-query.ts`, `query-cache-persistence.ts`, `useSiteWarmup.ts`): streamlined Discover to 2 focused tabs (`Upcoming` and `For you`, combining franchises/collections + recommendations and skipping `likelySeenPool`); relaxed `tv-spinoffs` cache matching to subset / >=85% overlap; persisted `discovery` in IndexedDB and warmed `collection-parts`; upgraded **For you** ranking with TV season ratings in `libraryTasteTitles`, multi-seed consensus boosting + combined `"Like A & B"` labels, unfamiliar-language nudge, and TMDB quality confidence scoring.
- **Favourites language & curated grid** (`library-query.ts`, `WatchlistContext.tsx`, `WatchlistFavourites.tsx`): inherited missing TMDB facts (`original_language`, `origin_country`, `genre_ids`, `tmdb_id`, `poster`) from matching library titles; fixed `syncFavouriteFacts` to check `original_language == null`; replaced fragmented `minGroupSize: 1` language accordions with a curated poster grid, language filter dropdown, and click-to-open `WatchlistDetailDialog`.
- **Diary side-by-side calendar & year heatmap** (`DiaryCalendar.tsx`, `DiaryHeatmap.tsx`, `WatchlistDiary.tsx`): Month Calendar and 12-month Year Heatmap now sit side-by-side on desktop (`xl+`), with a compact `List view` / `Calendar view` toggle button and on-demand selected-day detail card (no wall of rows underneath).
- **Year in Review & Stats polish** (`YearReviewView.tsx`, `WatchlistFacts.tsx`): upgraded Year in Review to a watch-time hero bento, highlight cards, interactive monthly rhythm chart, and poster-led Top Shows / Top Rated cards; defaulted Stats' People & Collaborators to `Cast` tab and added peak-decade callout and `#1` card framing.

## Shipped on `origin/main`

- Unused `watchlist_up_next` view dropped (`20261206210000_drop_watchlist_up_next`, pushed to hosted 2026-12-06).
- Supabase audit batch A (`d0da0cc6`); API usage daily rollup (`0cb4bfc8`); monthly credit score reminder; News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).

## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-06 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-06 | green |
| Vitest (`watchlist` + `spacing-grid`) | 2026-12-06 | 57 files, 759 passed |
| `npm run build` | 2026-12-06 | green |
| `impeccable detect src/` | 2026-12-06 | 0 anti-patterns |
| `graphify update .` + `floorplan` refresh | 2026-12-06 | green |

## Still open / unverified

- **Today scroll fix & Watchlist overhaul:** shipped on `origin/main` (code) and hosted Supabase (`public.favourites` backfill: 0 missing); not yet visually verified on the live deployed Pages site or real phone hardware.
- **Favourites backfill (hosted):** all 102 rows in `public.favourites` now have `original_language`, `origin_country`, and `genre_ids` populated (0 missing). `watchlist-cron-sync` still does not backfill standalone favourites not in `movies`/`tv_shows`.
- **Batch A & API usage:** live Discover Coming soon, live finance ledger, and live `/dev` page not opened after Pages deploy; first nightly cron runs not yet observed.
- **Credit score reminder:** verified on local stack only; owner call open on bureau dismissal/removal.
- **Unverified on real hardware / browser:** Library card-contained scrolling; iOS Safari SW/back-swipe/focus; offline edit replay; iPhone Universal Link handoff; Travel EXIF upload.

## Next (in order)

1. Visually spot-check the new Watchlist pages (Today ultrawide scroll, Discover 3 tabs, Favourites grid, Diary calendar, Year in Review, Stats) and commit/push when happy.
2. Batch Watchlist sync writes into one RPC per batch (`tv_show_episodes` write churn) and dedupe repeated query keys.
3. Roadmap track after that: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), or Finance tax-year decision.

## Blockers

None known.
