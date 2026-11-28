Updated 2026-11-28. Branch `main`; the public-pages spacing pass is committed on top of `e2a1ac64` (Discover focus fix, pushed) and pushed with this file. Uncommitted in the tree: the Travel session's hex work (`hexDetail`, `hexLevels`, `hexPatchWorker`) and another session's deletion in `REHAUL_PLAN.md`. Other sessions' open items are unchanged below.

## In progress

- **4px spacing, public pages** (committed and pushed with this file; Pages deploy not yet confirmed here). Travel, Thoughts, collections, cards, shared dialogs and Dev are on the grid; baseline 788 -> 642 values, 92 -> 72 files. Also: the touch Travel map tooltip row grows instead of clipping its 44px "Open" button (pre-existing bug, `@media not all and (hover: hover) and (pointer: fine)`); unused "Globe Admin Panel" CSS removed; Travel search icons centred. Signed out at 1280px: 0 off-grid spacing on /travel, /thoughts, /thoughts/year-in-hours, /inventory, /links, /photos; no overflow at 375px. Not checked rendered: Dev (owner-only), admin-only Travel city search and journal, EntityFormDialog, CardDetailDialog, PrivacyDialog.
- **4px spacing follow-ups** (`a715af68`, pushed, live via deploy `46171541421`). `Button` size `sm` `py-2` -> `py-1` (outline small buttons measured 38px, now 36px); dropdown and select rows `min-h-11` on coarse pointers; `DESIGN_SYSTEM.md` spacing bullet. Visible: Badge and MetricTile delta chip 22px -> 20px; wrapped Badge has no vertical padding (accepted). Not checked: signed-in finance pages, real devices.

## Closed

- **4px spacing grid, first pass** (`a0b4890a`, live): `src/components/ui/*` and `ActionButton.tsx` on the grid; baseline 815 / 105 -> 788 / 92.
- **Shell and home page on the grid** (`ec5872ac`, pushed): ratchet test `src/theme/spacing-grid.test.ts` fails any new off-grid spacing; legacy counts may only go down. Rule in `DESIGN_SYSTEM.md`. Home 5 of 381 off-grid (was 218 of 435).
- **Direct zoom to 6 km** (pushed to `main`). Six cold desktop Chrome runs across Topographic and Satellite: 95th-percentile frame gap 17 ms, worst 33 ms, no long tasks (earlier cold runs 83–133 ms). Physical phone timing unverified.
- **Travel Section 26.52: 2 km & 1 km hex tiers, 8 map appearances, 6x6 slippy-tile atlas, live-location H3 hex & idle-spin zoom-out** (pushed to `main`): `res 7` and `res 8` H3 patches from `public/data/hex-vector-10m.bin`; eight appearances (`Classic` theme-adaptive default, `Topographic`, `Satellite mosaic`, `Street map`, `Night lights`, `Tactical recon`, `Military staff`, `Tabletop realms`); zoom-preserving live-location hex; idle spin zooms out to `1.0x`. Vitest, lint, typecheck, build and graphical audits green.
- **EDC cards uniform; watch-history import reads the library** (`74f86f57`, pushed, live via deploy `46163119122`). Signed out on Pages at 1280px all 13 cards 304px tall; at 375px 249px. Import fix verified locally only; not run on Pages; no unit test.

## Watchlist (pushed)

- **Started franchises only** (`adf3cb0b`, live via deploy `46136844637`; not checked on Pages): saved films are asked about, and `Not seen` offered, only in a franchise with a title watched or a series in progress and not stopped.
- **`Not seen` reads `Haven’t seen it`** (`912be21e`, live via deploy `46139260367`; not checked on Pages): pairs with `Seen it` on franchise rows, Likely seen tiles, the footer and the reset dialog.

## Travel (pushed)

- All three map looks mark visited cities and outline visited-country borders and coastlines; Topographic and Satellite refine through 120, 45, 17, 6 km hexes. Reduced motion applies view changes immediately and disables idle rotation.
- Local desktop Chrome max frame gaps, before → after: 367 → 17 ms (appearance switch), 200 → 17 ms (zoom in), 33 → 17 ms (zoom out), 17 → 17 ms (globe/flat). Phone frame timing and real iPhone/iPad gestures unverified.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` | `a715af68` + tree | 2026-11-28 | 0 errors, 0 warnings (session run) |
| `npm run typecheck` | `a715af68` + tree | 2026-11-28 | Clean (session run) |
| `npm test` (Vitest) | `a715af68` + tree | 2026-11-28 | Full run: 146 files pass, but 4 heavy compute tests (hexMapData, holidays, uk-tax-calculator) timed out at load average ~50, so not a clean run. Serial rerun of those 3 files: 533 tests pass. Use `--testTimeout=60000` |
| `npm run build` | `a715af68` + tree | 2026-11-28 | Passed |
| `yes \| npx --yes impeccable detect src/` | `a715af68` + tree | 2026-11-28 | 0 anti-patterns |
| `spacing-grid.test.ts` | `a715af68` + tree | 2026-11-28 | Passes; baseline 642 values in 72 files |
| `npm run test:functions` (Deno) | `5791ffeb` | 2026-11-27 | 124 pass, 0 fail |
| `npm run typecheck:functions` | `5791ffeb` | 2026-11-27 | Passed |

## Still open / not verified

- **Inventory image swap:** six Inventory items had their image URL swapped on hosted Supabase to transparent pictures (Heroclip Medium, AirPods Pro 2, Pencil Pro, PlayStation 5, Audio X / Brane, Mac Mini M4). Copies made 2026-11-28 09:28 UTC, all six `transparent`, no failures; each seen as a clean cut-out on Pages signed out (PS5, Audio X, Mac Mini only under the Wishlist ownership filter; Mac Mini copy is 280x112, slightly soft). 20 items have no clean transparent source online (clothing, white-on-white skincare, niche gear). Undo SQL: `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-RZ9D0C/181a6623-e16e-4406-a702-bc4c46cd1a3e/scratchpad/inventory-image-undo.sql` (scratch, may be cleared).
- **Watchlist on Pages, signed in (2026-11-28):** Discover order matches `last_activity_at` (Toy Story 25 Nov; Poirot, Karate Kid, Bond, A Quiet Place 21 Nov; Breaking Bad Universe, no activity, last). Franchise rows appear in ~33 s signed in, none signed out. Exercised, then reverted by SQL: `Haven't seen it`, `Seen it` (Date unknown), Add, Not interested. Section collapse persists over reload. Signed out: `watchlist_ratings` read 200, anon SELECT only; no ratings yet. Not done: Likely seen `None of these` / Undo and its focus fallback (click blocked by the session's permission check). Focus loss when an answer removes its tile or card: fixed (`e2a1ac64`, live via deploy `46174317232`; `src/features/watchlist/keep-focus.ts` + `DiscoverySection.tsx`; reviewed by `reviewer`, its 2 bugs and 6 risks addressed; verified with the real hook in a Chrome harness, 11 cases; not yet checked on the live Discover page: localhost cannot reach TMDB, and signed in every answer writes to the library).
- **Watchlist data and small fixes:** 1,346 episodes bulk-marked watched on 18 Nov (e.g. all of Breaking Bad) make the "1039h 56m" busiest day; setting them to date unknown is the owner's call. Library visibility select `aria-label` (`da3db071`, live; checked signed in on the 8081 local stack, not on Pages; no screen reader run).
- **Stash:** `stash@{0}` (autostash from the ~12:35 `git pull --rebase --autostash`) is kept as a backup; drop the stash only once each session has confirmed its work is in the tree.
- **Spacing grid:** 642 off-grid values in 72 files (tree): finance 492 in 43 files, needs owner sign-in to check; Watchlist about 149 (119 in `src/features/watchlist`, 30 in `src/pages/Watchlist*`), waits for the Discover session to land; `src/theme/responsive.css` 1 is a deliberate `.record-inspector` exception. Chips on `py-0.5`, `gap-1.5` and `mt-0.5` remain (counts not recomputed). CSS `round()` gutters need Chrome 125+ / Safari 15.4+ / Firefox 118+; older browsers get a fixed 1rem gutter (untested on one). Signed-in pages and real devices not checked.
- **Freeze report (2026-11-28):** owner saw page and Chrome tab switching freeze. Signed out on Pages, Discover had no long task over 99 ms in 70 s; with the full library `libraryLookup` takes 17 ms, taste profile 11 ms. Mac at load average 115. Signed-in paths unmeasured; owner to check Chrome's Task Manager next time.
- **Ponytail audit follow-ups:** Monolith splits (#18) and `src/lib/finance/llm.ts` removal intentionally deferred.
- **Real devices and signed-in checks:** iPhone/iPad map pinch zoom and touches; live owner-signed-in checks of `/watchlist/franchises`, `/watchlist/facts`, dead-link failures, manual TV sync, Inventory and Links. Cleaned card images, image pruning and the Finance profile-switch notice are live on Pages, not checked signed in.
- **Hosted migration drift:** hosted records seven versions the repo lacks, so `supabase db push` refuses until repaired (owner's call; REHAUL_PLAN.md database follow-ups).

## Next

1. Check the Discover focus fix (`e2a1ac64`) on Pages signed out (Not interested is browser-only there), then `None of these` / Undo signed in.
2. Verify map appearance on iPhone/iPad; open Inventory and Links signed in on Pages.
3. Continue 4px migration: Watchlist (the Discover fix has landed), then finance (needs owner sign-in to check).

## Blockers

None blocking. `graphify-out/` and `floorplan` are refreshed.
