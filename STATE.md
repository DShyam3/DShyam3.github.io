# State

Updated 2026-12-08. Branch `main` pushed to `origin/main` (clean working tree).

## Pushed
- **2026-12-08:** Travel World Flags & Capitals card + violet World Capital hexes (`CountryFlagsDialog.tsx`, `CountryFlagsDialog.test.ts`, `TravelPage.tsx`, `useContinentMap.ts`, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `public/countries.json`, `responsive.css`, `FEATURES.md`): seamless `24/250` trigger opens full-colour 250-flag & capitals modal (visited framed in brass with inline check beside ISO code, searchable by name/capital/code, `All`/`Visited`/`Unvisited` filter); `Capitals` toggle renders all 245 world capitals as violet H3 hexes on 3D globe and 2D flat maps with a legend swatch; fixed `:where(.ui-hit-area) { position: relative; }` in `responsive.css`. Pushed to GitHub Pages; live deploy not yet confirmed.
- **2026-12-08:** Bathymetry map surface, Travel journal indexes, and Watchlist performance updates (`7a11c7e5`, `89d768cc`, `3b61b219`). Backend live on Supabase; frontend on GitHub Pages, unverified live signed in.
- **2026-12-08:** Recipe import from a link (`28b6243e`, docs `9ead5673`); `links-metadata` v5 and `item-image` v6 deployed (`verify_jwt` true). Not yet used in the live form (owner-only).
- **2026-12-08:** Calendar & Home orb polish (`YourWeek.tsx`, `Index.tsx`); Travel Flight Map, Chronological Replay & Wrapped (`8a8f396b`, migration `20261208160000` on hosted).
- **2026-12-07:** Travel read policies (`20261207230000`); Bank Reconnect (`truelayer-sync` v55); Hugging Face recheck (`20261207220000`, `news-sync` v8); TrueLayer 403 fix (`truelayer-sync` v54).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-08 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-08 | 0 errors |
| `npm run build` | 2026-12-08 | green |
| Vitest `src/features/travel/` + `spacing-grid.test.ts` | 2026-12-08 | 13 files, 68 passed |
| `impeccable detect src/` | 2026-12-08 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-08 | updated |

## Still open / unverified
- **Travel World Flags card & Capital hexes:** pushed; live GitHub Pages deploy not yet confirmed.
- **Recipe import:** deployed; live Recipes add form not used signed in.
- **Watchlist performance & For you order fix:** pushed; not tested live signed in.
- **Travel Flight Map & Wrapped (`8a8f396b`):** live Pages check and physical iPad check pending.
- **Bank Reconnect / Sync cooldowns / Nightly spin-off fix (`watchlist-cron-sync` v58):** unverified live.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Owner: verify `/travel` live on GitHub Pages once the deploy finishes (World flags card + purple capital hexes).
2. Owner: paste one recipe link into Recipes → Add and save it (first live use of recipe import).

## Blockers
- None.
