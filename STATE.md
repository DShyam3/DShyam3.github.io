# State

Updated 2026-12-09. Branch `main` pushed to `origin/main` (Finance OS Blueprint + Phases 1 & 2). Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql` and `20261209230000_finance_composable_rules_and_dismissals.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Finance OS Blueprint + Phases 1 & 2 (`FINANCE_BLUEPRINT.md`, `transfer-detection.ts`, `tx-netting.ts`, `tx-classifier.ts`, `tx-fixes.ts`, `merchant.ts`, `category-rules.ts`, `review.ts`, `bill-schedule.ts`, `TransactionFixesCard.tsx`, `MerchantDossierDialog.tsx`, `CategoryRulesDialog.tsx`, `TransferReviewSection.tsx`, `TransactionsTab.tsx`, `RecurringsTab.tsx`, `DashboardSurface.tsx`, `FinanceDataContext.tsx`, `useFinanceAlerts.ts`, `AlertList.tsx`, `StatementImportDialog.tsx`, `truelayer-sync/index.ts`, migrations `20261209223000` & `20261209230000`). Live GitHub Pages deploy and signed-in browser check not yet confirmed.
- **2026-12-09:** Bank logos in Finance (`6115aa3d`, `593cd214`, `merchant-logo-cache` v25), TrueLayer card sign fix, Bank account inspector tenure & spending analytics.
- **2026-12-08:** Travel World Flags & Capitals, Bathymetry map, Recipe import, Watchlist performance, Travel Flight Map & Wrapped.
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass |
| `npm run build` | 2026-12-09 | green |
| Vitest, full suite (`--maxWorkers=4`) | 2026-12-09 | 178 files passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Finance OS Phases 1 & 2:** Pushed to `origin/main` and DB/sync deployed; live GitHub Pages deploy and signed-in browser check not yet confirmed.
- **Uncommitted in local tree (untouched by this session):** `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `employment-history.ts`, `employment-history.test.ts`.
- **Finance OS Phases 3 & 4:** Planned in `FINANCE_BLUEPRINT.md` (Phase 3: Subscription Lifecycle Radar, Copilot `Budget suggestions` / `Rebalance` card, Snoop-style Insights; Phase 4: Historical Net Worth 2020–now, Copilot Pacing & Safe-to-Spend, `Ask Your Money`).
- **Bank logos / Account inspector / Travel World Flags / Recipe import:** Pushed, live signed-in browser check still pending.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Verify `/finance` live once GitHub Pages deploys: auto-linked transfers audit drawer, `Transaction fixes` card, Merchant Dossier, and bank-settled bills.
2. Build Finance OS Phase 3 (Subscription Lifecycle Radar 2020–now, Copilot `Budget suggestions` / `Rebalance` card, and Snoop-style proactive Insights).
3. Build Finance OS Phase 4 (Historical Net Worth 2020–now + Student Loan toggle + UK tax wrappers, Payday-to-Payday Copilot Pacing & Safe-to-Spend, and `Ask Your Money`).

## Blockers
- None.
