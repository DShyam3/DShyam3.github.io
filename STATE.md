# State

Updated 2026-12-13. Branch `main`: the finance commit after `d20c7313` is committed and pushed. Uncommitted in the tree: Home styling, the Discover feedback work and other sessions' edits.

## Finance: committed and pushed (the commit after `d20c7313`)
- People left out of merchant rankings. Merchants, Year review's top merchants and Ask's "Top merchants" leave out payments to people (People matcher). A name the merchant directory knows is never read as a person. A payee hidden on People counts as a merchant again. Ask's top merchants defaults to the current year.
- A recurring bill can name the credit card it pays off (`finance_recurring_bills.pays_account_id`). Safe to spend counts each card balance once; its breakdown adds "(£x of card balances already in bills)".
- `finance_tax_configs` dropped (migration 20261213200100). Its values live in the tax engine. A JSON backup of its 2 rows is in `backups/` (git-ignored).
- Checks, 2026-12-13: lint 0 errors / 0 warnings; tsc (src) passed; typecheck:functions passed; build passed; impeccable 0 anti-patterns; vitest across src/lib, src/features/finance, src/integrations, src/theme. Reviewed by `reviewer` (Opus); its findings are fixed.
- Hosted DB: migrations 20261213200000 (pays_account_id) and 20261213200100 (drop finance_tax_configs) applied and verified on the hosted project.
- Open: confirm the Pages deploy of this commit.
- Unverified: the Edit bill dialog's "Pays off a card" is not browser-checked (the main profile has no recurring bills); covered by tests only. Saving an edit clears a link to a closed or missing card. The "already in bills" note has not been seen live (no bill linked yet).
- Known limits: initials-style shop names the directory does not know (e.g. a made-up "A B HARDWARE") can still read as people; Hide fixes each. A bank-format row whose surname is a brand ("COSTA J") reads as the shop, and Hide cannot fix that.
- Not deployed: Edge Function `merchant-logo-cache` has an updated alias copy (WHSmith, HMRC, Sainsbury's/Morrisons spellings). Only affects logos.
- Local Supabase stack not reset against the new migrations.
- Risk: stale worktrees `.claude/worktrees/watchlist-steady-offline` and `.claude/worktrees/modest-greider-10120d` still read and write `finance_tax_configs`. They break if run or merged.

## Finance: shipped in `6708ef6b`, merged in `d20c7313` (pushed, live)
- Merchants tab, safe to spend, net worth milestones, Year in review, subscription audit, student-loan thresholds in the tax engine. Browser-checked on localhost at desktop and 375 px. Not yet opened signed-in on the live site.
- Still open: "Unused for N months" has no usage signal. Safe to spend shows "—" for a second or two on a return visit after 10 minutes. Safari focus ring on the Merchants buttons not checked.

## Discover feedback — local, uncommitted and undeployed
- Not interested ranks unseen matches at once; Skip pauses the batch for 24 hours and never trains taste. Revert removes the dismissal and its influence.
- Simulated Chrome checked replacements, undo, reload, skip expiry and 390 px. Still unverified: signed-in writes, second-device sync, a real phone.

## Published and verified (other sessions)
- `4868c5cc` shipped (Pages run `49135115276`): account AER; costly-debt alert on the cash rate; neighbouring-year Leave plans; one `ShowFiguresButton`. Migration `20261213170000` applied to hosted. Not checked: saving a real rate, the alert's wording live.
- `7f9a32b4`, `2be65de0`, `292dbdee` on `origin/main`; Pages run `49125003069` deployed `292dbdee`.
- `cbe62899` and the Income files behind `18086d6d` on `origin/main`. Nine Supabase functions deployed separately. Hosted Grafana ingestion unverified.
- Discover (`73ec6ca4`, Pages run `49124749602`): live Chrome showed 10 recommendations within 534 ms. Writes, second-device dismissals and real phones unverified.
- Storage review: 19 unmatched Finance documents older than seven days (1.75 MB). Nothing deleted.

## Income & tax (`45badd67` on main)
- Income is one section at `/finance/income` (Overview, Payslips, Calculator, Leave, People); Pay breakdown at `/finance/income/breakdown`. Money Hub is public at `/thoughts/money-hub` and reads no finance data.
- Open: a real payslip PDF was run through both paths on localhost, nothing saved; the owner decides whether to apply "Use the PDF's values". iOS Safari and the phone drawer unchecked.

## Checks, by local task
| Check | Date | Result |
|---|---|---|
| Finance items (above) | 2026-12-13 | lint, tsc, typecheck:functions, build, impeccable, vitest 2,712 |
| `npm run lint` (repo-wide, earlier) | 2026-12-13 | 0 errors, 0 warnings |
| Travel atlas and replay | 2026-12-13 | 150 targeted tests in 25 files; Chrome desktop and 320/390 px |
| Discover `73ec6ca4` | 2026-12-13 | lint, both typechecks, build, 182 Deno and 3,871 Vitest tests passed |
| Dependency updates | 2026-12-13 | npm audit 0 vulnerabilities |
| Site scan | 2026-12-13 | Ship-check 92/100 (beta); separate Semgrep 0 findings; security checklist audit pending |

## Open, carried forward (other sessions, unverified)
- Payslip Show figures (`7f9a32b4`, `4868c5cc`): browser-checked at 375 px and desktop. A real PDF in Add: 9 of 10 fields filled.
- `cde02f13` and `e60b1e86` merged in `292dbdee`: iOS Safari and the phone drawer unchecked.
- Live signed-out Chrome: service worker activated. The in-app browser registration failure is unresolved.
- Carried forward, unverified: iOS Safari service worker, back-swipe and focus; offline edit replay; Travel EXIF upload; live credit score reminder; Watchlist favourites backfill; Money Hub on real devices; dark mode; signed-in `/dev` and real save timings.

## Other work
- Leave optimiser and policy (`18086d6d`, `cbe62899`): signed-in check of the Settings policy controls and Leave tab is open.
- Watchlist: Discover priority, Upcoming grid, home-platform ranking. Signed-in writes and real phones unchecked.
- Travel refinements (`34278f6b`): deployment, live Pages and real phone checks remain open.

## Next and blockers
- Owner: commit and push the finance items when OK'd; real Boosted Savings balance; sort code and last 4 on same-named manual accounts; top merchants in By merchant.
- Hosted Grafana needs an OTLP endpoint and credentials in Supabase secrets. Peer sessions share this checkout; keep unrelated working tree edits separate.
