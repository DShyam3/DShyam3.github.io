Updated 2026-12-05. Branch `main` (local, ahead of `origin/main` by Watchlist Step 1 merge `89a0b39b` + Step 2 4-hub nav & Tonight backlog picker; not yet pushed).

## Live DB & Edge Functions (2026-12-05)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261205180000_watchlist_watch_links` (backfilled 1,687 Wikidata + 84 TMDB homepage + 89 Streaming Availability rows), `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed:** `watchlist-cron-sync` (platforms, Wikidata + TMDB homepage + Streaming Availability deep links paced at 1 req/sec), `news-sync` (`a054839f`), `travel-photo`.

## Landed locally on `main` (not yet pushed)

- **Watchlist Step 1 (`4b8d3e99`, merged via `89a0b39b`):** steady detail views, offline shell & Service Worker (`scripts/service-worker.js`, `src/lib/service-worker.ts`), 30-day IndexedDB cache + ratings persistence, idempotent offline edit queue (`offline-edits.ts`), and shareable title & Library shelf/filter URLs (`useTitleInAddress.ts`) with Back restoration.
- **Watchlist 4-hub nav & Tonight backlog picker:**
  - Replaced 7 top-level tabs with **4 hubs** (`Today · Library · Discover · Diary`) in `WatchlistNav.tsx`, `src/apps/manifests.ts`, and `src/apps/routes.tsx`. Added `/watchlist/discover`, renamed `News` → `Today`, added 1-click `LibrarySubNav` (`Active · Finished · Favourites · Franchises`) across Library views, and unified `Diary · Year in Review · Stats` across `WatchlistDiary.tsx` and `WatchlistFacts.tsx` (preserving all existing URLs).
  - Added deterministic backlog picker `tonight-picker.ts` (+ `tonight-picker.test.ts`) and `TonightSection.tsx` at the top of `Today`: leads with an in-progress series (`Continue`) + saved `To watch` picks ranked by `TasteProfile`, aggregate scores, available time (`Any length`, `≤ 60m`, `≤ 90m`, `≤ 2h`), and active UK subscriptions (`My services`), with `Another pick` rotation and 24-hour local `Not tonight` snoozing.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + Vitest Watchlist (54 files / 742 tests) + `manifests.test.ts` + `spacing-grid.test.ts` + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (local) | 2026-12-05 | All green: lint 0/0, typecheck clean, 742+ tests green, build green, 0 anti-patterns |

## Still open / unverified

- **Not yet pushed to `origin/main`:** Watchlist Step 1 merge + 4-hub nav & Tonight picker are local on `main` pending commit/push.
- **Deferred from Step 1 review (`REHAUL_PLAN.md`):** bind `offline-edits.ts` queue to user id with 30-day age limit; share one detail-field mapping between `title-details-query.ts` and `WatchlistContext.tsx`.
- **Unverified on real hardware:** iOS Safari SW/back-swipe/focus, real network-offline edit replay against live Supabase, iPhone Universal Link handoff, Travel 8.F photo EXIF upload, and rendered browser spot-check of the new 4-hub nav + `Watch Tonight` card layout.
- **News (`a054839f`):** speed figures are estimates; Anthropic has no RSS feed; ~12 open repos give HF 401; HF deadline path unexercised.

## Next

1. Commit & push `main` (once approved) so Step 1 + 4-hub nav + `Watch Tonight` go live on Pages.
2. Next in `REHAUL_PLAN.md` "Watchlist as one place": **Title details filled in** (discarded OMDb/TMDB fields), **Announced, not dated**, and **Diary heatmap + episode spoiler guard**.

## Blockers

None.
