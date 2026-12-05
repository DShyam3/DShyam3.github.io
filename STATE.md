Updated 2026-12-05. Branch `main` pushed to `origin/main` with Watchlist Inspector 2B, site-wide pop-up inspector cards, season-aware details, rating heatmaps, season-aware trailer & OMDb sync, critic links via Wikidata, and Discover reload/skip fixes. Tree is clean.

## Live DB (2026-12-04/05)

- **YouTube trailer audit & repair:** Audited all 921 unique TV show & season trailer keys via YouTube oEmbed; cleared 13 dead/403 keys, fixed show-level / Season 1 trailers for *Percy Jackson* (`YbBAb0FxDbU`), *Black Mirror*, *Castlevania*, *Fleabag*, *Ginny & Georgia*, *The Summer I Turned Pretty*, *Dan Da Dan*, *Kaiju No. 8*, and cleared wrong-season S1 overrides on *Bungo Stray Dogs*, *Shangri-La Frontier*, and *Solo Leveling*. Left *New Girl*, *The Penthouse*, and *Warrior Nun* unchanged (no Season 1 trailer on TMDB).
- **Episode IMDb ratings backfilled & title-aligned** from IMDb's TSV dumps: 6,580 `tv_show_episodes` rows backfilled (aired regular-season coverage 9,053 → 13,114 / 13,505, 97.1%), plus 401 episodes across 27 count-mismatched shows repaired by title matching.
- **Critic links via Wikidata:** migration `20261204224500_watchlist_critic_links` pushed to hosted (`rt_id`, `metacritic_id`, `set_critic_links` RPC) and `watchlist-cron-sync` deployed; manual pass filled films 1,442 RT / 1,298 MC / 1,316 RT scores, shows 378 RT / 22 RT scores.

## Landed (2026-12-04/05)

- **Watchlist Inspector 2B, Pop-up Cards, Heatmaps, Season-Aware Details, Trailer/OMDb Sync, Critic Links & Discover Fixes** (pushed to `main`):
  - Site-wide centered `max-w-2xl max-h-[88dvh]` Radix Dialog inspector on desktop (`>= 768px`, Vaul bottom drawer `< 768px`) in `WorkspaceInspector.tsx` & `AppShell.tsx`.
  - Atmospheric Hero Banner with poster-overlay `▶` trailer button, bare score logos (`ScoreLogos.tsx`) linking to exact IMDb/TMDB/RT/MC pages (`rating-links.ts`), split-column Synopsis & Credits, single-row `LibraryActions`, scrollbar-free CSS Grid Season × Episode heatmap (incl. `SP` Specials) beside the active season's episode list, horizontal Best → Worst bar, and franchise heatmaps on `/watchlist/franchises`.
  - Per-season synopsis, top cast, and poster fetched via `useTMDB.getSeasonDetails` when switching seasons.
  - Discover suggestions (`DiscoverySection.tsx`) and franchise entry previews (`EntryPreviewDialog.tsx`) upgraded to the same Atmospheric Hero + poster-overlay trailer + split-column credits (`TmdbPreviewBody`) inside `WorkspaceInspector`.
  - Season-aware `pickTrailerKey(videos, targetSeason?)` and title-aware `matchOmdbSeasonEpisodes` in app + `watchlist-cron-sync` (deployed to hosted Supabase `yvtiybyuifkiwyrnjebe`).
  - All 4px spacing-grid violations fixed across `LibraryActions.tsx`, `RatingHeatmap.tsx`, `SeasonEpisodeList.tsx`, `TrailerButton.tsx`, `WatchlistDetailDialog.tsx`, `WatchlistDetailParts.tsx`.
- **Franchise picker spin-off group** (`005146cd`, pushed): shows Wikidata spin-off group on series without their own franchise.
- **Watchlist Discover ranking & shared answers** (`c4165a24`, pushed) & **Cool facts redesign** (`e0ff6958`, pushed).
- **Unified pull-cord theme toggle** (`bf136533`, `b737e7a1`), **Holiday Optimiser exact solver** & **Book leave picker contrast** (`fa120eae`, pushed).

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + `test:functions` + Vitest (`spacing-grid.test.ts` + `src/features/watchlist/`) + `build` | `main` (pushed) | 2026-12-05 | All green: lint 0/0, both typechecks clean, Deno tests clean, spacing-grid + Watchlist Vitest green, build green |
| `impeccable detect src/` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-05 | 0 anti-patterns (3 advisories); graphs refreshed |

## Still open / not verified

- **Pages deploy:** check GitHub Actions run for this push once complete.
- **Visual check on live Pages:** verify per-season synopsis/cast swap, Discover/franchise hero pop-ups, and Holiday Optimiser preferences on `/finance`.
- **Franchise picker, admin save:** sign in as admin, move Gen V to another franchise, confirm override saves and `/watchlist/franchises` regroups.
- **Discover review findings, unfixed** (`useDiscovery.ts`, reported by `reviewer`, not reproduced): You might like tile can vanish on boost before per-seed cap; Coming soon re-sorts after any answer; reset dialog counts owner answers + expired skips; Likely seen rarely shows rating-weighted people; `discovery-source`/`discovery-person` persist to IndexedDB past sign-out.
- **Real mobile device check:** iPhone/iPad (Travel map, pinch/touch, pull-cord touch drag, Safari at 200% zoom).
- **`npm run ship-check`** (2026-12-04): 2 pre-existing launch blockers (`airport-countries.data.ts:226` AWS-key pattern, `cross-spawn@7.0.6` advisory).

## Next

1. Confirm GitHub Pages deploy succeeds for this push, then visually verify Watchlist pop-up cards + season-aware details live.
2. Admin check of franchise picker save (Gen V) on Pages.
3. Pick next code track from `REHAUL_PLAN.md` (Travel hardening 8.F, `supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None.
