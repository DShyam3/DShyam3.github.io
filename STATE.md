Updated 2026-12-05. Branch `main` (local, ahead of `origin/main` by merge of `4b8d3e99` Watchlist Step 1).

## Live DB & Edge Functions (2026-12-05)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261205180000_watchlist_watch_links` (backfilled 1,687 Wikidata + 84 TMDB homepage + 89 Streaming Availability rows), `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed:** `watchlist-cron-sync` (platforms, Wikidata + TMDB homepage + Streaming Availability deep links paced at 1 req/sec), `news-sync` (review fixes `a054839f`), `travel-photo`.

## Landed on `main` (2026-12-05)

- **Watchlist Step 1 (`4b8d3e99`, merged into `main`, not yet pushed):** steady detail views, offline shell & Service Worker (`scripts/service-worker.js`, `src/lib/service-worker.ts`), 30-day IndexedDB cache + ratings persistence, idempotent offline edit queue (`offline-edits.ts`), and shareable title & Library shelf/filter URLs (`useTitleInAddress.ts`) with Back restoration.
- **Hygiene & Finance (`584d118a`, pushed):** `ship-check` 90/100 (0 blockers), missing composite keys/indexes in `40_finance.sql`, preserved `linkedAccountId` on budget edit.
- **Watchlist streaming subscriptions & deep links (`3d7b453a`–`cbd913b1`, pushed):** owner-only `ServicesPopover`, `Watch online` + muted provider logo, clickable hero logo, direct UK deep links across 10 platforms.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + `npm test` (161 files / 3356 tests) + `build` + `impeccable detect src/` | `4b8d3e99` (worktree) | 2026-12-05 | All green: lint 0/0, both typechecks clean, 3356 tests green, build green, 0 anti-patterns |
| `ship-check` + `lint` + `typecheck` + `rls-admin-check.test.ts` + `build` | `584d118a` (pushed) | 2026-12-05 | `ship-check` 90/100 (0 blockers), all green |

## Still open / unverified

- **Watchlist Step 1 (merged locally, not pushed):**
  - Two deferred reviewer items in `REHAUL_PLAN.md`: bind offline queue to a user id with an age limit; share one detail-field mapping.
  - Unverified on real hardware: iOS Safari SW/back-swipe/focus, real network-offline replay against live Supabase, offline-admin flag after expired token.
- **News (`a054839f`):** speed figures are estimates; Anthropic has no RSS feed; ~12 open repos give HF 401; HF deadline path unexercised.
- **Watchlist subscriptions live check:** confirm iPhone Universal Link handoff across Prime Video, Netflix, Apple TV+, Disney+.
- **Previous Pages / mobile live checks:** Travel 8.F signed-in photo EXIF check; iPhone/iPad check (Travel map, pull-cord touch drag, Safari 200% zoom).

## Next

1. `REHAUL_PLAN.md` "Watchlist as one place": 7 tabs → 4 hubs (`Today · Library · Discover · Diary`) + `Tonight` backlog picker.
2. Push `main` once Step 2 lands and all checks pass.

## Blockers

None.
