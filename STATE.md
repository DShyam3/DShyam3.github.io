Updated 2026-12-07. Branch `main` = `origin/main` + uncommitted local edits.
**Pushed 2026-12-07, not yet seen working live:**
- **Travel read policies** (migration `20261207230000` on hosted via `db push`): one SELECT policy per role per travel table (anon: published; authenticated: published or own). Hosted advisors no longer report `multiple_permissive_policies`; only the WARNs accepted in `SECURITY.md` remain. Same rows per role before and after on the local stack (rolled-back fixtures); travel pages not opened live.
- **Bank Reconnect** (`truelayer-sync` v55, `useTrueLayer.ts`, `FinancePage.tsx`, `truelayer-oauth.ts` + test, `BankAccountsSection.tsx`): a Reconnect button per bank renews its consent there, keeping its transactions; highlighted when consent has expired or ends within 14 days; a refused sign-in shows "Bank not linked". Not clicked end to end.
- **Hugging Face recheck** (migration `20261207220000` on hosted, `ai_models.hf_checked_at` confirmed; `news-sync` v8, deployed after the column): a refusing repo is asked at most once a day, about 4 calls a day instead of 56. Local column applied via psql, not in local `schema_migrations`.
- `4ff1a919` Watchlist Stats & Year in Review (`src/components/ui/bar-list.tsx`, `src/pages/WatchlistFacts.tsx`, `src/pages/WatchlistDiary.tsx`, `src/features/watchlist/components/diary/YearReviewView.tsx`): stacked `BarList` rows, bar-attached column labels + dashed reference rules on Release decades and Monthly rhythm, interactive decade selection, `PlatformLogo` marks, `pt-4` toolbar clearance, Stats defaults to All roles with 2:3 editorial portrait frames.
- `4ff1a919` Watchlist Franchises (`src/features/watchlist/components/franchise/FranchiseCard.tsx`, `.../franchise/EntryList.tsx`, `src/pages/WatchlistFranchises.tsx`): expanded cards span full width (`lg:col-span-2`) in dense 2-column grids (`lg:grid-flow-dense`), 2-column `EntryList` when viewing, masked poster wash, title-first header, quieter badges, `pt-4` toolbar clearance.
- `7c9424b0` Sync cooldown countdowns (`src/hooks/useCooldown.ts` + `.test.ts`, `src/components/shared/CooldownCountdown.tsx`, `BankAccountsSection.tsx`, `BankSyncStatus.tsx`, `DashboardSurface.tsx`, `WatchlistPage.tsx`): static "Next sync HH:MM" labels across Finance and Watchlist are a live 1s countdown ("Sync in 12m 05s", `tabular-nums`).
**Uncommitted local edits (not pushed, not deployed, not visually verified in browser):**
- Discover For you as one grid, Discover two tabs only (`src/features/watchlist/discovery.ts` `forYouTiles` and `likelySeenStillPaging`, `discovery.test.ts`, `components/DiscoverySection.tsx`, `useDiscovery.ts` `skipMany` source, `useNotSeen.ts`, `src/theme/responsive.css`): recommendations and Likely seen take turns tile by tile and keep their places once loaded; the "All" layout, collapsible parts, "Have you already watched?" and "None of these" (with Undo) are deleted, so Likely seen pages only its automatic pool pages and an empty grid never walks the pool. `useDiscovery.ts` also holds a peer's uncommitted TV person-credit edits, which are not part of this and need their own commit.
**Pushed, not verified live:** Today's Out Now premiere check reads the loaded library instead of its own season/episode query (`WatchlistNews.tsx`, `useWatchlistNews.ts`, `watchlist-utils.ts`).
**Pushed, deployed, seen working on a manual sync (not yet by cron):** TrueLayer history fix: 403 on an old window ends the history import like 400/422 (Lloyds 403 handled at 21:48 UTC; all banks synced 21:54). All four expired consents reconnected by the owner (now to 2027-03-07); no duplicate accounts or transactions.

## Shipped on `origin/main`

- **Watchlist detail cinema facts, offline replay, title routing** (`20e1f970`, peer): offline edits replay through `set_watched`; title addresses use the history stack; writes `cinema_facts` and `announced`.
- **Stable Library sub-nav & faster tab switching** (`WatchlistPage.tsx`, `LanguageGroupedSections.tsx`): 48-card slicing keeps 600+ item shelves instant. **Watchlist Today scroll fix & unified Your Calendar** (`WatchlistNews.tsx`, `YourWeek.tsx`): ultrawide pane scrolling; 7-day strip with selected-day card.
- **Diary side-by-side calendar & GitHub heatmap** (`DiaryCalendar.tsx`, `DiaryHeatmap.tsx`, `WatchlistDiary.tsx`): month calendar + 52-week heatmap on `xl+`, list/calendar toggle.
- **Discover speed, 2-tab UX & personalisation** (`WatchlistNews.tsx`, `useDiscovery.ts`, `taste-profile.ts`, `useSiteWarmup.ts`): `Upcoming` and `For you` tabs; TV season ratings in taste; `discovery` and `collection-parts` persisted and warmed.
- **Favourites language & curated grid** (`library-query.ts`, `WatchlistFavourites.tsx`); **Year in Review & Stats polish** (`YearReviewView.tsx`, `WatchlistFacts.tsx`).
- Supabase audit batch A (`d0da0cc6`; `watchlist_up_next` dropped); API usage daily rollup (`0cb4bfc8`); monthly credit score reminder; News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).
## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-07 | 0 errors, 0 warnings (Reconnect, HF recheck, cooldown countdowns, For you grid) |
| `npm run typecheck` | 2026-12-07 | 0 errors (same edits) |
| `npm run typecheck:functions` + `test:functions` | 2026-12-07 | 0 errors; 158 passed (TrueLayer and news-sync Deno tests) |
| Vitest `src/features/finance` + `src/integrations/supabase` | 2026-12-07 | 22 files, 267 tests passed (Reconnect) |
| `npm run build` | 2026-12-07 | green (same edits) |
| Vitest `useCooldown.test.ts`; `src/features/watchlist/` | 2026-12-07 | 5 tests passed; 57 files, 769 tests passed (For you grid and cleanup) |
| `impeccable detect src/`; on `localhost:8081/watchlist` | 2026-12-07 | 0 anti-patterns in src (latest); 17 pre-existing findings on `/watchlist` |
| Reviewer (Opus) | 2026-12-07 | Reconnect and HF recheck: no bugs; risks fixed. Watchlist and TrueLayer diffs: no bugs; Watchlist cache risk accepted |
| Hosted cron + migrations | 2026-12-07 | overnight 12-06/07: all pg_cron jobs succeeded (200); `rollup_api_usage` wrote 177 rows; both migrations applied |
| `graphify update .` + floorplan refresh/build | 2026-12-07 | done for Reconnect, HF recheck, cooldown countdowns, For you grid and Discover cleanup |

## Still open / unverified

- **Bank Reconnect and Hugging Face recheck (shipped):** Reconnect's TrueLayer acceptance of stored `/data/v1/me` provider ids as `provider_id` is unverified; the first real Reconnect shows it (fallback: Connect Another Bank). The 1-day HF recheck is unverified until `news-sync` runs on v8 (first at 22:15 UTC).
- **Sync cooldown countdowns (pushed `7c9424b0`):** unit-tested and built, not visually verified in browser during an active cooldown.
- **Discover For you grid and cleanup (uncommitted):** signed-out browser check only (Upcoming and For you render, no collapse buttons, no console errors, no TMDB calls after the page settles); owner view (`+`, tick, `x`, `Skip these`) not checked in a browser. No likely-seen tile appeared, so the mixed-in behaviour is held by a unit test only.
- **Today library check, pushed:** Pages deploy and live behaviour not checked; write path unverified. Accepted risk: a cached library (up to 10 min / IDB) older than a sync can hide a premiere until refetch.
- **Migrations:** peer `20261206230000` reviewed for prerequisites only; `20261206220000` applied locally via psql (not in local `schema_migrations`, harmless). Batch A's live Discover Coming soon, finance ledger and `/dev` were not opened after deploy.
- **Not verified on live Pages or hardware:** Watchlist overhaul, Today scroll fix, Library card-contained scrolling, iOS Safari SW/back-swipe/focus, offline edit replay, iPhone Universal Link handoff, Travel EXIF upload.
- **Favourites backfill (hosted):** all 102 rows populated; `watchlist-cron-sync` still does not backfill standalone favourites not in `movies`/`tv_shows`.
- **Credit score reminder:** shipped, with a two-month lapse window (`alerts.ts` `CREDIT_SCORE_LAPSE_MONTHS`): a bureau whose latest score is 3+ months old goes quiet until a newer one is logged. Not seen live with real data. Unchecked: hosted `is_default` credit score template rows.
- **TrueLayer cron:** the 2026-12-08 05:00 UTC run is the first by cron since the 403 fix and the reconnects (HSBC and Amex continue their backfill).
- **Reviewer risks accepted, not fixed:** non-boundary failure on one source's old window freezes sibling sources' progress and `last_synced_at`; new source hitting boundary on first window is marked complete silently.

## Next (in order)

1. Check the 2026-12-08 05:00 UTC TrueLayer run (all banks synced, no 403s) and the next news-sync run (Hugging Face 401s at most once per repo per day).
2. On live Pages, confirm Today Out Now still lists unfinished premieres and the season-episodes request is gone.
3. Visually spot-check the pushed Watchlist edits (Stats, Year in Review, Franchises), the For you grid signed in as the owner (`+`, tick, `x`, `Skip these`), and the new sync cooldown countdowns.
4. Roadmap track: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), Finance tax-year decision.

## Blockers

- None.
