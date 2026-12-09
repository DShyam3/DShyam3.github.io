# State

Updated 2026-12-09. Branch `main` pushed to `origin/main`. Hosted Supabase migrations `20261209223000_finance_transaction_netting.sql` and `20261209230000_finance_composable_rules_and_dismissals.sql` applied, and `truelayer-sync` deployed.

## Pushed
- **2026-12-09:** Finance Full Redesign Pass 3 — Investments & Goals (`InvestmentsTab.tsx`, `GoalsSurface.tsx`): upgraded Investments header, 4 KPI cards, Holdings table, Asset Allocation card, and Goals list/detail views to the calm Copilot/Monarch `rounded-2xl` sans-serif + Space Mono figures visual language (Debts & Student Loan already matched).
- **2026-12-09:** Finance Full Redesign Pass 2 — Accounts, Subscriptions, Budget & Cash Flow (`9cf269df`).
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
- **Finance Redesign Passes 1–3:** Pushed to `origin/main`; live GitHub Pages deploy and signed-in browser check across all redesigned views not yet confirmed.
- **Income & Tax (`TaxIncomeSurface.tsx`):** Skipped because it has pre-existing uncommitted local WIP (`643` lines) alongside `PayslipsSection.tsx`, `EmploymentHistory.tsx`, `Leave*`, and `Index.tsx`.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Inspect `/finance` live once GitHub Pages deploys across Overview, Transactions, Subscriptions, Budget, Cash Flow, Accounts, Investments, Debts, and Goals.
2. Optional: wire an LLM provider key (`supabase secrets set`) to upgrade `Ask Your Money` with open-ended conversational phrasing, or finish/commit the local `TaxIncomeSurface` / `EmploymentHistory` / `Leave` WIP.

## Blockers
- None.
