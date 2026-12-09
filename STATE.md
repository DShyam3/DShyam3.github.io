# State

Updated 2026-12-09. Branch `main` pushed to `origin/main`. Migrations `20261209193000_bank_account_opened_on.sql` & `20261209194000_fix_truelayer_card_tx_signs.sql` applied on hosted Supabase, `truelayer-sync` v57 deployed.

## Pushed
- **2026-12-09:** Bank logos in Finance (`6115aa3d`, `593cd214`): `BankLogo.tsx` on account cards (RecordInspector `leading` slot) and the TrueLayer connections list (TrueLayer icon hotlink removed); bank entries in `merchant-directory.ts` + test; `merchant-logo-cache` also counts account issuers and connection provider names.
- **2026-12-09:** TrueLayer credit card sign fix (`supabase/functions/truelayer-sync/index.ts`, `supabase/migrations/20261209194000_fix_truelayer_card_tx_signs.sql`): removed negation for `kind === 'cards'` (deployed as `truelayer-sync` v57) and flipped historical `tl_card_*` rows on hosted Supabase so card spend is positive and repayments are negative across all cards.
- **2026-12-09:** Bank account inspector tenure & spending analytics (`src/lib/finance/account-spend.ts`, `account-spend.test.ts`, `AccountInspector.tsx`, `BankAccountsSection.tsx`, `FinanceDataContext.tsx`, `finance-rows.ts`, `types.ts`, `supabase/schemas/40_finance.sql`, `supabase/migrations/20261209193000_bank_account_opened_on.sql`, `FEATURES.md`). Pushed to GitHub Pages; live deploy not yet confirmed.
- **2026-12-08:** Travel World Flags & Capitals card + violet World Capital hexes (`CountryFlagsDialog.tsx`, `TravelPage.tsx`, `routeOverlay.ts`, `DotMatrixGlobe.tsx`, `public/countries.json`, `responsive.css`). Live deploy not yet confirmed.
- **2026-12-08:** Bathymetry map surface, Travel journal indexes, Watchlist performance (`7a11c7e5`, `89d768cc`, `3b61b219`); Recipe import (`28b6243e`, `links-metadata` v5, `item-image` v6); Travel Flight Map & Wrapped (`8a8f396b`, `20261208160000`).
- **2026-12-07:** Travel read policies (`20261207230000`); Bank Reconnect (`truelayer-sync` v55); Hugging Face recheck (`20261207220000`, `news-sync` v8).
- **Hosted, not in git:** `20261208100000_clear_bulk_mark_watch_dates` (backup `backups/watch-dates-2026-12-08.json`, local only).

## Bank logos: deploy gap
- **Deployed to hosted:** `merchant-logo-cache` once (version after v23), with HSBC, Santander, Revolut, Kraken.
- **Not deployed:** the Monzo/Chase/Vanguard/SEI additions in `593cd214`. Redeploy was blocked by permission; owner must run `supabase functions deploy merchant-logo-cache --project-ref yvtiybyuifkiwyrnjebe`.
- **Unverified:** the new logos (hsbc, santander, revolut, kraken) are not yet in the cache. They populate on the next bank sync (the function is admin-only). Not checked in a signed-in browser (`/finance` redirects signed-out visitors).

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-09 | 0 errors, 0 warnings |
| `npm run typecheck` | 2026-12-09 | 0 errors |
| `npm run typecheck:functions` | 2026-12-09 | pass (reported from session) |
| `npm run build` | 2026-12-09 | green |
| Vitest, full suite | 2026-12-09 | 174 files, 3448 tests passed (reported from session) |
| `impeccable detect src/` | 2026-12-09 | 0 anti-patterns |
| `graphify update .` + floorplan refresh/build | 2026-12-09 | updated for the account-spend work; not re-run for bank logos |

## Still open / unverified
- **Bank logos:** pushed; Monzo/Chase/Vanguard/SEI not deployed in `merchant-logo-cache`; new logos unverified in a signed-in browser.
- **Bank account inspector spend & tenure + card sign fix:** pushed; live GitHub Pages deploy and signed-in browser check not yet confirmed.
- **Travel World Flags card & Capital hexes:** pushed; live GitHub Pages deploy not yet confirmed.
- **Recipe import / Watchlist performance / Travel Flight Map & Wrapped / Bank Reconnect:** pushed, unverified live signed in.
- **Carried forward, unverified:** iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist standalone favourites backfill.

## Next (in order)
1. Owner runs the `merchant-logo-cache` deploy command above, then runs a bank sync and checks the logos on `/finance`.
2. Test clicking an account (e.g. HSBC) in `/finance` -> Wealth -> Accounts for the spend and tenure view.
3. Owner: verify `/travel` live on GitHub Pages (World flags card + violet capital hexes) and test Recipe import.

## Blockers
- Edge function deploy for Monzo/Chase/Vanguard/SEI logos blocked by permission; needs the owner.
