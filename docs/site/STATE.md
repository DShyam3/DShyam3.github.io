# Site state
Updated 2026-12-25. Branch `claude/determined-turing-ewft6d`, level with `origin/main`.

## Last closed: the spacing rules applied everywhere (on `main` with the owner's yes)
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
- Playwright is not on this Mac. `check:layout` ran through a small stand-in over the installed Chrome, kept outside the repo.

## Earlier: one spacing on every page (on `main` with the owner's yes)
- 16px between stacked things and after a hairline, 8px in lists, in every app. `src/theme/card-spacing.test.ts` now fails 12px between stacked things and any 20px step, and it runs before each deploy.
- `npm run check:layout` opens every page at 402px, 320px and 820px (an upright iPad) with invented rows and fails on overlaps and on anything wider than the screen. By hand, not in CI: it needs Playwright.
- Fixed on a phone: Watchlist tabs on one row, two posters across from 320px, the franchise card's strip, the week's days at 320px, the Year in review and Facts charts running off the screen, the Year in hours bar cut short, "Add another" on Budgets over the row above, Leave preferences scrolling sideways, Dev's alerts running off a 320px screen. On an upright iPad: Finance's add button over the search bar, the Franchises toolbar running off the screen.

## Earlier, on `main`
- Hosted: `20261223200000`, `20261223123000`, `20261223080000`, `20261222120000` (no payment split yet), `20261221210000`. Nightly logo cron (05:20 UTC) has not run yet.

## Not checked
- The spacing round: not seen in Safari, on a real iPhone or iPad, in dark mode, or at the larger display size. The new Finance calendar, credit and tax history pages were opened by the layout check only. 13 dialogs were measured at 402px and 1440px with invented rows; Finance's cards over the page were opened at 402px only. The layout check stops after 20 seconds of pressing on a page, so 13 long pages were not pressed to the end.
- A real iPhone or Safari; real data; "What if I spend" pressed live; the pay question and Income filing on real payments; Travel's date picker after its restyle.
- `ship-check` not run: no `floorplan/` folder in this worktree.

## Still open, carried forward
- Tooling: `supabase/sql-tests` and the drift check run by hand, not in CI; older worktrees still say `major_version = 15`.
- TV library and Places: signed-in speed; boarding pass and dark mode; physical phones.
- Connections, loading and News: a 3 s wait can still be hit on two loads within 20 s; about 1 in 10 fresh Chrome visits fail one file once (`net::ERR_FAILED`, retry loads it); the 2026-12-17 News table write is unexplained.
- Service worker: in-app browser registration failure unresolved; iOS Safari, offline edit replay and real devices unverified.

## Checks
| Check | Date | Result |
|---|---|---|
| Spacing rules applied everywhere | 2026-12-25 | Lint 0 errors, 0 warnings; typecheck; 4,762 tests after merging with the Finance tax-year work, whose three new spacing breaks were fixed; build; Impeccable 0 issues (3 advisories); `check:layout` 141 of 141 page views ok; card distances measured on 47 pages at 402px and 1440px; reviewer (Opus) twice, no regressions left: missed spots and a 4px scroll in the full-screen travel photo view fixed, that last fix measured but not reviewed; typecheck:functions not run (no functions changed); ship-check, graphify and floorplan not run (folders absent) |
| Pages remember, state per app | 2026-12-25 | See `docs/finance/STATE.md`: one set of checks for the whole folder. Floorplan and ship-check not run |
