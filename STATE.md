# State

Updated 2026-12-10. Branch `main` pushed to `origin/main` (clean working tree). Hosted Supabase migration `20261210120000_finance_bank_account_identifiers.sql` applied and `truelayer-sync` deployed.

## Pushed
- **2026-12-10 (Account identifiers + Cashback summary):**
  - Added `sort_code` (6 digits) and `account_number_last4` (4 digits) to `finance_bank_accounts` (`supabase/schemas/40_finance.sql`, migration `20261210120000_finance_bank_account_identifiers.sql`), `truelayer-sync`, `BankAccount` type, row mappers, `FinanceDataContext` select list, `AccountInspector` subtitle (`XX-XX-XX ••1234`), and `BankAccountsSection` Edit Account dialog. Excluded from Ask Your Money LLM projection (allowlist).
  - Added pure cashback module `src/lib/finance/cashback.ts` + `cashback.test.ts` (10 tests, integer-pence math, money-in cashback/rebate/Chase rewards only) and `CashbackSummaryCard.tsx` on `AccountsSurface.tsx` showing all-time total, yearly totals, filterable monthly bar chart, and per-account breakdown.
  - Calibrated Revolut Boosted savings against live transfer history (£5,360.89 net principal + £50.94 accrued interest = £5,411.83 pre-transfer / £5,911.83 post-£500 transfer; ~4.87% implied AER).
- **2026-12-10 (Finance Brief + Income/Leave polish):** Single Hero Today, inline Assistant Stack, Unified Net Worth, Provenance & Needs Attention filter, employment history & leave insights updates.
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-10 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-10 | 0 errors |
| `npm run typecheck:functions` | 2026-12-10 | pass |
| `npm run build` | 2026-12-10 | green |
| Vitest (`cashback`, `rls-admin-check`) | 2026-12-10 | 15/15 passed |
| `impeccable detect src/` | 2026-12-10 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-10 | updated |

## Still open / unverified
- **Live GitHub Pages deploy & signed-in browser check:** Pending for account identifiers, Cashback summary card, Today hero, inline Assistant Stack, Net worth balance sheet, and Transactions provenance/Needs attention filter. Re-sync TrueLayer once live to backfill sort codes and last-4 digits.
- **Jobs popup, leave planner, Leave insights** (landed in `a2df707a`): two Opus review passes fixed; not checked signed-in. Known limit: a second employer whose first payslip lands after this job's latest marks this job not current until its next payslip (`paidElsewhereSince`, `employment-history.ts`). Owner data: 2027 "India Trip"/"India Holiday" booked twice; sick entry "Flu" ends before it starts.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Trigger a TrueLayer sync on `/finance` to populate sort codes and last-4 digits on synced accounts, and verify the Cashback earned card on live data.
2. Optional: add Revolut Boosted Savings (£5,911.83) as a manual savings account, import Trading 212 / Kraken / SEI holdings, or wire an LLM key for `Ask Your Money`.

## Blockers
- None.
