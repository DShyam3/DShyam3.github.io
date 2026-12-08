# State

Updated 2026-12-08. Branch `main` = `origin/main` at `3b61b219` + other sessions' uncommitted edits.

## Uncommitted (not pushed, not deployed)
- **For you order fix** (`useDiscovery.ts`, which also holds a peer's TV person-credit hunks): grid waits for both media's first pages. Lint, typecheck, 775 Watchlist tests green; the interleave not seen in a browser.
- **Prior/peer local edits:** `src/components/dot-matrix/` (`DotMatrixGlobe.css`, `hexGlRenderer.ts`, `mapSurface.ts`, `slippyTileAtlas*`), `src/contexts/WorkspaceInspectorContext.tsx`, `src/features/watchlist/` (`useDiscovery.ts`, `watchlist-shelves.ts`, `history-sources*`, `*.test.ts`), `FEATURES.md`.

## Pushed
- **2026-12-08:** Watchlist, Travel & About performance optimizations (1-call cascade TV deletes, optimistic watch/rating/state/franchise updates, `collection-parts` IndexedDB persistence, $O(1)$ lookups, `20261208180000_watchlist_indexes_and_triggers` + `tmdb-proxy` v33 + `watchlist-cron-sync` v58; memoized `routeStops`, shared `/countries.json` cache, in-place `travel-journal` cache patches + 8-worker `enrichItinerary`, `20261208195500_travel_journal_indexes` + `travel-photo` v7; `SemanticConstellation` cached theme tokens/hover refs, lazy `ResumeDialogs`, narrowed `site_content` invalidation). Backend live on Supabase; frontend pushed to GitHub Pages, unverified live signed in.
- **2026-12-08:** Travel globe Ocean floor (drained-ocean bathymetry) mode (`3b61b219`, `DotMatrixGlobe.tsx` wiring in `75529b0c`): AWS Terrarium DEM (`z=2..15`) with per-pixel 3D hillshading across both land hexes and a WebGL2 seabed mesh pass on 3D globe and 2D projections. Live Pages deploy not yet confirmed.
- **2026-12-08:** Recipe import from a link (schema.org/Recipe JSON-LD; Recipes add form, Source Link first) — code `28b6243e`, docs `9ead5673`. `links-metadata` v5 and `item-image` v6 deployed (verify_jwt true). Anon POST to both returns their own `{"error":"Unauthorized"}` 401, so they boot and refuse non-owners. **Shipped, deployed; not yet used in the live form (owner-only).** Not verified.
- **2026-12-08:** Calendar & Home orb polish (`YourWeek.tsx`, `Index.tsx`); Travel Flight Map, Chronological Replay & Wrapped (`8a8f396b`, migration `20261208160000` on hosted).
- **2026-12-07:** Travel read policies (`20261207230000`); Bank Reconnect (`truelayer-sync` v55); Hugging Face recheck (`20261207220000`, `news-sync` v8); TrueLayer 403 fix (`truelayer-sync` v54).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-08 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-08 | 0 errors |
| `npm run typecheck:functions` | 2026-12-08 | 0 errors (`deno check`) |
| `npm run test:functions` | 2026-12-08 | 176 passed |
| Vitest `src/collections` | 2026-12-08 | 50 passed |
| Vitest `src/components/dot-matrix/slippyTileAtlas.test.ts` | 2026-12-08 | 3 passed |
| Vitest (Travel + About + `rls-admin-check`) | 2026-12-08 | 14 files, 93 passed |
| `npm run build` | 2026-12-08 | green |
| `impeccable detect src/` | 2026-12-08 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-08 | updated |

## Still open / unverified
- **Recipe import:** deployed; the live Recipes add form not used signed in. First owner paste is the live check. GitHub Pages build for `28b6243e` / `9ead5673` not confirmed.
- **Watchlist performance:** hosted migration and edge functions are live; frontend changes are uncommitted and not on GitHub Pages. Optimistic toggles, cascade deletes and new triggers not tested live signed in.
- **Travel Flight Map & Wrapped (`8a8f396b`):** live Pages check and physical iPad check pending.
- **Bank Reconnect:** TrueLayer acceptance of stored `/data/v1/me` provider ids unverified until the first real Reconnect.
- **Sync cooldown countdowns (`7c9424b0`):** unverified live.
- **Discover For you (live) and nightly spin-off fix (`watchlist-cron-sync` v58):** spin-off unverified until a nightly log reads `Wikidata cache (Ns left): tv-spinoffs ... stored`; owner view (`+`, tick, `x`, `Skip these`) unchecked.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Owner: paste one recipe link into Recipes → Add and save it (first live use of recipe import).
2. Commit and push the Watchlist / Travel local work so GitHub Pages gets the frontend speedups. Peer hunks share `useDiscovery.ts`; check origin first.

## Blockers
- None.
