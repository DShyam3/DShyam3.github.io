# State

Updated 2026-12-09. Branch `main` pushed to `origin/main`. Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql` and `20261209230000_finance_composable_rules_and_dismissals.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Finance Full Redesign Pass 2 — Accounts, Subscriptions, Budget & Cash Flow (`BankAccountsSection.tsx`, `SubscriptionRadarSection.tsx`, `RecurringsTab.tsx`, `BudgetSurface.tsx`, `BudgetRebalanceCard.tsx`, `CashFlowSurface.tsx`): added 3-tile balance snapshot (`Cash & savings`, `Credit card balances`, `Net liquid cash`) to Accounts, hid empty suggested-recurrings box on Subscriptions, replaced Cash Flow dropdown with an inline segmented period switcher, and aligned all four views to the calm Copilot/Monarch visual language (`rounded-2xl`, sans-serif headings/labels, Space Mono figures).
- **2026-12-09:** Finance Full Redesign Pass 1 — Monarch/Copilot Shell, Overview & Transactions (`c63f07c6`).
- **2026-12-09:** Spending tab performance fix (`29e92663`); Finance OS Blueprint + Phases 1–5 (`d9fd7ed2`, `f5637713`, `1e2fef13`, `d9faceb7`, `07a00cdb`).
- **2026-12-09:** Bank logos in Finance (`6115aa3d`, `593cd214`, `merchant-logo-cache` v25), TrueLayer card sign fix, Bank account inspector tenure & spending analytics.
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass |
| `npm run build` | 2026-12-09 | green |
| Targeted Vitest (`spacing-grid.test.ts`, `surfaces.test.ts`) | 2026-12-09 | 16/16 passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Finance Redesign Passes 1 & 2:** Pushed to `origin/main`; live GitHub Pages deploy and signed-in browser check of the new sidebar, Overview, Transactions, Accounts, Subscriptions, Budget, and Cash Flow views not yet confirmed.
- **Income & Tax (`TaxIncomeSurface.tsx`):** Skipped in Pass 2 because it has pre-existing uncommitted local WIP (`643` lines) alongside `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `Leave*`, and `Index.tsx`.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys across Overview, Transactions, Accounts, Subscriptions, Budget, and Cash Flow.
2. Decide whether to finish/commit the local `TaxIncomeSurface` / `EmploymentHistory` / `Leave` WIP and then apply the same calm visual language to Income & Tax, Investments, Debts, and Goals.

## Blockers
- None.
