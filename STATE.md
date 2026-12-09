# State

Updated 2026-12-09. Branch `main` pushed to `origin/main` (clean working tree; migrations `20261209193000_bank_account_opened_on.sql` & `20261209194000_fix_truelayer_card_tx_signs.sql` applied on hosted Supabase, `truelayer-sync` v57 deployed).

## Pushed
- **2026-12-09:** TrueLayer credit card sign fix (`supabase/functions/truelayer-sync/index.ts`, `supabase/migrations/20261209194000_fix_truelayer_card_tx_signs.sql`): removed negation for `kind === 'cards'` (deployed as `truelayer-sync` v57) and flipped historical `tl_card_*` rows on hosted Supabase so card spend is positive and repayments (`PAYMENT RECEIVED - THANK YOU`, etc.) are negative across all cards.
- **2026-12-09:** Bank account inspector tenure & spending analytics (`src/lib/finance/account-spend.ts`, `account-spend.test.ts`, `AccountInspector.tsx`, `BankAccountsSection.tsx`, `FinanceDataContext.tsx`, `finance-rows.ts`, `types.ts`, `supabase/schemas/40_finance.sql`, `supabase/migrations/20261209193000_bank_account_opened_on.sql`, `FEATURES.md`): clicking any bank account/card shows account age (optional `opened_on` date or earliest transaction fallback), all-time spend, YTD spend, monthly average, peak month, monthly spending bar chart since first spend (All/24M/12M toggle), and yearly spend breakdown computed from `useSpendingLedger()`. Pushed to GitHub Pages; live deploy not yet confirmed.
- **2026-12-08:** Travel World Flags & Capitals card + violet World Capital hexes (`CountryFlagsDialog.tsx`, `TravelPage.tsx`, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `public/countries.json`, `responsive.css`). Live deploy not yet confirmed.
- **2026-12-08:** Bathymetry map surface, Travel journal indexes, Watchlist performance (`7a11c7e5`, `89d768cc`, `3b61b219`); Recipe import (`28b6243e`, `links-metadata` v5, `item-image` v6); Travel Flight Map & Wrapped (`8a8f396b`, `20261208160000`).
- **2026-12-07:** Travel read policies (`20261207230000`); Bank Reconnect (`truelayer-sync` v55); Hugging Face recheck (`20261207220000`, `news-sync` v8).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run build` | 2026-12-09 | green |
| Vitest `account-spend.test.ts` + `rls-admin-check.test.ts` | 2026-12-09 | 2 files, 9 passed |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated |

## Still open / unverified
- **Bank account inspector spend & tenure + card sign fix:** pushed; live GitHub Pages deploy and signed-in browser check not yet confirmed.
- **Travel World Flags card & Capital hexes:** pushed; live GitHub Pages deploy not yet confirmed.
- **Recipe import / Watchlist performance / Travel Flight Map & Wrapped / Bank Reconnect:** pushed, unverified live signed in.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Review and commit/push the bank account inspector changes, then test clicking an account (e.g. HSBC) in `/finance` -> Wealth -> Accounts.
2. Owner: verify `/travel` live on GitHub Pages (World flags card + violet capital hexes) and test Recipe import.

## Blockers
- None.
