# State

Updated 2026-12-09. Branch `main` pushed to `origin/main`. Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql` and `20261209230000_finance_composable_rules_and_dismissals.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Finance Full Redesign Pass 1 — Monarch/Copilot Shell, Overview & Transactions (`FinancePage.tsx`, `DashboardSurface.tsx`, `AskMoneyBar.tsx`, `TransactionsTab.tsx`, `SpendPacingCard.tsx`, `HistoricalNetWorthCard.tsx`): flat 10-destination Monarch-style left sidebar on desktop (compact scrollable pill nav on mobile), inline sub-tab switches for grouped tools (`Debts & Loans`, `Goals & Plan`, `Income & Tax`), calm Overview (1-line `AskMoneyBar`, 3 KPI tiles, on-demand Action Center modal, twin charts, clean sans-serif recent transactions + right rail), and streamlined Transactions (4-control toolbar, on-demand `Fixes & transfers` modal, canonical merchant names, no noisy `Reviewed` subtitle).
- **2026-12-09:** Spending tab performance fix (`29e92663`): day-indexed FX matching, removed char 3-gram classifier bloat, $O(1)$ map lookup in `TransferReviewSection.tsx`.
- **2026-12-09:** Finance OS Blueprint + Phases 1–5 (`d9fd7ed2`, `f5637713`, `1e2fef13`, `d9faceb7`, `07a00cdb`).
- **2026-12-09:** Bank logos in Finance (`6115aa3d`, `593cd214`, `merchant-logo-cache` v25), TrueLayer card sign fix, Bank account inspector tenure & spending analytics.
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass |
| `npm run build` | 2026-12-09 | green |
| Targeted Vitest (`9` files, `76` tests) | 2026-12-09 | 76/76 passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Finance Redesign Pass 1:** Pushed to `origin/main`; live GitHub Pages deploy and signed-in browser check of the new sidebar, Overview, and Transactions views not yet confirmed.
- **Finance Redesign Pass 2 (planned):** Roll the same calm Copilot/Monarch visual world to Accounts, Budget, Subscriptions, Cash Flow, and Income & Tax.
- **Uncommitted in local tree (untouched by this session):** `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `employment-history.ts`, `employment-history.test.ts`, `leave-insights.test.ts`.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys (new Monarch flat sidebar, calm Overview, streamlined Transactions + Fixes modal).
2. Roll the same Copilot/Monarch visual language to **Accounts & Net Worth**, **Budget**, **Subscriptions**, and **Income & Tax**.

## Blockers
- None.
