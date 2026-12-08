Updated 2026-12-08. Branch `main` = `origin/main` (`15f4e39f`) at `a1287b87` (Discover For you + nightly spin-off, pushed; Pages deploy green 2026-12-08) + uncommitted local edits.

**Pushed 2026-12-07:**
- **Travel read policies** (`20261207230000` on hosted); **Bank Reconnect** (`truelayer-sync` v55, not clicked end to end); **Hugging Face recheck** (`20261207220000`, `news-sync` v8, seen working 2026-12-08); **TrueLayer 403 fix** (`truelayer-sync` v54, seen working on 2026-12-08 05:00 UTC cron: 5 banks, 26 tx, 2 new, 0 errors).

**Hosted data fix, applied 2026-12-08; migration pushed in `15f4e39f`:** `20261208100000_clear_bulk_mark_watch_dates` via `supabase db push --linked` (prior values in `backups/watch-dates-2026-12-08.json`, local only).

**Uncommitted local edits (not pushed, not deployed, not visually verified in browser):**
- **Travel Flight Map & Travel Wrapped** (`supabase/schemas/31_travel_journal.sql`, migration `20261208160000_travel_routes_and_flight_metadata.sql` applied to hosted 2026-12-08 via `supabase db push --linked` (file uncommitted), `scripts/build-airport-countries.mjs`, `airport-coords.data.ts`, `travel-routes.ts` + test, `travel-wrapped.ts` + test, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `TravelWrappedView.tsx`, `TravelWrappedDeck.tsx`, `TravelPage.tsx`, `Index.css`, `TravelImportDialog.tsx`, `TravelJournalEditor.tsx`, `journal-import.ts` + test, `useTravelJournal.ts`, `journal-types.ts`, `types.ts`): great-circle route overlay on 3D globe & 2D flat map with Year/Decade/All-time and transport-mode filters; `Wrapped` tab with bento dashboard + "Play Wrapped" slide deck; expanded Flighty CSV metadata (`carrier`, `service_number`, `vehicle_type`, `cabin`, private `seat`, arrival `delay_minutes`) with non-destructive re-import enrichment; DB constraint updated so completed flights can be published while planned/cancelled flights and `seat` stay private; fixed iPad/touch `.travel-dot-tooltip` height & ellipsis truncation so long place/route titles never shift or resize the globe.
- **Peer TV person credits** (`history-sources.ts` + test, 8 hunks in `useDiscovery.ts`): left out of `a1287b87`; still uncommitted.

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-08 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-08 | 0 errors (`YearInHoursCard.tsx` fixed) |
| `npm run build` | 2026-12-08 | green (`airport-coords.data` code-split as lazy chunk) |
| Vitest `src/features/travel/` + RLS/grant tests | 2026-12-08 | 11 files, 68 passed |
| `impeccable detect src/` | 2026-12-08 | 0 anti-patterns |
| `npm run typecheck:functions`; `test:functions` | 2026-12-08; 12-07 | clean; 159 passed |
| `graphify update .` + floorplan refresh/build | 2026-12-08 | updated for Travel Flight Map & Wrapped |

## Still open / unverified
- **Travel Flight Map & Wrapped (uncommitted):** migration `20261208160000_travel_routes_and_flight_metadata.sql` applied to hosted (file still uncommitted); not yet visually verified in browser or on iPad hardware; no Opus reviewer pass yet (required before commit since it touches DB schema + 3+ files).
- **Bank Reconnect (shipped):** TrueLayer acceptance of stored `/data/v1/me` provider ids unverified until first real Reconnect.
- **Sync cooldown countdowns (pushed `7c9424b0`):** unit-tested and built, not seen live signed in.
- **Discover For you (pushed `a1287b87`, live):** Opus reviewer pass done, its fixes in; not re-reviewed after the fixes. Live signed-out check 2026-12-08: For you shows 17 films, no series, no Likely seen, no franchise cards -- traced to data, not the commit: 0 of 181 loaded series recommendations and all Likely seen people/pool titles are already in the library or answered (3,901 known keys), consensus needs 2 of 7 seeds to agree, and every missing franchise title is Not interested. Open bug (pre-existing): recommendations record order as pages arrive, so films land before series when the film page is faster. Owner view (`+`, tick, `x`, `Skip these`) unchecked.
- **Nightly TV spin-off fix (`watchlist-cron-sync` v57 live, matches `a1287b87`):** unverified until a nightly log reads `Wikidata cache (Ns left): tv-spinoffs ... stored`.
- **TrueLayer backfill (pushed `505651a0`, `truelayer-sync` v56 live):** first 05:00 UTC run on v56 not yet seen.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder with real data, Watchlist standalone favourites backfill.

## Next (in order)
1. Run an Opus reviewer pass and commit Travel Flight Map & Wrapped (including migration `20261208160000_travel_routes_and_flight_metadata.sql`, already applied to hosted) + iPad tooltip fix.
2. Read the next nightly log for `tv-spinoffs ... stored` and the 05:00 UTC TrueLayer run on v56.
3. Commit the peer TV person-credit work (`history-sources.ts`, its hunks in `useDiscovery.ts`).
4. Once `YearInHoursCard.tsx` is fixed, verify Travel Routes overlay + Wrapped + Play Wrapped deck + owner For you in a live browser.

## Blockers
- None.
