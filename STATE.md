Updated 2026-11-28. Local `main` and `origin/main` include the Travel Section 26.52 multi-resolution hex map (`120 km` → `1 km`), 8 map appearances, 6x6 slippy-tile streaming, live-location H3 hex highlight, idle-spin zoom-out, direct 6 km zoom optimization, and UI primitive 4px spacing-grid alignment. EDC card and import fixes (`74f86f57`) live via deployment `46163119122`.

## Closed

- **Direct zoom to 6 km** (committed and pushed to `main`). In six cold desktop Chrome runs across Topographic and Satellite, the 95th-percentile frame gap was 17 ms and the worst was 33 ms, with no long tasks. Earlier cold runs reached 83–133 ms. The settled globe used 14 draw calls instead of 156 and the screenshots matched pixel for pixel. Switching looks during loading passed. Physical phone timing remains unverified.
- **Travel Section 26.52: 2 km & 1 km hex tiers, 8 map appearances, 6x6 slippy-tile atlas, live-location H3 hex & idle-spin zoom-out** (committed and pushed to `main`): on-demand `res 7` (`2 km`) and `res 8` (`1 km`) H3 patches from `public/data/hex-vector-10m.bin`; theme-adaptive `Classic` default (light antique parchment, dark Prussian cyanotype blueprint), `Topographic` (AWS Terrarium DEM relief + `Lowland · Hills · 1,000 m · 2,500 m · Peaks` legend), `Satellite mosaic` (per-fragment satellite blend at deep zoom), `Street map`, `Night lights`, `Tactical recon`, `Military staff`, and `Tabletop realms`; zoom-preserving live-location H3 hex highlight across all 6 tiers; and exponential zoom-out to `1.0x` on idle spin. Vitest, `spacing-grid.test.ts`, lint, typecheck, build and graphical audits green.
- **EDC cards uniform; watch-history import reads the library** (`74f86f57`, pushed, live via deploy `46163119122`). EDC image frames clip tall cut-outs and titles reserve two lines. Signed out on Pages at 1280px all 13 cards are 304px tall with 217px frames; at 375px 249px with 162px frames; no clamped titles, no horizontal overflow, all 13 images load. Import matching and apply read the library directly (the provider's list was empty before its first read, or for good after a failed one, so library titles were re-added); a failed read stops with an error. Import fix verified locally only (revoked select, cleared IndexedDB: old code tried to add 3 existing titles, new code shows the error); not run on Pages; no unit test.
- **4px spacing grid: guard + shell** (`ec5872ac`, pushed): ratchet test `src/theme/spacing-grid.test.ts` with `spacing-grid-baseline.json` fails any new off-grid spacing; legacy counts may only go down. Shell (`WorkspaceRail`, `Header`, `NavMenu`, `CommandDock`, `WorkspaceInspector`, `Footer`, `surfaces.css`, `responsive.css`, `index.css`) computes 0 off-grid values at 1024x768; mobile menu checked at 375px. Rule recorded in `DESIGN_SYSTEM.md`.
- **4px spacing grid: home page** (`ec5872ac`, pushed): home selectors in `src/pages/Index.css` and `src/pages/Index.tsx` on the grid. Home measures 5 of 381 spacing values off-grid in the browser (was 218 of 435), all from shared `src/components/ui` primitives. Mobile 375px checked: no overflow, 44px tabs.

## Watchlist (pushed)

- **Started franchises only** (`adf3cb0b`, live via deploy `46136844637`; not checked on Pages): saved films are asked about, and `Not seen` offered, only in a franchise with a title watched or a series in progress and not stopped.
- **`Not seen` reads `Haven’t seen it`** (`912be21e`, live via deploy `46139260367`; not checked on Pages): pairs with `Seen it` on franchise rows, Likely seen tiles, the footer and the reset dialog.

## Travel (pushed)

- All three map looks mark visited cities and outline visited-country borders and coastlines. Topographic and Satellite refine through 120, 45, 17 and 6 km hexes. Full-resolution imagery loads on demand. Reduced motion applies view changes immediately and disables idle rotation.
- Eight map appearance styles, zoom-preserving live-location H3 hex highlighting, refined Topographic elevation legend labels, latitude-corrected 6x6 slippy-tile streaming, deep-zoom satellite blending, AWS Terrarium DEM relief streaming, surface color-scale legends.
- Local desktop Chrome max frame gaps, before → after: 367 → 17 ms (appearance switch), 200 → 17 ms (zoom in), 33 → 17 ms (zoom out), 17 → 17 ms (globe/flat). Phone frame timing and real iPhone/iPad gestures unverified.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` / `npm run typecheck` / `src/theme/spacing-grid.test.ts` | `main` | 2026-11-28 | Lint 0 errors, 0 warnings; typecheck passed; spacing-grid test passed (0 regressions, `DotMatrixGlobe.css` snapped to 4px grid) |
| `npm run lint` | spacing work | 2026-11-28 | 0 errors, 0 warnings |
| `npm run typecheck` / `npm run build` | spacing work | 2026-11-28 | Passed |
| `npm test` (Vitest) | spacing work | 2026-11-28 | 148 files, 3,255 pass in a clean worktree of HEAD plus the spacing commit only (149 / 3,259 in the shared tree). Use `--testTimeout=60000`: at 5s, heavy compute tests (hexDetail, hexMapData, hexRegions, holidays, uk-tax-calculator) time out under parallel load; all pass serially |
| `yes \| npx --yes impeccable detect src/` | spacing work | 2026-11-28 | 0 anti-patterns (1 pre-existing advisory) |
| Direct 6 km production build | 2026-11-28 local benchmark | 2026-11-28 | Lint, frontend and Edge Function typechecks, build and 90 Travel/map tests passed. Four fresh Chrome runs on the refreshed build with local tile fixtures peaked at 17 ms on both looks. |
| lint / typecheck / typecheck:functions / build | Travel task | 2026-11-28 | Passed, 0 errors, 0 warnings |
| `npm test` (Vitest) | Travel task | 2026-11-28 | 147 files, 3,245 pass |
| Travel / dot-matrix tests | Travel task | 2026-11-28 | 13 files, 90 pass |
| `npm run test:functions` (Deno) | `5791ffeb` | 2026-11-27 | 124 pass, 0 fail |
| `npm run typecheck:functions` | `5791ffeb` | 2026-11-27 | Passed |

## Still open / not verified

- **Inventory image swap:** six Inventory items had their image URL swapped on hosted Supabase to transparent pictures (Heroclip Medium, AirPods Pro 2, Pencil Pro, PlayStation 5, Audio X / Brane, Mac Mini M4). Copies made 2026-11-28 09:28 UTC, all six `transparent`, no failures; each seen as a clean cut-out on Pages signed out (PS5, Audio X, Mac Mini only under the Wishlist ownership filter; Mac Mini copy is 280x112, slightly soft). 20 items have no clean transparent source online (clothing, white-on-white skincare, niche gear). Undo SQL: `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-RZ9D0C/181a6623-e16e-4406-a702-bc4c46cd1a3e/scratchpad/inventory-image-undo.sql` (scratch, may be cleared).
- **Watchlist screens, local copy of hosted data:** checked locally: Diary, edit date, Year in Review, Franchises, Favourites, Finished, Cool facts, Paused label, scores, rating picker and rate-it prompt, favourite, watched-date menu. Not checked: Discover, Add, Seen it, Not interested (need TMDB, hosted only), and the signed-out public rating read. Data: 1,346 episodes bulk-marked watched on 18 Nov (e.g. all of Breaking Bad) make the "1039h 56m" busiest day; setting them to date unknown is the owner's call. Library visibility select: `aria-label` added (`da3db071`, pushed; checked signed in on the 8081 local stack: name set, 44px, 2px focus outline on Tab; not checked on Pages, admin-only; no screen reader run).
- **Stash:** `stash@{0}` (autostash from the ~12:35 `git pull --rebase --autostash`) is kept as a backup; drop the stash only once each session has confirmed its work is in the tree.
- **Spacing grid:** 798 off-grid values remain across legacy files (finance 493 in 43 files, travel half of `Index.css` 20); `src/components/ui` primitives and `DotMatrixGlobe.css` are aligned and guarded by `src/theme/spacing-grid.test.ts`. CSS `round()` gutters need Chrome 125+ / Safari 15.4+ / Firefox 118+; older browsers get a fixed 1rem gutter from the `@supports not (width: round(1px, 1px))` fallback (untested on one). Signed-in pages and real devices not checked.
- **Discover collapsible (`c6f410b1`):** unverified with real Discover data (dev server on 8089 had no TMDB CORS, so only failure states were seen); Undo focus fallback needs Likely seen data; real devices. Discover order on owner data is also unchecked (REHAUL_PLAN.md item 6). Verified on a dev server: click/Space/Enter toggle, `aria-expanded`, focus ring, reload persistence, picker-alone forces open, 2400px two-column grid, 44px touch target, no React warnings.
- **Discover empty-section fix (`a486dcae`, live):** on Pages signed out, Likely seen filled after about 2 minutes (call pacer's rate); saved-film cards with `Seen it` / `Not seen` seen on Pages, writes not exercised. Focus loss when a card's last answer removes it is not fixed. The console 404 was `GET /rest/v1/image_cache`, before that table existed on hosted Supabase (last seen 2026-11-27 11:16 UTC).
- **Freeze report (2026-11-28):** owner saw page and Chrome tab switching freeze. Signed out on Pages, Discover had no long task over 99 ms in 70 s; with the full library (1,949 titles, 14,167 episodes) `libraryLookup` takes 17 ms, taste profile 11 ms. Mac at load average 115 (Codex, WindowServer, Antigravity, a VM). Signed-in paths unmeasured; owner to check Chrome's Task Manager next time.
- **Ponytail audit follow-ups:** Monolith splits (#18) and `src/lib/finance/llm.ts` removal intentionally deferred.
- **Real devices and signed-in checks:** iPhone/iPad map pinch zoom and touches; live owner-signed-in checks of `/watchlist/franchises`, `/watchlist/facts`, dead-link failures, manual TV sync, Inventory and Links. Cleaned card images, image pruning and the Finance profile-switch notice are live on Pages, not checked signed in.
- **Hosted migration drift:** hosted records seven versions the repo lacks, so `supabase db push` refuses until repaired (owner's call; REHAUL_PLAN.md database follow-ups).

## Next

1. Check Discover collapse on Pages signed in with real data, including the Undo focus fallback.
2. Verify map appearance on iPhone/iPad; open Inventory and Links signed in on Pages.
3. Continue 4px migration: `src/components/ui` primitives (Button sm), then non-finance features, then finance.

## Blockers

None blocking. `floorplan` and `graphify update .` are current.
