# State

Updated 2026-12-10. Branch `main` pushed to `origin/main` (clean working tree). Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql`, `20261209230000_finance_composable_rules_and_dismissals.sql`, and `20261209234500_finance_bank_account_closed_on.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-10:** Finance Brief Implementation — Single Hero Today, Inline Assistant Stack, Unified Net Worth, Provenance & Correctness Fixes:
  - Fixed `merchantLogos` `Map` bracket lookup bug (`[]` → `.get()`) in `TransactionFixesCard.tsx`, `SubscriptionRadarSection.tsx`, and `MerchantDossierDialog.tsx`.
  - Removed made-up defaults (`£1,500` budget and `25th` payday) in `src/lib/finance/pacing.ts`; added `inferPaydayFromRecords` (payslips → salary deposits → settings) and `computeLiquidCash` (single tested liquid/safe-to-spend definition shared with `BankAccountsSection.tsx`).
  - Consolidated `Accounts`, `Investments`, `Debts`, and `Student loan` into one **Net worth** balance sheet destination in `FinancePage.tsx` (`8` sidebar destinations, all legacy URLs preserved) and placed `HistoricalNetWorthCard` (`1M` / `1Y` / `Since 2020` + reconstructed vs snapshot provenance + UK ISA/Pension bars) atop `AccountsSurface.tsx`.
  - Rebuilt **Today** (`DashboardSurface.tsx` + `SpendPacingCard.tsx`): one Hero (Safe to spend until payday + pacing curve beside it, no repeated figures), inline Copilot-style Assistant Stack (`TransactionFixesCard`, `BudgetRebalanceCard`, `InsightsFeedCard`, collapsing to `"All caught up · last synced …"`), 2020→now Net Worth band, Recent activity, and Coming up (14 days) with live bank-settled bill status.
  - Upgraded **Transactions** (`TransactionsTab.tsx`): added `Bank` / `You` provenance chips and replaced `Pending`/`Reviewed` with an exception-only `Needs attention` filter; added `ISA`/`LISA`/`Pension` tax-wrapper labels to `AccountInspector.tsx`.
- **2026-12-09:** Income & Tax WIP landed (`f9d6cb41`), Accounts declutter + `closed_on` + smoke-test cleanup (`430d2210`), Finance Full Redesign Passes 1–3 (`c63f07c6`, `9cf269df`, `56fda8f6`).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-10 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-10 | 0 errors |
| `npm run typecheck:functions` | 2026-12-10 | pass |
| `npm run build` | 2026-12-10 | green |
| Targeted Vitest (`pacing`, `surfaces`, `spacing-grid`) | 2026-12-10 | 20/20 passed |
| `impeccable detect src/` | 2026-12-10 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-10 | updated |

## Still open / unverified
- **Live GitHub Pages deploy & signed-in browser check:** Pending for the new Today hero, inline Assistant Stack, Net worth balance sheet, and Transactions provenance/Needs attention filter.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys across Today, Transactions, and Net worth on your real 2020–2026 ledger.
2. Optional: import real Trading 212 / Kraken / SEI Master Trust holdings, or wire an LLM key (`supabase secrets set`) for conversational `Ask Your Money`.

## Blockers
- None.
