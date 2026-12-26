# Site state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: every app in its own folder (on the branch `claude/elegant-mccarthy-x2jil7`, **not on `main`**)
- Code: each app is `src/features/<app>/`. Moves only; nothing behaves differently. `src/pages/` keeps sign-in and "not found". The globe is Travel's; `Index.css` was split between Home, Travel and the flag strip. `PillSwitch`, `SegmentedControl` and their styles are shared, in `src/components/shared/`.
- Documents: each app has `docs/<app>/`. Root `REHAUL_PLAN.md`, `REHAUL_HISTORY.md`, `FEATURES.md` and `STATE.md` are gone, split by app with their section numbers kept; the blueprints are with their apps; older proposals are in `docs/archive/`.
- Every app was read for bugs, cleanups and missing features, and its `PLAN.md` lists them with a priority. **None of the bugs is fixed**: the owner asked for the restructure only.
- `src/apps/manifests.test.ts` fails an app with no code folder, feature list or plan.
- Other branches and folders that touch moved files will conflict. Bring them up to date with `git merge origin/main` once this is on `main`; git follows the renames.

## Not checked
- The larger of December's layout changes on a real iPhone or iPad, or in Safari: seen in Chromium with invented rows, light mode. `check:layout` does not see clipped words or one figure printed over another; look at its pictures.
- "What if I spend" pressed live; the pay question and Income filing on real payments.
- The nightly logo job (05:20 UTC) had not been seen to run on 2026-12-25.
- The longer list is in `PLAN.md`, *Not checked*.

## Still open, carried forward
- At 1440px the page's side gutter measures about 20px because it scales with the window. On Home at 1440x1000 the fact cards need a small scroll. Both left alone.
- `ship-check` 93 of 100 on 2026-12-25, no blockers: files over 300 lines, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Older worktrees still say `major_version = 15` for the local database.
- A 3 s wait can still be hit on two loads within 20 s. The 2026-12-17 News table write is unexplained.
- Service worker: it fails to register in in-app browsers; iOS Safari and replaying offline edits are untested. The second try for a failed page file is tested, not seen live.
- Over 1,000 lines on purpose: `FinanceDataContext.tsx`, `DotMatrixGlobe.tsx` (one drawing routine), `holiday-planner.ts` (one search).

## Checks
| Check | Date | Result |
|---|---|---|
| Unused code removed, four parts moved to their apps | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,830 tests (11 went with the code they tested); build; Impeccable 0 issues (3 advisories); `check:layout` on 235 page views at each display size, 0 faults; reviewer (Opus) found nothing broken, and the outdated notes and leftover imports it named are fixed, not reviewed again; graphify, floorplan, ship-check and typecheck:functions not run (not installed there) |
| Every app in its own folder | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,798 tests, then 4,841 with `main` (to `3067918`) merged in; build; Impeccable 0 issues (3 advisories); the built stylesheet holds the same 2,012 rules as before, with the theme in the same order; computed styles compared before and after on Home, Travel, News, Watchlist and Money Hub, 0 differences; `check:layout` on 235 page views at each display size, 0 failures; reviewer (Opus) found one changed style order and some lost open items, all fixed, the fixes not reviewed again; graphify, floorplan, ship-check and typecheck:functions not run (not installed there; no function was changed) |
