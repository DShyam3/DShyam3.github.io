# State

Updated 2026-12-09. Branch `main` pushed to `origin/main` (clean working tree). Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql`, `20261209230000_finance_composable_rules_and_dismissals.sql`, and `20261209234500_finance_bank_account_closed_on.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Income & Tax WIP landed (`TaxIncomeSurface.tsx`, `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `LeaveInsights.tsx`, `LeaveSuggestions.tsx`, `employment-history.ts`, `leave-insights.ts`, `Index.tsx`): fixed final part-month `endDate` inference in `employment-history.ts`, fixed Sep 14–17 break expectation in `leave-insights.test.ts`, and aligned the Income & Tax top cards (Total Compensation, Breakdown Rates, Holiday Tracker) to the calm Copilot/Monarch `rounded-2xl` sans-serif + Space Mono figures visual language.
- **2026-12-09:** Accounts declutter, Close/Reopen account (`closed_on`), and live smoke-test cleanup (`430d2210`).
- **2026-12-09:** Finance Full Redesign Passes 1–3 (`c63f07c6`, `9cf269df`, `56fda8f6`).
- **2026-12-09:** Spending tab performance fix (`29e92663`); Finance OS Blueprint + Phases 1–5 (`d9fd7ed2`, `f5637713`, `1e2fef13`, `d9faceb7`, `07a00cdb`).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass |
| `npm run build` | 2026-12-09 | green |
| Targeted Vitest (`employment-history`, `leave-insights`, `spacing-grid`) | 2026-12-09 | 71/71 passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Full Finance Redesign + Accounts Close + Income & Tax:** Live GitHub Pages deploy and signed-in browser check pending.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys across all sidebar tabs on real data.
2. Import real Trading 212 / Kraken / SEI Master Trust holdings into **Investments**, or wire an LLM provider key (`supabase secrets set`) for conversational `Ask Your Money`.

## Blockers
- None.
