# State

Updated 2026-12-13. Branch `main`. Last commit `4868c5cc` is pushed; Pages run `49135115276` deployed it. Peer sessions share this checkout: Travel and the map atlas are staged, not committed; Home styling remains uncommitted.

## Finance work: committed on `main`, NOT pushed, not shipped (2026-12-13)
- Five items: the Leave neighbouring-year test; student-loan thresholds in the tax engine; the subscription audit on Recurrings; the Merchants tab; safe to spend, net worth milestones and Year in review.
- Reviewer (Opus) findings fixed. Browser-checked on localhost at desktop and 375 px.
- Decisions closed: `REHAUL_HISTORY.md`, one entry dated 2026-12-13.
- Still open:
  - Push: waiting for the owner. The commit leaves out peers' staged Travel work and the Watchlist `DiscoverySection.tsx` edit.
  - Dropping `finance_tax_configs`: waits for the owner's OK. Nothing in the app reads or writes it.
  - Bank transfers to people show as merchants in Merchants. Could reuse the People matcher to leave them out.
  - A card repayment set up as a bill double-counts in safe to spend. Needs a "pays card" marker on bills.
  - "Unused for N months" has no usage signal.
  - Safe to spend shows "—" for a second or two when Finance reloads on a return visit after 10 minutes (same as Forecast).
  - Unverified: Safari focus ring on the Merchants buttons (not checked in Safari).

## Published and verified (other sessions)
- `4868c5cc` shipped (Pages run `49135115276`): account AER; costly-debt alert on the cash rate (`cashRateOf`, else the 10% rule); neighbouring-year Leave plans take that year's carry-over and bank holidays; one `ShowFiguresButton` for the payslip sheet and dialogs. Migration `20261213170000` applied to hosted. Not checked: saving a real rate, the alert's new wording live.
- `7f9a32b4`, `2be65de0` and `292dbdee` (Discover, Leave, Calculator, sheet fixes) are on `origin/main`. Pages run `49125003069` deployed `292dbdee`.
- `cbe62899` and the Income files behind `18086d6d` are on `origin/main`. Nine Supabase functions including `watchlist-cron-sync` deployed separately. 160 sampled Edge and cron batches have trace IDs in Supabase; hosted Grafana ingestion is unverified.
- Storage review: 19 unmatched Finance documents older than seven days (1.75 MB). Nothing was deleted.
- Discover (`73ec6ca4`, Pages run `49124749602`) ranks matches by recent viewing, language, directors and leads. Live Chrome showed 10 recommendations within 534 ms. Writes, second-device dismissals and real phones unverified.

## Income & tax (`45badd67` on main)
- Income is one section at `/finance/income` (Overview, Payslips, Calculator, Leave, People); Pay breakdown at `/finance/income/breakdown`. The old Tax & Pay page is deleted. Money Hub is public at `/thoughts/money-hub` and reads no finance data.
- Leave: booked entries have Edit where offered, and Remove. Preferences sheet per leave year. Payslips: a PDF is read in the browser; a PNG or JPEG is kept, not read.
- Open: a real payslip PDF was run through both paths on localhost, nothing saved; the owner decides whether to apply "Use the PDF's values". iOS Safari and the phone drawer unchecked.

## Checks, by local task
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-13 | 0 errors, 0 warnings (whole repo) |
| `npm run typecheck`, `typecheck:functions` | 2026-12-13 | passed |
| Vitest | 2026-12-13 | full suite 3,801 tests in 215 files; finance, lib and theme 2,476 tests after the last fixes |
| `npm run build` | 2026-12-13 | passed |
| Impeccable | 2026-12-13 | 0 anti-patterns |
| `4868c5cc` snapshot alone | 2026-12-13 | tsc 0, lint 0, build, 2,454 finance/integration tests |
| Travel atlas and replay | 2026-12-13 | 150 targeted tests in 25 files; Chrome desktop and 320/390 px |
| Discover `73ec6ca4` | 2026-12-13 | lint, both typechecks, build, 182 Deno and 3,871 Vitest tests passed |
| Dependency updates | 2026-12-13 | npm audit 0 vulnerabilities |
| Site scan | 2026-12-13 | Ship-check 92/100 (beta); separate Semgrep 0 findings; security checklist audit pending |

## Open, carried forward (other sessions, unverified)
- Payslip Show figures (`7f9a32b4`, `4868c5cc`): browser-checked at 375 px and desktop. A real PDF in Add: 9 of 10 fields filled.
- `cde02f13` and `e60b1e86` merged in `292dbdee`: iOS Safari and the phone drawer unchecked.
- Live signed-out Chrome: service worker activated; zero table GETs on immediate reload. The in-app browser registration failure is unresolved.
- Carried forward, unverified: iOS Safari service worker, back-swipe and focus; offline edit replay; Travel EXIF upload; live credit score reminder; Watchlist favourites backfill; Money Hub on real devices; dark mode; signed-in `/dev` and real save timings.

## Other work
- Leave optimiser and policy (`18086d6d`, `cbe62899`): signed-in check of the Settings policy controls and Leave tab is open.
- Watchlist: Discover priority, Upcoming grid, home-platform ranking. Confirm a sync updates multi-platform originals (Percy Jackson, Netflix to Disney+). Signed-in writes and real phones unchecked.
- Travel refinements (zoom labels, Street overview, smoother zoom, Military survey, journey replay controls) are local and uncommitted. Deployment, live Pages and real phone checks remain open.

## Next (in order)
1. Owner: real Boosted Savings balance; sort code and last 4 on same-named manual accounts; top merchants in By merchant.

## Blockers
- Hosted Grafana needs an OTLP endpoint and credentials in Supabase secrets. Peer sessions share this checkout; keep unrelated working tree edits separate.
