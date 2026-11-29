Updated 2026-11-29. Branch `main`; the MetricTile fix is pushed with this file, on top of `0f1da95f` (Travel deep Auto zoom handoffs) and `ca228ac4` (Watchlist spacing pass, live via Pages deploy `46276513580`), on top of `e6ab0703` (public-pages spacing pass, live). Uncommitted in the tree: the Travel session's hex work (`hexDetail`, `hexLevels`, `hexPatchWorker`), and another session's deletion in `REHAUL_PLAN.md`. Other sessions' open items are unchanged below.

## In progress

- **4px spacing, Watchlist** (`ca228ac4`, pushed, live via deploy `46276513580`). `WatchlistPage.tsx`, 26 files under `src/features/watchlist/components/` (incl. `franchise/`, `diary/`), `src/pages/Watchlist{Facts,Favourites,Franchises,News}.tsx`, `SeasonEpisodeList.test.ts`; bordered chips 22px (`text-xs leading-5`), borderless 20px; Watchlist pill switch 54px, was 50px. Baseline 642 -> 493 values, 72 -> 44 files. Reviewer fixes: tailwind-merge had dropped `leading-5` (SyncDetailDialog chip would be 16px), "Mark Season N as Complete" kept 40px, PlatformLogo text badge kept 16px. Signed out at 1024px: 0 off-grid rendered spacing (margin auto aside) on /watchlist, /franchises, /facts, /favourites, /finished; no overflow at 375px; title detail dialog chips 24/16/20px. Not checked: /watchlist/news, SyncDetailDialog (owner-only), touch devices.
- **4px spacing follow-ups** (`a715af68`, pushed, live via deploy `46171541421`). `Button` size `sm` `py-2` -> `py-1` (outline small buttons 38px -> 36px); dropdown and select rows `min-h-11` on coarse pointers; `DESIGN_SYSTEM.md` spacing bullet. Badge and MetricTile delta chip 22px -> 20px. Not checked: signed-in finance pages, real devices.
- **4px spacing, public pages** (`e6ab0703`, pushed, live via deploy `46174540089`). Travel, Thoughts, collections, cards, shared dialogs and Dev on the grid; 788 -> 642 values. Touch Travel map tooltip row grows instead of clipping its 44px "Open" button. Signed out at 1280px: 0 off-grid spacing on /travel, /thoughts, /inventory, /links, /photos; no overflow at 375px. Not checked: Dev, admin-only Travel search and journal, EntityFormDialog, CardDetailDialog, PrivacyDialog.

## Closed

- **4px grid, first pass** (`a0b4890a`, live) and **shell and home** (`ec5872ac`, pushed): ratchet test `src/theme/spacing-grid.test.ts`; legacy counts may only go down; rule in `DESIGN_SYSTEM.md`.
- **Direct zoom to 6 km** (pushed to `main`): six cold desktop Chrome runs, 95th-percentile frame gap 17 ms, worst 33 ms. Phone timing unverified.
- **Travel Section 26.52** (pushed to `main`): 2 km and 1 km hex tiers, eight map appearances, 6x6 slippy-tile atlas, live-location H3 hex, idle spin zooms out to `1.0x`.
- **EDC cards uniform; watch-history import reads the library** (`74f86f57`, pushed, live via `46163119122`). Import fix verified locally only.

## Watchlist and Travel (pushed)

- **Franchises** (`adf3cb0b`, `912be21e`, live; not checked on Pages): saved films asked about only in a franchise with a title watched or a series in progress; `Not seen` reads `Haven’t seen it`.
- **Travel maps:** all three looks mark visited cities and borders; Topographic and Satellite refine through 120, 45, 17, 6 km hexes. Local desktop Chrome max frame gaps 367 -> 17 ms (appearance switch). Phone and real iPhone/iPad gestures unverified.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` | `e6ab0703` + tree | 2026-11-28 | 0 errors, 0 warnings (session run) |
| `npm run typecheck` | `e6ab0703` + tree | 2026-11-28 | Clean (session run) |
| `npm test` (Vitest) | `e6ab0703` + tree | 2026-11-28 | 150 files, 3264 tests pass (session run) |
| `npm run build` | `e6ab0703` + tree | 2026-11-28 | Passed (session run) |
| `yes \| npx --yes impeccable detect src/` | `e6ab0703` + tree | 2026-11-28 | 0 anti-patterns (session run) |
| `spacing-grid.test.ts` | `e6ab0703` + tree | 2026-11-28 | Passes; baseline 493 values in 44 files |
| `npm run test:functions` (Deno) | `5791ffeb` | 2026-11-27 | 124 pass, 0 fail |
| `npm run typecheck:functions` | `5791ffeb` | 2026-11-27 | Passed |

## Still open / not verified

- **Inventory image swap:** six Inventory items had their image URL swapped on hosted Supabase to transparent pictures (Heroclip Medium, AirPods Pro 2, Pencil Pro, PlayStation 5, Audio X / Brane, Mac Mini M4). Copies made 2026-11-28 09:28 UTC, all six `transparent`; each seen as a clean cut-out on Pages signed out (PS5, Audio X, Mac Mini only under the Wishlist filter; Mac Mini copy 280x112, slightly soft). 20 items have no clean transparent source online. Undo SQL: `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-RZ9D0C/181a6623-e16e-4406-a702-bc4c46cd1a3e/scratchpad/inventory-image-undo.sql` (scratch, may be cleared).
- **Watchlist on Pages, signed in (2026-11-28):** Discover order matches `last_activity_at`. Exercised, then reverted by SQL: `Haven't seen it`, `Seen it`, Add, Not interested. Not done: Likely seen `None of these` / Undo and its focus fallback (click blocked by the session's permission check). Focus loss on answer removal fixed in `e2a1ac64` (live; checked signed in on Not interested only).
- **Watchlist data and small fixes:** 1,346 episodes bulk-marked watched on 18 Nov make the "1039h 56m" busiest day; setting them to date unknown is the owner's call. Library visibility select `aria-label` (`da3db071`, live; not checked on Pages).
- **MetricTile overflow: fixed** (committed and pushed with this file). `src/components/ui/metric-tile.tsx`: the tile is a size container and the value steps 20px / 24px (>= 10rem) / 30px (>= 13rem) by tile width instead of 24/30px by viewport. Measured signed out: no value overflows on /watchlist/franchises at 375, 1024 and 1600px or /watchlist/facts at 375 and 1024px ("190 / 339" 106px in a 123px box at 1024px). Diary year-review tiles not seen rendered. Lint, typecheck, 3264 tests, build, impeccable pass.
- **Spacing grid:** 493 off-grid values in 44 files (tree): finance 492 in 43 files, needs owner sign-in to check; `src/theme/responsive.css` 1 is a deliberate `.record-inspector` exception. CSS `round()` gutters need Chrome 125+ / Safari 15.4+ / Firefox 118+; older browsers get a fixed 1rem gutter (untested). Signed-in pages and real devices not checked.
- **Stash:** `stash@{0}` (autostash from the ~12:35 `git pull --rebase --autostash`) is kept as a backup; drop it only once each session has confirmed its work is in the tree.
- **Freeze report (2026-11-28):** owner saw page and Chrome tab switching freeze. Signed out on Pages, Discover had no long task over 99 ms in 70 s. Mac at load average 115. Signed-in paths unmeasured.
- **Ponytail audit follow-ups:** Monolith splits (#18) and `src/lib/finance/llm.ts` removal intentionally deferred.
- **Real devices and signed-in checks:** iPhone/iPad map pinch zoom and touches; live owner-signed-in checks of `/watchlist/franchises`, `/watchlist/facts`, dead-link failures, manual TV sync, Inventory and Links.
- **Hosted migration drift:** hosted records seven versions the repo lacks, so `supabase db push` refuses until repaired (owner's call; REHAUL_PLAN.md database follow-ups).

## Next

1. Check `None of these` / Undo and its focus on Pages signed in (the owner can click it, or allow the session).
2. Verify map appearance on iPhone/iPad; open Inventory and Links signed in on Pages.
3. Finance spacing (492 values): needs owner sign-in to check rendered.

## Blockers

None blocking. `graphify-out/` and `floorplan` are refreshed.
