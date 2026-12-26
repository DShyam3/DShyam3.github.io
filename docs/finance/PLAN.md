# Finance plan

Blueprints: [FINANCE_BLUEPRINT.md](../../FINANCE_BLUEPRINT.md), [MONEY_HUB_BLUEPRINT.md](../../MONEY_HUB_BLUEPRINT.md). Decisions that bind: [REHAUL_PLAN.md](../../REHAUL_PLAN.md) Part 1.

## Part 2 — What is left

### Layout containment — what is left

| Item | Why it is open |
|---|---|
| Signed-in pass over Finance | Income overview, compensation header, Activity panes and released caps are covered by typecheck and tests only. Bills calendar, Forecast, recurring Paid and the Student Loan "You borrowed" figure were checked on the local stack on 2026-10-24, with test rows deleted after: tick, untick, due-day edit, Forecast at 375px, and an empty-date draw left out. Not checked: the early-payment button (its 7-day window cannot open for a monthly bill on 24 October; unit-tested only), and the wider live signed-in flows. Live Tax & Income and a synthetic calculator scenario with negative benefits cash impact render correctly; a 375px viewport has no document overflow. The category-rules loading error is cleared after migration and loader deployment, verified in a fresh signed-in tab on 2026-10-30. The full pass ran live on 2026-12-18: all 22 pages at 1280 and 375px in light and dark, plus the payslip, merchant, leave preferences and setup panels, opened and closed only. Still open: anything that saves, account AER and the costly-debt alert wording (no account has a rate saved), and the early-payment button |
| Further consolidation | Debts and Student loan each lead with a `SurfaceHero`. Where its figure repeats the first section's, keep one. The Today page no longer has a hero (Finance redesign, step 1). Audit each pair; remove nothing without a home for every figure and action |
| Home View All | Expands inline. A capped preview linking to Activity is a product decision, not containment work |

### Finance redesign — what is left

The six pages (Budgets, Plan, Accounts, Credit reports, Memberships, Student loan) are built; see `REHAUL_HISTORY.md`, *Six Finance pages, one app*. Payments, Bills, Cash flow and Income are "nice" to the owner and keep their design.

**Rules that stay for any Finance page.** Every list opens through `OpenRow` (*Rows that open* in `DESIGN_SYSTEM.md`). "It should also look good on other screens not just phone": look at 320, 440, 820, 1280, 1440 and 1920px, use the width with columns, and keep a figure at the right edge of its row. No wasted space, no picture that needs decoding, no amount broken across lines.

**Next, in order.**
a. **Investment prices** (8.H). The owner chose the free mix on 2026-12-26. Trading 212 is built. Next Kraken, then EODHD's free key for funds held elsewhere once it is known to cover UK funds.

**Known limits.** With two student loans, the projection takes the other loan to run to its write-off, so clearing it early does not speed this one up; a Plan 1 with Plan 2 forecast swings on the assumed threshold growth, because the plan whose threshold ends up higher takes most of the money; and saving one loan does not refresh the other's stored monthly payment, which only the export shows. A logo for a company the site does not know yet needs a line in the logo function and a deploy, which needs the owner's yes; until then it shows initials. `useFinanceToolContext.ts` has no caller until the chat box is back. A line that comes round has no reminder on the calendar; its next payment is filed under it only if the owner makes a shop rule or files it. Money moved between the owner's own accounts is still not counted as put away.

### Unblocked, and the only implementation items outstanding

A **product catalogue is a different feature** and there is no free source for
UK card terms — the comparison sites are affiliate networks under commercial
agreement, the issuers publish marketing pages. Structure it as 7.G structures
bureau data: a `finance_card_products` table seeded by hand today, fed by a
provider later, with the recommendation logic written against the table rather
than against whatever fills it.

**Open:** `finance_student_loan_rates.bank_rate_percent` is NULL in every seeded row.

### Student loan — pending top-up and refund direction

**Still unverified:** the 6-month landing lag and refund direction (added to
balance, not deducted). Needs confirmation against owner's SLC 2026-27 adjustment
when it lands. Consider whether the pending top-up should compound interest while
awaiting landing (~2–3% lifetime understatement versus full-rate accrual, currently
documented approximation).

The "Checking SLC's figures" rate check on the Student Loan tab is the tool for verifying this: once the owner records SLC's next balance, it shows the rate SLC charged against the model's, and whether pending income-linked interest explains a gap.

### Blocked on a model key — any provider

The assistant is provider-agnostic by construction. There are not N vendor
integrations to write; there are two wire protocols and a list. Almost every
vendor speaks OpenAI's `/chat/completions` shape (Moonshot/Kimi, DeepSeek,
Mistral, Groq, xAI, Together, OpenRouter, anything local behind Ollama or
vLLM), and Anthropic speaks its own. `lib/finance/llm.ts` translates both;
adding a provider is a registry row — id, protocol, base URL, model, which
secret holds the key — and never an edit to that file.

The registry stays server-side. A client that could name a URL rather than an
id would be an SSRF hole with a friendly name; it names an id, and the Edge
Function resolves it.

So the gate is *a* key, not a particular vendor's:
`supabase secrets set <PROVIDER>_API_KEY=...`.

- **7.6 assistant** — schemas, executor, context and protocol translation are
  all written. What is missing is the Edge Function and a key.
- **7.9 embeddings** — a third-party call, so hybrid retrieval needs an
  embedding key or a self-hosted model. Embed extracted records, per Part 1.
- **7.K tax news** — tax *rates* are data and shipped; tax *news* is content,
  needs a source and a model, and must not be conflated with the ledger.

Automated document extraction is the one capability that genuinely differs
between vendors, so it wants checking against whichever model is chosen rather
than assumed to port. Nothing else waits on this: payslips and credit reports
extract in the browser.

### Needs a decision, not a keyboard

| Question | Why it is stuck |
|---|---|
| FCA framing | Recommending specific financial products to UK consumers is a regulated activity. Guidance built so far is phrased as information only (names debt rates, spare cash and utilisation, never steers); this row now matters only for a product catalogue or public profile feature |

### Left-over from provider and save-safety work (2026-09-27)

- **Shared default rows — transactions and bank accounts only** — Transactions and bank accounts refuse to write shared rows. Latent: no profile shows shared rows in these tables today. Decide: treat shared rows as read-only in the UI, or materialise them per profile as the budget does.
- **Preset provider names** — existing items like "Streaming (Netflix)" fold provider into the name (transactions match by name); the `provider` column is separate. Owner decided not to split existing names into the provider field. Existing and new items can diverge on this point.

### Row-level save follow-ups (what is left)

- **A token refresh on a dead link is not limited.** supabase-js refreshes through `/auth/v1/` before the request is made, so the 25 s limit never starts; a save key timed out meanwhile stays held until the refresh settles or the page reloads. Do not time out the refresh itself: aborting one the server already rotated can end the session.
- **A save or delete that lands more than 30 seconds after the browser gave up is not waited for.** The server's own limits make that unlikely; the next load shows the true rows.

### Public version (UK-only) — what is left

- Investment import reads only Trading 212 and Kraken CSVs; a column-mapped
  importer would be a feature, not a fix.
- `STUDENT_LOAN_DEFAULT_ASSUMPTIONS` in `student-loan.ts` holds dated figures
  (RPI 4.1, base rate 3.75, threshold 52,885) used when no rates row exists.

### Money hub — remaining scope

[MONEY_HUB_BLUEPRINT.md](../../MONEY_HUB_BLUEPRINT.md) holds the supporting
specification. What is left:

- Optional scenario persistence (waiting on a schema and privacy decision).
- Calculators for additional tax jurisdictions beyond the UK, Germany and the
  Netherlands, each with official reference cases, plus benefits, services and
  protections for the 25 user-supplied jurisdictions.
- Sourced comparable city budgets, with licensing and maintenance ownership.
- Household and multi-year rules, which need supported rules and reference cases (8.H).

Browser checks not yet run: keyboard, screen reader, dark theme and the live
public page signed out. Existing correctness and verification work retains its
priority.

### Income & tax — what the old page had that the new one lacks

Nothing is left: the old Tax & Pay page is deleted (`REHAUL_HISTORY.md`, 2026-12-12).

### Deferred by choice

7.2e (measured, not worth building), 7.12 delivery, 7.13 contacts and
settlements, 7.14 property, bureau API adapters (7.G — needs a contract, not
code).

### The order

1. **A key**, then 7.6 and 7.9.

The ordering principle: data before features, and anything that silently
produces wrong numbers before anything that produces new ones.

## Part 3 — Phase 8, the collections feature layer

### 8.H Finance — the gaps Phase 7 left

Phase 7 covered the ledger. These are presentation and review, and each is
arithmetic over rows already held.

- **Subscription audit: unused for N months** — needs a usage signal the rows
  do not hold. Price rises and yearly cost are built.

**Gap against Copilot and Treasury.** One more, from comparing the two
products' feature sets. It needs a table and a data source.
- **Investment prices, benchmark and allocation** — holdings carry import cost
  only, and the importer never invents a price; that rule stays. Needs a price
  source behind an Edge Function (key server-side, fixed URLs, never one the
  client names) writing a dated `finance_prices(symbol, date, close, currency,
  source)` cache, so a missing price shows as missing rather than guessed.
  Trading 212 needs none of this: its update writes the holding's own price.
  Performance against a
  benchmark and allocation by account and holding are then arithmetic over
  holdings × prices, converted to GBP. Allocation by asset class or sector
  needs per-holding metadata nothing supplies today

  Sources, compared 2026-12-26 from search results (the vendors' own pages were
  not reachable, so confirm before building):

  | Source | Cost | UK funds | How fresh | Catch |
  |---|---|---|---|---|
  | Kraken's public prices | Free, no key | No, crypto only | When asked | Its terms for the data were not found |
  | EODHD | Free: 20 calls a day. $19.99 a month or $199 a year | Yes, by ISIN (`.EUFUND`) | Once a day | Its pages disagree on whether the free plan reaches beyond the US |
  | Twelve Data | From about $99 a month for fund prices | Yes | Once a day | Dear |
  | Alpha Vantage | Free: 25 calls a day | Not confirmed | Once a day | Covers London shares |
  | Yahoo, FT, a fund company's site | Free | Yes | Once a day | No official API; breaks without notice |

  Chosen: a broker's own prices where it has an API, Kraken for crypto,
  EODHD's free key for funds held elsewhere, and a price typed by hand where
  none answers (a workplace pension has no public price).

Order within these: category rules go with the review queue; splitting
and prices stand alone. Splitting touches the most figures, so it
wants a `reviewer` pass before it lands.

**Forecast follow-ups** — day-to-day spending is not modelled; overdraft limits
are not stored, so "below zero" is the warning; the forecast totals all current
accounts rather than per account.

**Tax engine — what is left.** The Income & tax Calculator and Pay breakdown both run
`src/lib/finance/uk-tax-calculator.ts` (decided in `REHAUL_HISTORY.md`,
2026-10-27). Still open:

- **Next year's rates.** 2027/28 is in and starts by itself on 6 April 2027. Not
  announced yet: Plan 4's threshold. Provisional: Scottish bands (they need a
  vote in Holyrood), Child Benefit and the State Pension. Check all four in
  March 2027, and add one row to `uk-tax-years.ts` after each Budget.
