Updated 2026-12-08. Branch `main` at `8a8f396b` + Travel tracks/30cm/Res 9-10/Replay HUD commit pending push + unrelated peer edits.

**Pushed 2026-12-08 (`8a8f396b` + next commit):**
- **Travel Flight Map, Chronological Replay, Tracks, 30cm Zoom, Res 9-10 & Travel Wrapped** (`20261208160000` & `20261208173000` applied to hosted, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `hexDetail.ts`, `hexLevels.ts`, `globeHelpers.ts`, `slippyTileAtlas.ts`, `travel-tracks.ts` + test, `TravelItineraryDetail.tsx`, `TravelWrappedView.tsx`, `TravelWrappedDeck.tsx`, `TravelPage.tsx`, `Index.css`, `TravelImportDialog.tsx`, `TravelJournalEditor.tsx`, `journal-import.ts`, `YearInHoursCard.tsx`): H3 Res 3..10 (down to 350 m / 130 m synthesized on demand), 30 cm Esri z=19 satellite zoom + z+1 child-tile fallback, local KML/GPX/FR24 CSV track upload & rendering, mode-coded H3 airport/hub hexes + collision-avoided IATA pills, chronological Replay with Flightradar24 aircraft silhouettes + MarineTraffic vessel markers + Follow camera + live Flight Details HUD + `1x/2x` speed, `Wrapped` tab (bento + Play Wrapped deck), expanded Flighty CSV enrichment, completed-flight publishing, and iPad tooltip fix.

**Pushed 2026-12-07:**
- **Travel read policies** (`20261207230000` on hosted); **Bank Reconnect** (`truelayer-sync` v55, not clicked end to end); **Hugging Face recheck** (`20261207220000`, `news-sync` v8, seen working 2026-12-08); **TrueLayer 403 fix** (`truelayer-sync` v54, seen working on 2026-12-08 05:00 UTC cron).

**Hosted data fix, applied 2026-12-08; migration file uncommitted:** `20261208100000_clear_bulk_mark_watch_dates` via `supabase db push --linked` (prior values in `backups/watch-dates-2026-12-08.json`, local only).

**Uncommitted local edits (not pushed, not deployed):**
- Peer/prior session edits in `src/features/watchlist/`, `src/pages/Index.tsx`, `src/pages/WatchlistFinished.tsx`, `src/contexts/WorkspaceInspectorContext.tsx`, `REHAUL_HISTORY.md`.

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-08 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-08 | 0 errors |
| `npm run build` | 2026-12-08 | green |
| Vitest `src/features/travel/` + RLS/grant tests | 2026-12-08 | 12 files, 73 passed |
| `impeccable detect src/` | 2026-12-08 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-08 | updated for Res 9-10, tracks & Replay HUD |

## Still open / unverified
- **Travel tracks, 30cm zoom, Res 9-10 & Replay HUD:** live GitHub Pages deploy & physical iPad hardware check pending; no separate Opus reviewer pass run.
- **Bank Reconnect (shipped):** TrueLayer acceptance of stored `/data/v1/me` provider ids unverified until first real Reconnect.
- **Sync cooldown countdowns (pushed `7c9424b0`):** unit-tested and built, not seen live signed in.
- **Nightly TV spin-off fix (deployed v56):** unverified until next nightly log reads `Wikidata cache: tv-spinoffs ... stored`.

## Next (in order)
1. Optional: add Favourites & Stays hex layers and a unified Layers menu on `/travel`.
2. Ship remaining uncommitted Watchlist/TrueLayer work in separate commits.

## Blockers
- None.
