Updated 2026-11-28. Branch `main`; HEAD and `origin/main` are `a0b4890a` (pushed, Pages deploy succeeded). Uncommitted in the tree: the 4px follow-ups under In progress, plus other sessions' edits to `REHAUL_PLAN.md` and `STATE.md`. Other sessions' open items are unchanged below.

## In progress

- **4px spacing follow-ups: local, UNCOMMITTED.** Live bug in `a0b4890a`: `Button` size `sm` was `py-2`, which with the outline variant's 1px border renders 38px, not 36px (about 50 outline small buttons). Local fix `py-1` measures 36px. Also uncommitted: dropdown and select rows `[@media(pointer:coarse)]:min-h-11` (44px on a 375px touch viewport, 32px with a mouse); `space-y-0` on two flex-row CardHeaders in `DashboardSurface.tsx`; dead `h-4` and repeated badge padding removed in `TransactionsTab.tsx`; `DESIGN_SYSTEM.md` spacing bullet (min-h on wrapping chips and rows, border counts toward min-h, 44px touch rows); baseline lowered by 1.
- **Next step: commit and push these** (the 38px bug stays live until then). Check for peer sessions' uncommitted work first.
- Visible changes: Badge and MetricTile delta chip 22px -> 20px; a wrapped Badge has no vertical padding (accepted). Not checked: signed-in finance pages, real devices.

## Closed

- **4px spacing grid, first pass** (`a0b4890a`, live): this session's `src/components/ui` edits landed in another session's commit. Every spacing class in `src/components/ui/*` and `src/components/shared/ActionButton.tsx` is on the grid. Ratchet baseline 815 values / 105 files -> 788 / 92. `src/theme/spacing-grid.test.ts` passes in full, so the Travel `DotMatrixGlobe.css` blocker is gone.
- **Shell and home page on the grid** (`ec5872ac`, pushed): ratchet test `src/theme/spacing-grid.test.ts` fails any new off-grid spacing; legacy counts may only go down. Shell computes 0 off-grid values at 1024x768, mobile menu checked at 375px. Home measures 5 of 381 off-grid (was 218 of 435). Rule in `DESIGN_SYSTEM.md`.
- **Direct zoom to 6 km** (committed and pushed to `main`). In six cold desktop Chrome runs across Topographic and Satellite, the 95th-percentile frame gap was 17 ms and the worst was 33 ms, with no long tasks. Earlier cold runs reached 83–133 ms. The settled globe used 14 draw calls instead of 156 and the screenshots matched pixel for pixel. Switching looks during loading passed. Physical phone timing remains unverified.
- **Travel Section 26.52: 2 km & 1 km hex tiers, 8 map appearances, 6x6 slippy-tile atlas, live-location H3 hex & idle-spin zoom-out** (committed and pushed to `main`): on-demand `res 7` (`2 km`) and `res 8` (`1 km`) H3 patches from `public/data/hex-vector-10m.bin`; theme-adaptive `Classic` default (light antique parchment, dark Prussian cyanotype blueprint), `Topographic` (AWS Terrarium DEM relief + `Lowland · Hills · 1,000 m · 2,500 m · Peaks` legend), `Satellite mosaic` (per-fragment satellite blend at deep zoom), `Street map`, `Night lights`, `Tactical recon`, `Military staff`, and `Tabletop realms`; zoom-preserving live-location H3 hex highlight across all 6 tiers; exponential zoom-out to `1.0x` on idle spin. Vitest, `spacing-grid.test.ts`, lint, typecheck, build and graphical audits green.
- **EDC cards uniform; watch-history import reads the library** (`74f86f57`, pushed, live via deploy `46163119122`). EDC image frames clip tall cut-outs and titles reserve two lines. Signed out on Pages at 1280px all 13 cards are 304px tall with 217px frames; at 375px 249px with 162px frames; no clamped titles, no horizontal overflow, all 13 images load. Import matching and apply read the library directly; a failed read stops with an error. Import fix verified locally only (revoked select, cleared IndexedDB); not run on Pages; no unit test.

## Watchlist (pushed)

- **Started franchises only** (`adf3cb0b`, live via deploy `46136844637`; not checked on Pages): saved films are asked about, and `Not seen` offered, only in a franchise with a title watched or a series in progress and not stopped.
- **`Not seen` reads `Haven’t seen it`** (`912be21e`, live via deploy `46139260367`; not checked on Pages): pairs with `Seen it` on franchise rows, Likely seen tiles, the footer and the reset dialog.

## Travel (pushed)

- All three map looks mark visited cities and outline visited-country borders and coastlines; Topographic and Satellite refine through 120, 45, 17 and 6 km hexes. Reduced motion applies view changes immediately and disables idle rotation. Eight map appearance styles, zoom-preserving live-location H3 hex highlighting, refined Topographic elevation legend labels, latitude-corrected 6x6 slippy-tile streaming, deep-zoom satellite blending, AWS Terrarium DEM relief streaming, surface color-scale legends.
- Local desktop Chrome max frame gaps, before → after: 367 → 17 ms (appearance switch), 200 → 17 ms (zoom in), 33 → 17 ms (zoom out), 17 → 17 ms (globe/flat). Phone frame timing and real iPhone/iPad gestures unverified.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` | working tree, with 4px follow-ups | 2026-11-28 | 0 errors, 0 warnings |
| `npm run typecheck` | working tree, with 4px follow-ups | 2026-11-28 | Clean |
| `npm test` (Vitest) | working tree, with 4px follow-ups | 2026-11-28 | 149 files, 3,259 pass. Use `--testTimeout=60000`: at 5s, heavy compute tests time out under parallel load |
| `npm run build` | working tree, with 4px follow-ups | 2026-11-28 | Passed |
| `yes \| npx --yes impeccable detect src/` | working tree, with 4px follow-ups | 2026-11-28 | 0 anti-patterns (1 pre-existing advisory) |
| `npm run test:functions` (Deno) | `5791ffeb` | 2026-11-27 | 124 pass, 0 fail |
| `npm run typecheck:functions` | `5791ffeb` | 2026-11-27 | Passed |

## Still open / not verified

- **Inventory image swap:** six Inventory items had their image URL swapped on hosted Supabase to transparent pictures (Heroclip Medium, AirPods Pro 2, Pencil Pro, PlayStation 5, Audio X / Brane, Mac Mini M4). Copies made 2026-11-28 09:28 UTC, all six `transparent`, no failures; each seen as a clean cut-out on Pages signed out (PS5, Audio X, Mac Mini only under the Wishlist ownership filter; Mac Mini copy is 280x112, slightly soft). 20 items have no clean transparent source online (clothing, white-on-white skincare, niche gear). Undo SQL: `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-RZ9D0C/181a6623-e16e-4406-a702-bc4c46cd1a3e/scratchpad/inventory-image-undo.sql` (scratch, may be cleared).
- **Watchlist on Pages, signed in (2026-11-28):** Discover order matches `last_activity_at` (Toy Story 25 Nov; Poirot, Karate Kid, Bond, A Quiet Place 21 Nov; Breaking Bad Universe, no activity, last). Franchise rows appear in ~33 s signed in, none signed out. Exercised, then reverted by SQL: `Haven't seen it`, `Seen it` (Date unknown), Add, Not interested. Section collapse persists over reload. Signed out: `watchlist_ratings` read 200, anon SELECT only; no ratings yet. Not done: Likely seen `None of these` / Undo and its focus fallback (click blocked by the session's permission check). Focus falls to `<body>` whenever an answer removes its tile or card (known, not fixed).
- **Watchlist data and small fixes:** 1,346 episodes bulk-marked watched on 18 Nov (e.g. all of Breaking Bad) make the "1039h 56m" busiest day; setting them to date unknown is the owner's call. Library visibility select `aria-label` (`da3db071`, live; checked signed in on the 8081 local stack, not on Pages; no screen reader run).
- **Stash:** `stash@{0}` (autostash from the ~12:35 `git pull --rebase --autostash`) is kept as a backup; drop the stash only once each session has confirmed its work is in the tree.
- **Spacing grid:** 788 off-grid values in 92 files remain (working tree): finance 492 in 43 files, travel half of `Index.css` 20, chips and `gap-1.5`/`mt-0.5`. CSS `round()` gutters need Chrome 125+ / Safari 15.4+ / Firefox 118+; older browsers get a fixed 1rem gutter from the `@supports not (width: round(1px, 1px))` fallback (untested on one). Signed-in pages and real devices not checked.
- **Freeze report (2026-11-28):** owner saw page and Chrome tab switching freeze. Signed out on Pages, Discover had no long task over 99 ms in 70 s; with the full library `libraryLookup` takes 17 ms, taste profile 11 ms. Mac at load average 115. Signed-in paths unmeasured; owner to check Chrome's Task Manager next time.
- **Ponytail audit follow-ups:** Monolith splits (#18) and `src/lib/finance/llm.ts` removal intentionally deferred.
- **Real devices and signed-in checks:** iPhone/iPad map pinch zoom and touches; live owner-signed-in checks of `/watchlist/franchises`, `/watchlist/facts`, dead-link failures, manual TV sync, Inventory and Links. Cleaned card images, image pruning and the Finance profile-switch notice are live on Pages, not checked signed in.
- **Hosted migration drift:** hosted records seven versions the repo lacks, so `supabase db push` refuses until repaired (owner's call; REHAUL_PLAN.md database follow-ups).

## Next

1. Commit and push the 4px follow-ups (fixes the live 38px outline `sm` button bug), after checking for peer sessions.
2. Fix focus loss when a Discover answer removes its tile or card (focus lands on `<body>`), then check `None of these` / Undo on Pages.
3. Verify map appearance on iPhone/iPad; open Inventory and Links signed in on Pages.
4. Continue 4px migration: finance (492 values, 43 files), then the Travel half of `src/pages/Index.css`, then non-finance features.

## Blockers

None blocking. `graphify-out/` and `floorplan` are refreshed for the uncommitted follow-ups.
