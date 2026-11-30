Updated 2026-11-29. Branch `main`; the migration-repair docs are pushed with this file, on top of `45b73f7d` (Budget header overflow fix, live via Pages deploy `46304587229`), on top of `2c722d02` (Dashboard period switch, live via Pages deploy `46302892377`), on top of `c600d123` (finance 4px spacing pass, live via Pages deploy `46295813717`; see In progress) and `6354ecde` (Edit buttons named after their item, live via Pages deploy `46287581482`). Uncommitted in the tree: the Travel session's hex work (`hexDetail`, `hexLevels`, `hexPatchWorker`), and another session's deletion in `REHAUL_PLAN.md`. Other sessions' open items are unchanged below.

## In progress

- **4px spacing, finance** (`c600d123`, pushed, live via deploy `46295813717`). All 43 files under `src/features/finance` on the grid: 492 off-grid values -> 0; baseline 493 -> 1 (`src/theme/responsive.css`, the `.record-inspector` exception). Bordered chips 22px (`text-xs leading-5`), borderless 20px; `mt-0.5` nudges are line-height wrappers; finance `PillSwitch` 34px tall overall (24px segments, `px-3 leading-4`, in a `p-1` bordered track); tab bar already 44px from `.app-toolbar`. Reviewer fixes in: inline chips (credit status pills, investment category, "You" band badge) are `inline-block` so they keep their 20/22px paint; import All/None buttons back to 22px; 21 `Button` `gap-2` repeats removed. Verified signed in on the local Supabase stack (seed user, local rows; payslip, credit report and investment sections seen empty): 17 routes at 1280px show 0 off-grid computed spacing except Recharts' default tooltip and legend padding; no overflow at 375px. Not verified: finance on Pages with owner data; payslip, credit report (incl. the status pills; no bureau rows locally) and investment rows; touch devices. Every finance segment is already 44px on touch, from the coarse-pointer button rule in `src/theme/responsive.css` (measured with touch emulation, 2026-11-29); an earlier note here saying 24px was wrong.
- **Dashboard period switch is a `PillSwitch`** (`2c722d02`, pushed, live via deploy `46302892377`; not looked at on Pages). `DashboardSurface.tsx` renders the Spending Progress period switch with `PillSwitch` instead of a hand copy, so it gains `type="button"`, `aria-pressed` and a "Spending period" group label, and wraps at 375px instead of running 2px past its card on touch; the row is `shrink-0` so it keeps one 34px row at 1024px. `DESIGN_SYSTEM.md` says why menus and selects need `[@media(pointer:coarse)]:min-h-11` and shell or dialog buttons do not. Checked on the local stack (mouse at 1024px, touch emulation at 375px); lint, typecheck, 3264 tests, build and impeccable pass. Not checked on Pages or a real phone. CSS `round()` gutters need Chrome 125+ / Safari 15.4+ / Firefox 118+; older browsers get a fixed 1rem gutter (untested).

## Closed

- **4px grid, passes before finance** (`a0b4890a`, `ec5872ac`, `a715af68`, `e6ab0703`, `ca228ac4`; live): shell, home, shared `ui` primitives, public pages, Watchlist. Ratchet test `src/theme/spacing-grid.test.ts` (legacy counts may only go down); rule in `DESIGN_SYSTEM.md`.
- **Direct zoom to 6 km** (pushed to `main`): six cold desktop Chrome runs, 95th-percentile frame gap 17 ms, worst 33 ms. Phone timing unverified.
- **Travel Section 26.52** (pushed to `main`): 2 km and 1 km hex tiers, eight map appearances, 6x6 slippy-tile atlas, live-location H3 hex, idle spin zooms out to `1.0x`.
- **EDC cards uniform; watch-history import reads the library** (`74f86f57`, pushed, live via `46163119122`). Import fix verified locally only.

## Watchlist and Travel (pushed)

- **Franchises** (`adf3cb0b`, `912be21e`, live; not checked on Pages): saved films asked about only in a franchise with a title watched or a series in progress; `Not seen` reads `Haven’t seen it`.
- **Travel maps:** all three looks mark visited cities and borders; Topographic and Satellite refine through 120, 45, 17, 6 km hexes. Local desktop Chrome max frame gaps 367 -> 17 ms (appearance switch). Phone and real iPhone/iPad gestures unverified.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` | `6354ecde` + tree | 2026-11-29 | 0 errors, 0 warnings (session run) |
| `npm run typecheck` | `6354ecde` + tree | 2026-11-29 | Clean (session run) |
| `npm test` (Vitest) | `6354ecde` + tree | 2026-11-29 | 150 files, 3264 tests pass (session run) |
| `npm run build` | `6354ecde` + tree | 2026-11-29 | Passed (session run) |
| `yes \| npx --yes impeccable detect src/` | `6354ecde` + tree | 2026-11-29 | 0 anti-patterns; 1 advisory (grid-line background, `src/index.css:378`, pre-existing) (session run) |
| `spacing-grid.test.ts` | `6354ecde` + tree | 2026-11-29 | Passes; baseline 1 value in 1 file |
| `npm run test:functions` (Deno) | `5791ffeb` | 2026-11-27 | 124 pass, 0 fail |
| `npm run typecheck:functions` | `5791ffeb` | 2026-11-27 | Passed |

## Still open / not verified

- **Inventory image swap:** six Inventory items had their image URL swapped on hosted Supabase to transparent pictures (Heroclip Medium, AirPods Pro 2, Pencil Pro, PlayStation 5, Audio X / Brane, Mac Mini M4). Copies made 2026-11-28 09:28 UTC, all six `transparent`; each seen as a clean cut-out on Pages signed out (PS5, Audio X, Mac Mini only under the Wishlist filter; Mac Mini copy 280x112, slightly soft). 20 items have no clean transparent source online. Undo SQL: `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-RZ9D0C/181a6623-e16e-4406-a702-bc4c46cd1a3e/scratchpad/inventory-image-undo.sql` (scratch, may be cleared).
- **Watchlist on Pages, signed in (2026-11-28):** Discover order matches `last_activity_at`. Exercised, then reverted by SQL: `Haven't seen it`, `Seen it`, Add, Not interested. Not done: Likely seen `None of these` / Undo and its focus fallback (click blocked by the session's permission check). Focus loss on answer removal fixed in `e2a1ac64` (live; checked signed in on Not interested only).
- **Watchlist data and small fixes:** 1,346 episodes bulk-marked watched on 18 Nov make the "1039h 56m" busiest day; setting them to date unknown is the owner's call. Library visibility select `aria-label` (`da3db071`, live; not checked on Pages).
- **MetricTile overflow: fixed** (`e3b4af7f`, live via deploy `46279148509`). `src/components/ui/metric-tile.tsx`: the tile is a size container and the value steps 20px / 24px (>= 10rem) / 30px (>= 13rem) by tile width instead of 24/30px by viewport. Measured signed out: no value overflows on /watchlist/franchises at 375, 1024 and 1600px or /watchlist/facts at 375 and 1024px ("190 / 339" 106px in a 123px box at 1024px). Diary year-review tiles not seen rendered. Lint, typecheck, 3264 tests, build, impeccable pass.
- **Stash:** `stash@{0}` (autostash from the ~12:35 `git pull --rebase --autostash`) is kept as a backup; drop it only once each session has confirmed its work is in the tree.
- **Freeze report (2026-11-28):** owner saw page and Chrome tab switching freeze. Signed out on Pages, Discover had no long task over 99 ms in 70 s. Mac at load average 115. Signed-in paths unmeasured.
- **Ponytail audit follow-ups:** Monolith splits (#18) and `src/lib/finance/llm.ts` removal intentionally deferred.
- **Real devices and signed-in checks:** iPhone/iPad map pinch zoom and touches; live owner-signed-in checks of `/watchlist/franchises`, `/watchlist/facts`, dead-link failures, manual TV sync, Inventory and Links.
- **Hosted migration history repaired** (2026-11-29; hosted change; docs pushed with this file). `supabase migration repair --linked` swapped the seven `apply_migration`-stamped versions for the repo's, after checking each ran the same SQL as its file. Only `supabase_migrations.schema_migrations` changed. `supabase db push --dry-run --linked` now says up to date, 122/122 versions matched. New rule in `AGENTS.md`: hosted migrations go through `db push`, never `apply_migration`. Undo SQL (history rows only): `/private/tmp/claude-501/-Users-dhyanshyam--claude-spares-spare-mwvr18/72d7da07-9e80-4372-89ec-aed65fa2c2ab/scratchpad/migration-repair-undo.sql` (scratch, may be cleared).

## Next

1. Check `None of these` / Undo and its focus on Pages signed in (the owner can click it, or allow the session).
2. Verify map appearance on iPhone/iPad; open Inventory and Links signed in on Pages.

## Blockers

None blocking. `graphify-out/` and `floorplan` (incl. Recent work) are refreshed for the finance pass.
