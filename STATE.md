Updated 2026-12-08. Branch `main` at `8a8f396b` = `origin/main` + unrelated peer/local edits.

**Pushed 2026-12-08:**
- **Your Calendar & Home orb polish** (`src/features/watchlist/components/YourWeek.tsx`, `src/pages/Index.tsx`): replaced muddy day-tile washes with crisp 1–3 activity dots, fixed Today circle/dot spacing, grouped `Week | Month` into a pill switch, and moved `ThinkingSphere` beside `Download CV` in `.home-mode-actions`. Not visually verified live.
- **Travel Flight Map, Chronological Replay & Travel Wrapped** (`8a8f396b`, `31_travel_journal.sql`, migration `20261208160000_travel_routes_and_flight_metadata.sql` applied to hosted, `build-airport-countries.mjs`, `airport-coords.data.ts`, `travel-routes.ts` + test, `travel-wrapped.ts` + test, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `TravelWrappedView.tsx`, `TravelWrappedDeck.tsx`, `TravelPage.tsx`, `Index.css`, `TravelImportDialog.tsx`, `TravelJournalEditor.tsx`, `journal-import.ts` + test, `useTravelJournal.ts`, `journal-types.ts`, `types.ts`): H3 hex-mapped mode-coded airports & great-circle arcs on 3D globe & 2D flat map, collision-avoided IATA pills, chronological Replay with Flightradar24-style aircraft silhouettes + Follow camera + `1x/2x` speed, `Wrapped` tab (bento + "Play Wrapped" slide deck), expanded Flighty CSV metadata + non-destructive re-import enrichment, completed-flight publishing, and iPad `.travel-dot-tooltip` fixed-height truncation fix. Also fixed `YearInHoursCard.tsx` (`yearHours().slices`).

**Pushed 2026-12-07:**
- **Travel read policies** (`20261207230000` on hosted); **Bank Reconnect** (`truelayer-sync` v55, not clicked end to end); **Hugging Face recheck** (`20261207220000`, `news-sync` v8, seen working 2026-12-08); **TrueLayer 403 fix** (`truelayer-sync` v54, seen working on 2026-12-08 05:00 UTC cron: 5 banks, 26 tx, 2 new, 0 errors).

**Hosted data fix, applied 2026-12-08; migration file uncommitted:** `20261208100000_clear_bulk_mark_watch_dates` via `supabase db push --linked` (prior values in `backups/watch-dates-2026-12-08.json`, local only).

**Uncommitted local edits (not pushed, not deployed):**
- Peer/prior session edits in `src/features/watchlist/`, `src/pages/WatchlistFinished.tsx`, `src/contexts/WorkspaceInspectorContext.tsx`, `REHAUL_HISTORY.md`.

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-08 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-08 | 0 errors |
| `npm run build` | 2026-12-08 | green (`airport-coords.data` code-split as lazy chunk) |
| Vitest `src/features/travel/` + RLS/grant tests | 2026-12-08 | 11 files, 68 passed |
| `impeccable detect src/` | 2026-12-08 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-08 | updated for Travel Flight Map, Replay & Wrapped |

## Still open / unverified
- **Travel Flight Map & Wrapped (`8a8f396b`):** live GitHub Pages deploy & physical iPad hardware check pending; no separate Opus reviewer pass run.
- **Bank Reconnect (shipped):** TrueLayer acceptance of stored `/data/v1/me` provider ids unverified until first real Reconnect.
- **Sync cooldown countdowns (pushed `7c9424b0`):** unit-tested and built, not seen live signed in.
- **Nightly TV spin-off fix (deployed v56):** unverified until next nightly log reads `Wikidata cache: tv-spinoffs ... stored`.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder with real data, Watchlist standalone favourites backfill.

## Next (in order)
1. Optional next Travel phase: `track_points` column + KML/GPX upload for actual flown tracks (and future ferry/train GPX files), plus optional FlightAware AeroAPI backfill if desired.
2. Ship remaining uncommitted Watchlist/TrueLayer work in separate commits.

## Blockers
- None.
