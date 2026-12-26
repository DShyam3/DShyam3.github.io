# Finance state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Nothing is half done. Finance's documents are together in this folder. `PLAN.md` lists 23 bugs found by reading the code on 2026-12-25; **none is fixed**.
- Next: FIN-B1 to FIN-B6.

## Waiting on hosted
- `20261225120000` drops `finance_settings.tax_year` and `active_savings_types`. **Not on hosted**: the new build has to be live first, and a tab still on the old build cannot save settings until it reloads. Every other migration is on hosted (listed 2026-12-25).
- The import guards of `20261221205705` were not tried there.

## Owner to do
- Type in the limits of three cards.
- Check the Boosted Savings balance, the sort code and last 4 on manual accounts that share a name, and the top shops on Shops.
- "Use the PDF's values" on Income: decide.
- The questions in `PLAN.md`, *Owner decides*.

## Not checked
- With the owner's own rows: the December rounds (tax history, calendar, credit, subscriptions, small fixes), the cards on real accounts, a bank-linked account's card, and three older bug fixes. Seen in Chromium at 320 to 1366px on invented rows.
- A real iPhone or iPad, Safari, a screen reader.
- Tests only, never pressed live: "Payment added" after an import; the "Pays off a card" dialog; Unhide and restoring a dismissed refund; a category set during a real bank sync; Sync after a profile switch; saving a change date; confirming a transfer. Cash flow's year review failed once.
- Not tried: real payslip and broker files through Add; a half or sick day from the new calendar; a statement import; a transfer on Between profiles; Re-read PDFs; saving a real rate; a logo upload to hosted, and a HEIC one.
- No published rule was found for two student loans on one plan, so sharing payments by balance is an assumption.

## Known
- At a shop that shares one name: a newer subscription shows only after three payments at its price, two at one price are not found, and something bought once at a bill's price counts as its payment. Two services of one brand still join when the second starts soon after the first, or at a price within twice the first's; the ticks undo it.
- Saving faster than a load finishes keeps it loading until a pause; the rows on screen stay right.
- `FinanceDataContext.tsx` (about 2,740 lines) keeps its load and save core whole on purpose.

## Checks
See [docs/site/STATE.md](../site/STATE.md): one set for the whole move.
