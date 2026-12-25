# Site state
Updated 2026-12-25.

## Last closed: the small points left over (on `main` with the owner's yes)
- A page file whose request fails outright is asked for once more on the other connection (`fetchFile` in `scripts/service-worker.js`). 50 fresh Chrome visits to the live site before the change had no failed file, so the old "1 in 10" could not be seen again; the retry is tested, not seen working live.
- Finance, Watchlist and Travel have their own points in their own `STATE.md`.

## Before that: tidy-up (on `main` with the owner's yes)
- Ten code files were over 1,000 lines; six are now under. Moves only. Still over: `FinanceDataContext.tsx` (2,740, its load and save core kept whole), `DotMatrixGlobe.tsx` (2,241, one drawing routine that runs every frame, not touched), `holiday-planner.ts` (1,298, one search) and `WatchlistContext.tsx` (1,082).
- The two circular imports through `src/collections/inventory.tsx` are gone (`src/features/inventory/types.ts`), and one between Discover's rules (`discovery-key.ts`). Finance's points: `docs/finance/STATE.md`.
- Left out: tests, two data files, and server functions, which would need deploying.

## Before that: every check run, and what it found (on `main` with the owner's yes)
- `check:layout` had gaps: it stopped pressing once a dropdown was open, never opened a width above 820px or the larger display size, and its invented payments (signs reversed: money out is positive) and student loan were not what the app reads. It now closes what it opens, names what it could not press, opens 1024px and 1512px too, takes `-- --larger`, and has invented people.
- On laptops 1180 to 1680px wide, Franchises' "Completion status" covered some of the category pills. The spacing merge caused it; fixed.
- About 20 page and width pairs ran off the side or overlapped at the larger size. Cards that split into columns by the window, not by their own room beside the rail, now go by their own room (Watch tonight, Discover, Stats, the Diary's month, Year in hours, Calculator, Leave, People).
- On a phone: month bars in Year in review touch each other so each is easier to press; "Scheduled" and "Stopped watching" no longer cut off; Library tabs 44px tall; the highlight behind a chosen tab sits exactly on it.

## Before that: the spacing rules applied everywhere (on `main` with the owner's yes)
- An audit measured all 47 pages at 402px and 1440px and found places the first round missed. About 97 files fixed:
  - rows that wrap (`gap-x-3 gap-y-2`);
  - 24px gaps on a phone;
  - cards still 16px apart on a wide screen;
  - cards padded 24px on a phone or 16px on a wide screen;
  - 24px after a hairline;
  - icons with a doubled gap inside a `Button`;
  - grids with no `grid-cols-1`;
  - the CSS files: Home, Travel, News, the globe, the date picker, privacy dialog.
- `src/theme/card-spacing.test.ts` now catches these too. What it cannot see is listed in `DESIGN_SYSTEM.md`, *Spacing and containers*.
- Unused `.ultrawide-finance-*` styles removed.
- Dialogs and sheets now pad like cards, 16px on a phone and 24px from 640px (owner's yes).
- Open: At 1440px the page's side gutter measures about 20px because it scales with the window; left alone. On Home at 1440x1000 the fact cards start about 40px lower, so they need a small scroll.

## Before that: pages remember, and state per app (on `main`)
- Every app and page comes back as it was left for a day, in this browser: `src/lib/remember.ts`, `last-address.ts` (the allowlist of what may be kept), `useChoice`, `useScrollPlace`. Why: `REHAUL_HISTORY.md`, *Remembering where you were*.
- Each app has its own `STATE.md` and `PLAN.md` in `docs/`; `AGENTS.md` and the `reviewer` and `scribe` definitions of all three tools say so.

## Earlier, on `main`
- Hosted: `20261223200000`, `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Nightly logo cron (05:20 UTC) has not run yet.

## Not checked
- Every layout change above on a real iPhone or iPad, or in Safari: seen in Chromium with invented rows, light mode. The layout check does not see clipped or broken words, or one figure printed over another; look at its pictures.
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.

## Still open, carried forward
- `ship-check` 93 of 100, no blockers: files over 300 lines, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Tooling: `supabase/sql-tests` and the drift check run by hand, not in CI; older worktrees still say `major_version = 15`.
- TV library and Places: signed-in speed; boarding pass and dark mode; physical phones.
- Connections, loading and News: a 3 s wait can still be hit on two loads within 20 s; the 2026-12-17 News table write is unexplained.
- Service worker: in-app browser registration failure unresolved; iOS Safari, offline edit replay and real devices unverified.

## Checks
| Check | Date | Result |
|---|---|---|
| The small points left over | 2026-12-25 | See `docs/finance/STATE.md`: one set of checks for all of them |
| Tidy-up, merged with the iPad points and the small fixes | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,794 tests; build; Impeccable 0 issues (3 advisories); before the merge ship-check 93, moved lines compared, and pictures of all 47 pages at 5 widths compared before and after; `check:layout` on all pages at both display sizes, before and after the first merge, and on `/finance` again after the second, 0 faults; reviewer (Opus) three times, findings fixed; the merges themselves not reviewed; typecheck:functions not run (no functions changed) |
| Every check, and its fixes, merged with the tax years, calendar and credit round | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,769 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 5 widths and both display sizes, the Finance and Watchlist pages again after the last fixes, 0 faults; typecheck:functions passed in an earlier deploy, no functions changed since; ship-check, `npm audit`, graphify and floorplan run before the merge; review skills (Opus) once and reviewer (Opus) three times, findings that matter fixed; the fixes after the last review looked at in pictures, not reviewed again |
| Spacing rules applied everywhere | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,762 tests after merging with the Finance tax-year work, whose three new spacing breaks were fixed; build; Impeccable 0 issues (3 advisories); `check:layout` 141 of 141 page views ok; card distances measured on 47 pages at 402px and 1440px; reviewer (Opus) twice, no regressions left: missed spots and a 4px scroll in the full-screen travel photo view fixed, that last fix measured but not reviewed; typecheck:functions not run (no functions changed); ship-check, graphify and floorplan not run (folders absent) |
| Pages remember, state per app | 2026-12-25 | See `docs/finance/STATE.md`: one set of checks for the whole folder. Floorplan and ship-check not run |
