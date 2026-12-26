# Finance plan

A private UK money app: banking, spending, bills, tax and payslips, debts, investments, retirement.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md) and the longer specification in [BLUEPRINT.md](BLUEPRINT.md).
Money Hub is public and belongs to [Thoughts](../thoughts/PLAN.md). Priorities and sizes are explained
in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/finance/`. Sums: `src/lib/finance/`.

## Next, in order

1. **FIN-F1, FIN-F2 and FIN-F3**, three warnings on Today from data already held.
2. **FIN-F4 and FIN-F5**, a broker import that knows pence, then the debt what-if.
3. **FIN-F26**, the emergency fund in months.
4. **FIN-F6**, the rest of the investment prices: Kraken, then EODHD.

The rule behind the order: anything that quietly shows a wrong number goes before anything that shows a
new one.

## Bugs

Found by reading the code on 2026-12-25 and 26. The fixes are live, and two rows stay open for what needs a real file or the owner. "Suspected" needs a check first.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| FIN-B5 | P3 | S | **Check one real Trading 212 export.** The column choice no longer depends on order, but no real file was tried | `src/lib/finance/investment-import.ts:294`. Ticker, symbol and epic are read first, ISIN last |
| FIN-B9 | P3 | S | **"ISA paid in" cannot be corrected by hand.** The counting itself is fixed; a typed figure to override it needs a column and is the owner's choice | `src/lib/finance/net-worth-history.ts` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| FIN-F1 | P1 | S | Today says when a bank has not synced | nothing |
| FIN-F2 | P1 | S | Low-balance warning on Today, from the forecast's `firstBelowZero` | nothing |
| FIN-F3 | P1 | S | Date reminders: membership renewals, yearly card fees, fixed and 0% rates ending, card offers ending | owner: days of notice |
| FIN-F4 | P1 | S | Broker import reads prices in pence and the file's own GBP total, instead of "Cost unknown" | nothing |
| FIN-F5 | P1 | M | Debt what-if: months and interest saved by an extra £X, highest rate first against smallest first | nothing |
| FIN-F26 | P1 | M | **Emergency fund in months**: what is in it, how many months that covers, and how much more to save. Pick 3, 6 or any number of months and the target follows what Needs has cost lately | nothing; today the target is a typed amount. Say which months the cost came from |
| FIN-F6 | P1 | L | Investment prices beyond Trading 212, which has its own update: Kraken next, then EODHD for funds held elsewhere. Then a value-over-time chart for each account and for all of them, performance against a benchmark, and allocation | check that EODHD's free key covers UK funds; see *Prices* |
| FIN-F8 | P2 | M | Statement and broker files with any columns: the owner matches them once | Lloyds, Nationwide, Starling, Revolut and Barclays are now read directly by their column names (from memory; no real file tried). This is the rest, for good |
| FIN-F9 | P2 | S | Edit a payment's date | nothing |
| FIN-F10 | P2 | S | Undo a deleted payment | Must also delete the payment's row in `finance_deleted_bank_payments`, or the next sync skips it again |
| FIN-F11 | P2 | S | Totals per tag | nothing |
| FIN-F12 | P2 | M | Move budget between categories for one month; unspent budget carried forward | owner: does overspend carry, does it reset each tax year |
| FIN-F13 | P2 | M | Savings interest expected this year against the Personal Savings Allowance | owner: which accounts are ISAs |
| FIN-F14 | P2 | L | Capital gains per tax year | pooling and 30-day rules, complete trades, fees |
| FIN-F15 | P2 | M | Things owned that are not accounts (property, car, watches, metals): name, value, date valued. Never estimated | a table |
| FIN-F16 | P2 | S | Month in review, from the year review's sums, as Copilot Money does it | nothing |
| FIN-F17 | P2 | M | Net worth and retirement milestones with a projected date | nothing |
| FIN-F18 | P2 | M | A purchase linked to an Inventory item, or a trip's spending added up | a link table; `INV-F1` first |
| FIN-F27 | P2 | M | **Savings linked to goals**: a goal follows the balance of the accounts behind it (pension and stocks ISA for retirement), and a transfer into one counts as money added | a link table; owner: can one account serve two goals |
| FIN-F28 | P2 | S | Goals grouped as short, medium and long term, with one bar for all of them | nothing |
| FIN-F29 | P2 | M | **Joint accounts**: your share of an account, used for its balance, its spending and net worth | a share column; owner: is half the usual |
| FIN-F30 | P2 | M | **Split a payment with someone** as you review it: who, how much, and what is still owed. Income's People page already spots the money coming back | *Other people's names* under *Owner decides* |
| FIN-F31 | P2 | M | **Receipts on a payment**: a photo or PDF read in the browser, its lines offered as a split across categories | a table and a private folder; the reading rules in 7.P |
| FIN-F32 | P2 | S | **Monthly check-up of subscriptions**: one pass through them, Keep or Cancel, with the price and what each has cost so far | nothing |
| FIN-F33 | P2 | S | Cash flow's bars coloured by category, with a short run-down on hover or tap | at most about six colours, the rest as Other |
| FIN-F34 | P2 | M | **Help to set a budget** from take-home pay: start from what was spent lately or a plain split of needs, wants and savings, then adjust | Rules only, no model |
| FIN-F35 | P2 | S | Banks refreshed when Finance opens and the last sync is hours old | how often each bank allows it; see *Knowing sooner* |
| FIN-F36 | P2 | M | **Payslips from any employer**: when a figure is read wrong, point at the right one and it is remembered for that layout | made-up payslips from several payroll systems as tests |
| FIN-F46 | P2 | S | The date of each account's last payment, and "from a file" told apart from "by hand" | nothing: accounts already say Linked, Not updating, From payments or By hand. Pairs with FIN-F1 |
| FIN-F51 | P3 | S | A savings rate with the day it changed, so older days keep the older rate. Until then, type the balance on the day the rate changes | a table of dated rates |
| FIN-F47 | P2 | M | **What happens as you earn more**: one graph of take-home against pay, with tax, National Insurance, student loan and pension, and your own pay marked | the owner asked again on 2026-12-26 for a graph dropped on 2026-12-13. Start from `keptBands` (`calculator-model.ts`). The Calculator already has "What each extra £10k is worth" (`KeptChart.tsx`): the new graph takes its place, not a third view. Two drawings for the owner first |
| FIN-F48 | P2 | M | **How you compare**: pay beside the UK middle for your age, savings and wealth beside households of your age, and pay beside the world. The middle person first, the average second | official tables kept in the code with their year, compared in the browser, nothing sent. Year of birth is in Plan's settings. ONS has pay by age; the wealth by age found is for whole households, 2020 to 2022. A world source is still to be chosen |
| FIN-F49 | P2 | M | **Payslip beside the calculator**: for each payslip, what the sums expect for tax, National Insurance and pension, and the difference | a tested month-by-month PAYE sum: today's works on a whole year, so a bonus or a new job would show false differences. Checked today: the student loan as one total for the year, and the latest ordinary payslip's tax against a twelfth of the year's |
| FIN-F19 | P3 | L | Pending payments | see the pending rule below |
| FIN-F20 | P3 | S | Tag or file to a goal in bulk; trial-end date; own-money column in exports | nothing |
| FIN-F21 | P3 | M | Pension carry-forward from the last three years | past pension inputs |
| FIN-F22 | P3 | S | Payslips page says when a month is missing | nothing |
| FIN-F23 | P3 | M | A public demo with an invented profile, with example budgets for a few salaries | an access-rule decision as much as a page |
| FIN-F24 | P2 | M | A catalogue of UK cards and accounts, filled by hand, beside your own: **whether the app can follow it, shown first**, then fee, rewards, what each is best used for, offers and when they end, and one marked as wanted next. Facts side by side, never a recommendation | the FCA line below |
| FIN-F25 | P2 | S | Long-term wealth beside net worth: savings, investments, pension and assets, less loans. Current accounts and cards left out | nothing |
| FIN-F37 | P3 | L | A message when pay lands or a subscription is taken | FIN-F35, and a record of what was sent; see *Knowing sooner* |
| FIN-F38 | P3 | M | An Amazon order file matched to its payments, so each shows what was bought | the file Amazon sends on request; check its columns with a real one |
| FIN-F39 | P3 | S | Needs, wants or savings changed for one payment without moving its category | nothing; the kind is set per category today |
| FIN-F40 | P3 | M | **Life changes in What if**: graduating, a new job, a move or a child, as pay and costs that change from a date | nothing; today it tries one sum in one month |
| FIN-F41 | P3 | M | Other income in the tax calculator: a side job, savings, dividends, rent | that year's allowances |
| FIN-F42 | P3 | S | Payments to a mortgage, car finance or personal loan listed on that debt's card, as the student loan's are | nothing |
| FIN-F43 | P3 | S | Words in a friend's payment reference used to suggest what it paid back | nothing |
| FIN-F44 | P3 | S | A credit checklist ticked by hand: on the electoral roll, how long at the address, mix of credit | nothing |
| FIN-F52 | P1 | L | **Show less at once.** **Today:** what is left and what is due next. The same payments now show in the calendar, Coming up, Paid so far and Biggest purchases; keep one, and open the rest from it. **Accounts:** net worth and accounts, with pensions, memberships and credit as one line each. **Income:** next pay and take-home, with "Your setup" folded once it is filled in. **Cash flow:** in, out and kept, then one breakdown, with the review and "What changed" opening from it. Money owed and late bills are never folded | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| FIN-F53 | P1 | M | **Everything named opens.** Names in rows already open a card; headings, tiles and totals mostly do not. Coming up and Paid so far on Today now open Bills. Still to do, most seen first: a month's total and Biggest purchases (that month's payments); the dial's "Bills until" and "Owed on cards"; the Needs you titles; Spent and the group headings on Spending and Budgets; Bills' four tiles; Cash flow's In, Out, Kept and Own money moved; Income's tiles, where your pay goes and your setup; Cash, Owed and Net cash; the fullest and oldest card; membership names; loan facts; the year's best and dearest month and top shop; shops, transfers and refunds in Review. "In pensions" in the plan settings opens Accounts and should open the pensions | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction); `useThings()` and `pathForTab` exist, `Tile` in `next/ui.tsx` takes no link yet. Leave what has no page as it is |

## Cleanups

| ID | Size | What |
|---|---|---|
| FIN-C1 | S | Delete what nothing uses: `netFlows` in `transfers.ts` (its comment has the sign wrong), `deductionRate` and `effectiveTaxRate` in `payslip.ts`, the `includeHistory` branch in `debt.ts`, the `CARD` import in `Calculator.tsx`. Their tests go too |
| FIN-C2 | S | One copy each of `monthRange` (`activity-model.ts`, `bills-model.ts`), `toPence`, and the "is this a student loan" test (`net-worth-history.ts:95` against `isStudentLoanDebt`) |
| FIN-C3 | S | Stale notes: `localStorage` in `FinanceDataContext.tsx:250,1213`; the `@internal` note above `ukIncomeAtAdjustedNet` |
| FIN-C4 | M | Audit whether Debts' heading repeats its first section. Remove nothing without a home for every figure and action |
| FIN-C6 | L | **Nothing fitted to one person.** What another person could not use as it is: rules for one bank (`cashback.ts`: Santander's nameless credits up to £50, Chase's wording), one key for one Trading 212 account, bureaus tied to one app each (`FinanceDataContext.tsx:290`), about 440 shops and banks named in `merchant-directory.ts` with a second list in `merchant-logo-cache`, colours for five banks (`utils/calculations.ts:144`), payday on the 25th and a pay date of 2026-01-02 (`payday.ts:26,86`, `finance-defaults.ts:43`), logos from this site's About page. Move each to a setting or a row; keep UK rules, and say the app is for the UK |
| FIN-C7 | S | The thresholds that are choices, not law, in one file with a reason each: 30% card use, 10% costly debt, £25 a year worth saying, the credit words. Today in `alerts.ts:199-206` and `credit-health.ts:15-23,99` |
| FIN-C8 | S | Every yearly figure in the year's row. Still written elsewhere: the ISA £20,000 and pension £60,000 allowances (the pension's twice: `net-worth-history.ts:263`, `retirement.ts:129`), and the £100,000 taper and childcare limits and £10,000 enrolment trigger (`uk-tax-core.ts:156-172`) |
| FIN-C5 | – | `useFinanceToolContext.ts` has no caller until the chat box is back. Keep |

## Owner decides

| Question | Why it waits |
|---|---|
| FCA framing | Recommending a product to UK consumers is a regulated activity. Everything built is information only; this matters for FIN-F24 or a public profile |
| Shared default rows for transactions and bank accounts | They refuse to write shared rows. Latent: no profile shows any. Read-only in the UI, or copied per profile as the budget does |
| Tax rates in the database, or in code | Asked for on 2026-12-26, for easier upkeep. A table held them until 2026-12-13 and was dropped: a second copy that nothing read. Suggested: leave them in code. A new year is one row in `uk-tax-years.ts`, tests check the sums, and Today says when a year is missing. A table would need its own edit screen, checks on what is typed and a fallback. Reopen if someone who cannot change code has to update them |
| "View all" on Today | It opens in place. A short preview that links to Activity is a product choice |
| Other people's names stored for splitting costs | Third-party names may never reach a model |

## Blocked on a model key, any provider

The assistant has two wire protocols and a list. `src/lib/finance/llm.ts` translates both; a provider is a
registry row (id, protocol, base URL, model, which secret holds the key), never an edit to that file. The
registry stays server-side: a client names an id, never a URL. The gate is *a* key:
`supabase secrets set <PROVIDER>_API_KEY=...`.

- **7.6 assistant**: tools, executor, context and translation are written. The edge function and a key are missing.
- **7.9 embeddings**: needs an embedding key or a self-hosted model. Embed extracted records only, see 7.F below.
- **7.K tax news**: rates are data and shipped; news is content and needs a source and a model. Never mix it with the ledger.

## Detail behind the bigger items

**Prices.** The owner chose the free mix on 2026-12-26: a broker's own prices where it has an API, Kraken for
crypto, EODHD's free key for funds held elsewhere, and a price typed by hand where none answers (a workplace
pension has no public price). Trading 212 is built and writes the holding's own price. The rest goes behind an
edge function (key server-side, fixed URLs) writing a dated `finance_prices(symbol, date, close, currency, source)`
cache, so a missing price shows as missing. The importer never invents one. Sector allocation needs facts about
each holding that nothing supplies today.

Compared on 2026-12-26 from search results; the vendors' own pages were not reachable, so confirm first:

| Source | Cost | UK funds | How fresh | Catch |
|---|---|---|---|---|
| Kraken's public prices | Free, no key | No, crypto only | When asked | Its terms for the data were not found |
| EODHD | Free: 20 calls a day. $19.99 a month or $199 a year | Yes, by ISIN (`.EUFUND`) | Once a day | Its pages disagree on whether the free plan reaches beyond the US |
| Twelve Data | From about $99 a month for fund prices | Yes | Once a day | Dear |
| Alpha Vantage | Free: 25 calls a day | Not confirmed | Once a day | Covers London shares |
| Yahoo, FT, a fund company's site | Free | Yes | Once a day | No official API; breaks without notice |

**Knowing sooner.** Asked for as webhooks on 2026-12-26. TrueLayer's documents describe a message sent when a
download that was asked for has finished; none was found that says a payment has just arrived. So "real time"
means asking more often, and banks limit how often that happens while the owner is away. Today: 05:00 UTC and
the Sync button. FIN-F35 comes first, then FIN-F37. Confirm both points with TrueLayer before building.

**Next year's rates.** 2027/28 is in and starts by itself on 6 April 2027. Not announced yet: Plan 4's
threshold. Provisional: Scottish bands, Child Benefit, the State Pension. **Check all four in March 2027**
and add one row to `uk-tax-years.ts` after each Budget.

**Student loan.** The 6-month landing lag and the refund's direction (added to the balance) still need the
owner's next SLC adjustment. "Checking SLC's figures" is the tool for it. Whether a pending
top-up should gather interest while it waits is open: leaving it out understates the lifetime figure by about 2 to 3%.
`finance_student_loan_rates.bank_rate_percent` is empty in every seeded row.
`STUDENT_LOAN_DEFAULT_ASSUMPTIONS` in `student-loan-assumptions.ts` holds dated figures used when no rates row exists.

## Decisions that bind

**What a page looks like.** Every list opens through `OpenRow` (*Rows that open* in `DESIGN_SYSTEM.md`).
"It should also look good on other screens not just phone": look at 320, 440, 820, 1280, 1440 and 1920px,
use the width with columns, keep a figure at the right edge of its row. No wasted space, no picture that
needs decoding, no amount broken across lines. Payments, Bills, Cash flow and Income keep their design.

**Pure sums (7.I).** `src/lib/finance/` imports no React, no Supabase, no `import.meta.env` and no browser
API, so the same code runs in the browser today and on a server later. Hosting itself is in
[docs/site/PLAN.md](../site/PLAN.md#hosting-portability-7i).

**Being able to follow an account comes before its rate** (the owner, 2026-12-26). When accounts are compared, one
the app can update by itself is listed ahead of one that pays a little more. Facts only: the FCA line still holds.

**The model boundary (7.P, 7.Q, 7.F).** The rules are in `AGENTS.md`, *How AI is used in this project*; the
reasoning is in [HISTORY.md](HISTORY.md). Three consequences bind new work:

- No feature may depend on a model. With no key, everything works except the chat box.
- A model may choose, phrase and explain; it never computes.
- 7.F embeds extracted records, never document text. If raw text ever needs embedding, self-host the model.

**Open Banking gives a window; the local store is the record (7.M).** Bank rows are upserted and never pruned.

- The deep history fetch happens while the owner is present, at connect and after each re-consent. Several
  banks give a background sync only a short window.
- TrueLayer ids change between pending and settled, so only settled rows are saved.
- True incremental sync means TrueLayer's v3 connected-accounts product: a migration, not a parameter.
- Two logins at one bank cannot both be linked: the newer replaces the older.

**Consumer credit files have no API (7.G).** Experian, Equifax and TransUnion sell no file access to a
person, and Open Banking carries account data, not bureau files. The model, manual capture and PDF record
are built, so an adapter fits behind the same interface if a contract ever exists.

**Not built on purpose**, each with what would reopen it:

- *Per-surface queries (7.E-pre).* Tables load in parallel, one round trip either way. Revisit when a table
  passes about 1,000 rows on load or switching profile is felt.
- *Push or email alerts (7.E-pre000, 7.12).* Alerts are worked out from the present position, so they come
  and go with nothing stored. Sending them needs a record of what was sent. Revisit once the set settles.
- *Four reference tables keep insert-then-delete (7.E-pre2):* `finance_recurring_templates`,
  `finance_credit_bureaus`, `finance_holiday_defaults`, `finance_budget_presets`. They hold seed data the
  code can make again. Two tabs saving at once is the gap left.
- *Amazon order sync:* no API; the hand export is FIN-F38. *A trained model of spending:*
  unauditable on one person's ledger. *Subscription unused for N months:* the rows hold no usage.
- *Splitting old names like "Streaming (Netflix)" into the provider field:* payments match by name.

## Known limits

- Two student loans: the projection takes the other loan to run to its write-off, so clearing it early does
  not speed this one up. A Plan 1 with Plan 2 forecast swings on assumed threshold growth. Saving one loan
  does not refresh the other's stored monthly payment, which only the export shows.
- A company the site does not know shows initials until its logo is added to the logo function and deployed.
- A dated line that repeats has no reminder on the calendar. Money moved between the owner's own accounts is
  not counted as put away.
- Forecast: day-to-day spending is not modelled, overdraft limits are not stored, and it totals all current
  accounts rather than each one.
- A token refresh on a dead link is not limited: supabase-js refreshes before the request, so the 25 s limit
  never starts. Do not time out the refresh itself; it can end the session.
- A save that lands more than 30 seconds after the browser gave up is not waited for. The next load is right.

## Not checked

- **January 2027:** a card that pays its cashback once a year should show it under Cashback by itself, in the month it
  is paid. Look once it has come. A monthly estimate (FIN-F45) was considered on 2026-12-26 and not wanted.
- Anything that saves, signed in on the live site: account AER, the costly-debt alert, the early-payment button.
- By the 2026-12-25 scan: UK, German and Dutch tax thresholds were checked from memory only. Not opened:
  the holiday planner and Leave screens, `student-loan-check.ts`, payslip import and re-scan, Package and
  People sheets, credit report storage, `merchant-logo-cache`, `shared-name.ts`, `transfer-detection.ts`,
  the year review, and the Review, Budgets, Shops, calendar, Transfers and rules screens.

## Where it is going

- **Home:** employers from the CV already supply logos and role dates to Payslips.
- **Inventory and Travel (private):** FIN-F18.
- **Privacy:** never in site-wide semantic search. Any model projection is an allowlist.
- **For taste:** Copilot Money (calm pacing charts), ProjectionLab (what-if wealth), Lunch Money (power-user
  rules), Treasury.sh (quick money questions).

## Where it lives

| Part | Place |
|---|---|
| Pages | `src/features/finance/`: `next/` holds the current pages, `surfaces/` and `components/` the older ones |
| Sums | `src/lib/finance/`, one test file beside each |
| Functions | `supabase/functions/`: `truelayer-sync`, `trading212-sync`, `merchant-logo-cache`, `sync-bank-holidays` |
| Tables | `supabase/schemas/40_finance.sql`; the calendar link's bucket is in `41_finance_calendar_feed.sql` |
