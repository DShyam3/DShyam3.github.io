# About state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- ABO-F1, F3, F6, C1 and C2 are built on `claude/elegant-mccarthy-x2jil7`, joined with the other three new features. **Not on `main`, so not on the site.** No migration.
- The three forms on this page ask before a stray tap or Escape throws away typed words.
- No role held a description on hosted when this was built (read 2026-12-26). Look again before publishing: any saved
  since becomes visible on the page.
- The printed CV look, and ABO-F8 (each fact once, the site index last), are built on `claude/fix-about-bugs`, on top
  of that branch. **Not joined, not on `main`.** No migration.
- Waiting for the owner: words for each role, and what ABO-F5 and F7 need.

## Checks

| Check | Date | Result |
|---|---|---|
| The printed CV look, ABO-F8 | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,994 tests; build; Impeccable 0 issues (3 advisories); `check:layout` on Home alone, 5 widths and both sizes, 0 faults; looked at from 320 to 1512px on invented rows. Reviewer (Opus) findings fixed, not reviewed again. Not seen: the real logos, a real phone |
| F1, F3, F6, C1, C2 | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,969 tests; build; Impeccable 0 issues (3 advisories); the row, the text editor and the role lines tried in Chromium at 320, 402 and 1512px on invented rows; reviewer (Opus) findings fixed, not reviewed again. `check:layout` on Home, Books, Travel and the Income pages at 5 widths and both sizes, 0 faults; the other pages not run. Not run: ship-check, graphify, floorplan. Not seen: Building and Latest essay with a row in them |
