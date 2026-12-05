Updated 2026-12-05.

## Branch

- `worktree-watchlist-steady-offline`, worktree `.claude/worktrees/watchlist-steady-offline`, based on `main` at `a054839f`.
- Step 1 below is COMMITTED on this branch only. Not pushed, not merged, not on `main`, not on Pages.
- No migration in this tree (`git status -- supabase` is empty).

## Last green checks (2026-12-05, in the worktree)

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | green |
| `npm run typecheck:functions` | green |
| `npm test` | 161 files / 3356 tests green |
| `npm run build` | green |
| `impeccable detect src/` | 0 anti-patterns. Rendered `/watchlist/library` shows 4 older findings (the opening splash's blinking cursor and border accents), not from this work |

Re-run 2026-12-05 after the reviewer fixes, just before the commit. Tests: 161 files / 3356 tests.

## Closed on this branch (committed, not pushed)

- Watchlist build-order step 1: steady detail view, offline shell and data, offline edit queue, title and Library addresses with Back restore.
- Reviewer (Opus) pass over the diff. Its findings are fixed in the same commit: the queue clears after online writes; a 22/23 error code drops an edit, other codes keep it; fresh details replace cached ones; replay runs every 30 s and on regaining focus; queued ratings show at once; a forced cache flush is kept; visitors don't read details; title-address cleanup (stale `?title=`, no self-opening cards, no pop after reload); SW cache write off the response path; the offline-admin flag is bound to the user id; `shelf=finished` is refused; Latin fonts only are precached (20 files, 178 kB, was 48 / 392 kB); search writes the address after a 300 ms pause.
- Preview spot-check after fixes: open/Back, reload reopens, Escape after reload replaces (no history step), stale title dropped, 5 keystrokes = 1 replaceState.
- Docs: FEATURES.md Watchlist section, REHAUL_HISTORY.md entry (2026-12-05), DESIGN_SYSTEM.md "Detail views hold their size".

## Still open on this work

- Push and merge: not done, not asked. Before pushing, check `git log origin/main..HEAD` and fetch for peer sessions.
- Two reviewer items deferred to REHAUL_PLAN.md ("Left from step 1's review"): bind the offline queue to a user id with an age limit; share one detail-field mapping.
- floorplan refresh: there is no `floorplan/` in this worktree. Run `refresh.mjs` and `build.mjs` in the main checkout after merge.

## Unverified (carry forward as unverified, not passed)

- iOS Safari: service worker, back swipe, focus restoration.
- Real network-offline run against Supabase: only the local preview server was stopped.
- Replay of offline edits against the live database: no admin session in the preview. Covered by mocked unit tests only.
- Offline-admin flag after an expired token (now bound to the user id; still not run for real).
- Season-detail swap on localhost: tmdb-proxy only allows the production origin (pre-existing).

## Next

1. REHAUL_PLAN.md "Watchlist as one place", item 1 (seven tabs to four; News renamed Today), after the owner decides push/merge.
2. Then items 2-5 of that section, in order.

## Carried over (still open, not touched by this work)

- Watchlist subscriptions live check (main): after Pages deploys, admin Services popover; Tulsa King shows `Watch online` + muted Paramount+; sync backfills `platforms[]`; iPhone Universal Links for Prime Video, Netflix, Apple TV+ and Disney+.
- News (main, `d3b3d557` / `a054839f`): six reviewer findings not fixed and not decided (`local-fit.ts` RTX label, `gigabytes` 2x16GB, RAM-spill verdict, disabled-source headlines kept 180 days, HF lookup has no deadline, Arena offset duplicates).
- Previous Pages live checks: footer scroll lock, rounded-card scrollbars, per-season synopsis swap, Discover hero pop-ups, Franchise picker save, Holiday Optimiser on `/finance`.
- Travel 8.F: production signed-in photo upload EXIF check through `travel-photo`.
- Real mobile device check: iPhone/iPad (Travel map, pinch, pull-cord drag, Safari at 200% zoom).

## Live DB & functions (main, 2026-12-05)

- Migrations pushed: `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- Deployed: `watchlist-cron-sync`, `news-sync`, `travel-photo`.

## Blockers

- None recorded for this work.
