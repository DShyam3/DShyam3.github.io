# Site state
Updated 2026-12-25. Branch `claude/gracious-cori-0jlqmk`, level with `origin/main`.

## Last closed: every check run, and what it found (on `main` with the owner's yes)
- `check:layout` had gaps: it stopped pressing once a dropdown was open, never opened a width above 820px or the larger display size, and its invented payments (signs reversed: money out is positive) and student loan were not what the app reads. It now closes what it opens, names what it could not press, opens 1024px and 1512px too, takes `-- --larger`, and has invented people.
- On laptops 1180 to 1680px wide, Franchises' "Completion status" covered some of the category pills. The spacing merge caused it; fixed.
- About 20 page and width pairs ran off the side or overlapped at the larger size. Cards that split into columns by the window, not by their own room beside the rail, now go by their own room (Watch tonight, Discover, Stats, Year in hours, Calculator, Leave, People).
- On a phone: month bars in Year in review touch each other so each is easier to press; "Scheduled" and "Stopped watching" no longer cut off; Library tabs 44px tall; the highlight behind a chosen tab sits exactly on it.
- `src/theme/card-spacing.test.ts` also fails a grid with columns on a wide screen and none given for a phone.

## Before that, on `main`: pages remember, and state per app
- Every app and page comes back as it was left for a day, in this browser: `src/lib/remember.ts`, `last-address.ts` (the allowlist of what may be kept), `useChoice`, `useScrollPlace`. Why: `REHAUL_HISTORY.md`, *Remembering where you were*.
- Each app has its own `STATE.md` and `PLAN.md` in `docs/`; `AGENTS.md` and the `reviewer` and `scribe` definitions of all three tools say so.
- Playwright is not on this Mac. `check:layout` ran through a small stand-in over the installed Chrome, kept outside the repo.

## Earlier, on `main`
- One spacing on every page: 16px between stacked things and after a hairline, 8px in lists. Rules in `DESIGN_SYSTEM.md`, *Spacing and containers*.
- Hosted: `20261223200000`, `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Nightly logo cron (05:20 UTC) has not run yet.

## Not checked
- Every layout change above on a real iPhone or iPad, or in Safari: seen in Chromium with invented rows, light mode. The layout check does not see clipped or broken words, or one figure printed over another; look at its pictures.
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.

## Still open, carried forward
- `ship-check` 92 of 100, no blockers: files over 300 lines, two circular imports through `src/collections/inventory.tsx`, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Tooling: `supabase/sql-tests` and the drift check run by hand, not in CI; older worktrees still say `major_version = 15`.
- TV library and Places: signed-in speed; boarding pass and dark mode; physical phones.
- Connections, loading and News: a 3 s wait can still be hit on two loads within 20 s; about 1 in 10 fresh Chrome visits fail one file once (`net::ERR_FAILED`, retry loads it); the 2026-12-17 News table write is unexplained.
- Service worker: in-app browser registration failure unresolved; iOS Safari, offline edit replay and real devices unverified.

## Checks
| Check | Date | Result |
|---|---|---|
| Every check, and its fixes, merged with the tax years, calendar and credit round | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,754 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on 47 pages at 5 widths: one fault at the standard size, fixed, and the larger size still running when this was saved; typecheck:functions passed in an earlier deploy, no functions changed since; ship-check, `npm audit`, graphify and floorplan run before the merge; review skills (Opus) once and reviewer (Opus) twice before the merge, findings that matter fixed; the last People and Budgets fixes and the merge itself not reviewed again |
| Pages remember, state per app | 2026-12-25 | See `docs/finance/STATE.md`: one set of checks for the whole folder. Floorplan and ship-check not run |
