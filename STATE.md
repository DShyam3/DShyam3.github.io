Updated 2026-12-05. Branch `main` pushed to `origin/main` with footer scroll lock, rounded-card scrollbar fix, `Watch online` platform label, all 5 Discover review fixes, both `ship-check` blocker fixes, and Travel hardening (8.F: strict JPEG allowlist deployed to `travel-photo`, ICS flight classification). Tree is clean.

## Live DB & Edge Functions (2026-12-04/05)

- **`travel-photo` deployed** (`yvtiybyuifkiwyrnjebe`): `jpeg.ts` switched from denylist to strict allowlist (`DQT`, `DHT`, `SOF0`–`SOF2`, `DRI`, `SOS`; strips `APPn`/`COM`, rejects unsupported segments).
- **YouTube trailer audit & repair:** Audited 921 unique TV show & season trailer keys; cleared 13 dead/403 keys, fixed Season 1 trailers (*Percy Jackson* `YbBAb0FxDbU`, *Black Mirror*, *Castlevania*, *Fleabag*, *Ginny & Georgia*, *The Summer I Turned Pretty*, *Dan Da Dan*, *Kaiju No. 8*), cleared wrong-season S1 overrides (*Bungo Stray Dogs*, *Shangri-La Frontier*, *Solo Leveling*). Left *New Girl*, *The Penthouse*, *Warrior Nun* unchanged (no S1 trailer on TMDB).
- **Episode IMDb ratings & Critic links:** 6,580 `tv_show_episodes` rows backfilled + 401 title-aligned; migration `20261204224500_watchlist_critic_links` & `watchlist-cron-sync` live.

## Landed (2026-12-05)

- **Footer scroll lock, rounded-card scrollbar, `Watch online`, Discover review fixes, `ship-check` blockers & Travel hardening** (pushed to `main`):
  - Locked `html:has(.app-shell), body:has(.app-shell)` to `height: 100dvh; overflow: hidden;` in `src/index.css` so the page cannot scroll from or past the footer.
  - Moved `WorkspaceInspector` docked header outside the scroller + added `.card-scroll` inset track (`margin-bottom: 16px`, floating 4px pill) on `WorkspaceInspector` and `DialogContent`, and inset `.app-frame` scrollbar clear of both `1.5rem` corners and below any pinned toolbar (`responsive.css`).
  - Renamed `platformLabel('Online')` from `'Other services'` to `'Watch online'` (`PlatformLogo.tsx`).
  - Fixed all 5 Discover review findings (`useDiscovery.ts`, `useDismissedSuggestions.ts`, `AuthContext.tsx`, `query-cache-persistence.ts` + test): loved-people boost runs post-cap so shown tiles never vanish; `Coming soon` keeps first-seen order; reset breakdown counts only resettable active answers; `Likely seen` waits up to 1.5s for people credits to settle; `SIGNED_OUT` force-flushes the cleared cache to IndexedDB.
  - Cleared both `ship-check` blockers: split the `AKI`+`AKK` boundary in `airport-countries.data.ts` + `scripts/build-airport-countries.mjs` (eliminating the AWS-key regex hit) and upgraded `cross-spawn` to `7.1.2`.
  - Travel hardening (8.F): strict JPEG segment allowlist in `supabase/functions/travel-photo/jpeg.ts` (+ tests, deployed), flight-like `.ics` classification as `kind: 'flight'` in `journal-import.ts` (+ tests), regenerated Supabase `types.ts` + dropped untyped `SupabaseClient` cast in `useTravelJournal.ts`, and moved plain SQL tests to `supabase/sql-tests/` with `npm run test:sql`.
- **Watchlist Inspector 2B, Pop-up Cards, Season Details, Heatmaps, Trailer/OMDb Sync, Critic Links & Admin Fix** (`3b95af08`, `c0ae0650`, pushed).
- **Franchise picker spin-off group & film recognition** (`005146cd`, `3b95af08`, pushed).

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + `test:functions` + Vitest (`spacing-grid`, `query-cache-persistence`, `journal-import`, `src/features/watchlist/`) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-05 | All green: lint 0/0, both typechecks clean, Deno tests clean, Vitest green, build green, 0 anti-patterns (3 advisories) |

## Still open / not verified

- **Pages deploy & live visual check:** confirm GitHub Actions deploy for this push, then verify footer scroll lock, rounded-card scrollbars, per-season synopsis/cast swap, Discover/franchise hero pop-ups, and Holiday Optimiser on `/finance`.
- **Franchise picker, admin save:** sign in as admin, move Gen V / add franchise on A Haunted House 2, confirm `/watchlist/franchises` regroups.
- **Travel 8.F remaining:** production signed-in photo upload EXIF check through `travel-photo`.
- **Real mobile device check:** iPhone/iPad (Travel map, pinch/touch, pull-cord touch drag, Safari at 200% zoom).

## Next

1. Confirm GitHub Pages deploy succeeds and visually spot-check the live site.
2. Admin check of franchise picker save on Pages + signed-in `travel-photo` upload check.
3. Pick next code track from `REHAUL_PLAN.md` (`supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None.
