# Finance — a holistic personal finance OS

Status: implementation blueprint, written 9 December 2026.
Planning authority: supporting specification linked from `REHAUL_PLAN.md`; amend both if the direction changes. Every phase obeys `AGENTS.md` (*How AI is used in this project* and *Security rules*) and `REHAUL_PLAN.md` Part 1 (no hard AI dependency, deterministic arithmetic in `src/lib/finance/`, allowlist-only model boundary, hosting portability).

## Product direction

Finance should answer five questions without making you do manual bookkeeping:

1. **Where do I stand right now?** — Live Safe-to-Spend, payday-cycle pacing, and total Net Worth (with or without Student Loan).
2. **Where did my money actually go (2020 → now)?** — Clean transfers, auto-categorised spending, netted refunds/splits, and multi-year Sankey & Merchant Dossiers.
3. **What am I committed to?** — Every active and ended subscription across all accounts since 2020, price creep, and auto-settled bills.
4. **What needs my attention today?** — One calm **Transaction fixes** & **Insights** feed for exceptions only (never rubber-stamping settled bank rows).
5. **Where am I heading?** — 2020–now Net Worth history & attribution, UK tax-wrapper headroom (ISA / Pension), cash-flow calendar, and long-term wealth simulation.

### Design inspirations (distilled to one superpower each)

| Inspiration | What we take | What we leave out |
|---|---|---|
| **Copilot Money** | Calm daily pacing (cumulative spend vs. historical curve), 1-click **Transaction fixes** (`Dismiss` / `Fix all`), 1-click **Budget suggestions** (`Rebalance` + mini trend chart), clean merchant marks | US-only Plaid lock-in, opaque AI arithmetic |
| **Monarch Money** | Holistic backbone: composable Rules engine, multi-year Sankey & Reports, unified Recurring calendar + list, account-linked Goals, serene Net Worth sheet | Paywalled features, cluttered multi-user bloat |
| **Treasury.sh** | Conversational **Ask Your Money** bar + modular home blocks backed by real ledger data | Letting an LLM compute balances or totals |
| **Emma & Snoop** | UK Payday-to-Payday cycles, Safe-to-Spend, Merchant Dossiers, proactive deterministic Insights (price hikes, FX/fee leaks, annual renewals) | Affiliate product pushes |
| **Actual Budget / YNAB** | Composable multi-condition rules (`merchant + amount + account → rename, category, tag, transfer`) and Sinking Funds for lumpy annual costs | Mandatory manual envelope allocation |
| **Kubera / Moneyhub / ProjectionLab** | Clean balance sheet, Net Worth attribution (Saving vs. Market vs. Debt), UK £20k ISA & £60k Pension trackers, life-milestone trajectory | Duplicate manual-only tracking |

## Current baseline & why it feels manual

The codebase already has strong primitives across `supabase/schemas/40_finance.sql` (30+ tables) and `src/lib/finance/` (40+ pure modules): TrueLayer sync, CSV/OFX/QFX statement import, Trading 212 / Kraken broker import, browser-side payslip PDF parsing, `transfer-detection.ts`, `category-rules.ts`, `recurring-detection.ts`, `net-worth.ts`, `history.ts`, `alerts.ts`, `balance-forecast.ts`, `CashFlowSankey.tsx`, `BillsCalendar.tsx`, `tools.ts`, and `llm.ts`.

The friction comes from four structural gaps:

1. **Manual-confirm-by-default philosophy:** `transfer-detection.ts` never auto-links even obvious exact-match internal transfers; `finance_transactions.is_reviewed` treats settled bank/statement rows as needing review; `finance_recurring_bills` still expects manual Paid ticks even when `Seen in bank` already matched the payment.
2. **Per-account, flat recurring detection:** `recurring-detection.ts` groups by `(normalized_name, account_id)` and only flags `stale`. Switching Netflix from HSBC to Amex breaks the history, and there is no subscription lifecycle (start date, end date, total lifetime spend, price changes).
3. **Rule-only categorisation:** `category-rules.ts` requires hand-written substring rules; there is no merchant canonicaliser and no classifier learning from 6 years of already-categorised rows.
4. **Point-in-time Net Worth only:** `calculateNetWorth` computes today's balance sheet, and `finance_net_worth_snapshots` only covers dates after nightly snapshots started — leaving 2020–2025 ungraphed despite having the underlying transaction, payslip, debt, and investment rows.

---

## Architecture: one 4-layer pipeline

Every new capability plugs into one deterministic pipeline so nothing duplicates arithmetic:

1. **Truth layer (Automated, reversible):** Bank/statement settled rows are trusted on ingest → high-confidence transfers & card repayments auto-link → merchant names canonicalise → composable rules + local ML assign categories → refunds & friend splits net out of spending → recurring bills auto-settle from bank hits.
2. **Intelligence layer (Pure TypeScript in `src/lib/finance/`, 0 AI dependency):**
   - `transfer-detection.ts` (tiered confidence + transfer rules + FX tolerance)
   - `tx-classifier.ts` (in-browser evidence learner trained on the profile's labelled ledger: the merchant's own history, or words several merchants agree on)
   - `subscription-lifecycle.ts` (cross-account merchant stitching, start/end/active/cancelled/paused, price-creep, annual burn)
   - `tx-fixes.ts` (unified generator for refund matches, category mismatches, ambiguous transfers, friend splits, recurring price updates)
   - `budget-drift.ts` (3–6 month trend detector generating `Rebalance` proposals)
   - `insights.ts` (Snoop-style deterministic briefing: leaks, FX fees, lazy 0% cash, category spikes, Watchlist streaming ROI, Travel trip totals)
   - `net-worth-history.ts` (back-projected 2020–now monthly/daily cash balances from anchored accounts + investments + debts + attribution)
   - `pacing.ts` (payday-to-payday cycle math, cumulative spend pacing curve, Safe-to-Spend)
3. **Action & Briefing surface (Copilot + Monarch UX):** A calm Finance Home (`Today`) with Safe-to-Spend & Spend Pacing, Net Worth sparkline, Upcoming Recurring, **Transaction fixes** (`Dismiss` / `Fix all`), **Budget suggestions** (`Rebalance`), and **Insights**.
4. **Conversational layer (`treasury.sh` style, optional AI key):** Expand `src/lib/finance/tools.ts` with read-only deterministic query tools (merchant totals, period comparisons, subscription history, net worth range, tax-wrapper headroom) and deploy the thin server-side proxy Edge Function over `llm.ts`.

---

## Phased implementation plan

### Phase 1 — Trust-by-default ledger & transfer lockdown

**Goal:** Eliminate manual confirmation busywork and make 2020–2026 spending/income figures clean everywhere.

- **Tiered transfer auto-linking (`transfer-detection.ts` + `TransferReviewSection.tsx`):**
  - *High confidence (auto-linked, reversible):* Exact opposite amounts within ±3 days across two tracked accounts where either side carries `provider_category = 'transfer'`, a card-repayment pattern (checking → credit card), or an account-name match. Stored in `finance_transfer_links` with `link_source = 'auto'` (vs. `'manual'`), shown in a quiet "Auto-linked transfers" audit drawer with 1-click Undo (which writes to `finance_transfer_dismissals` so it never re-links).
  - *Rule-based one-sided transfers:* Reusable patterns (e.g. `TRADING 212`, `KRAKEN`, `VANGUARD`, `MONEYBOX`) that automatically classify matching single-leg rows as internal transfers/investment contributions across all historical and future rows.
  - *Cross-currency transfer matching:* Match GBP ↔ EUR/USD pairs within ±2 days and ±5% FX tolerance when at least one leg is tagged as a transfer.
  - *Ambiguous pairs only* surface in the **Transaction fixes** queue.
- **Zero-confirm settled transactions:**
  - Bank-synced (`provider_transaction_id IS NOT NULL`) and statement-imported settled rows are trusted by default and do not inflate an "unreviewed" badge.
  - Replace the generic "Needs Review" count with an **Exceptions** filter: uncategorised rows, low-confidence auto-categories, and pending `Transaction fixes`.
- **Auto-settled recurring bills (`bill-schedule.ts` + `RecurringsTab.tsx`):**
  - When a settled bank transaction matches an active bill within its due window, automatically treat the period as **Paid (bank)** — removing the need to manually tick Paid every month. Manual Paid/Unpaid override remains available for cash or unmatched bills.
- **Refund & friend-split netting (`tx-netting.ts`):**
  - Pair a positive spend with a matching-merchant refund (exact or partial, within 60 days) or a user-linked friend reimbursement (e.g. Monzo transfer linked to a restaurant charge) so category spend reflects *net* out-of-pocket cost without mutating raw bank amounts.

**Acceptance:** Zero manual clicks required for clear internal transfers, card repayments, or bank-paid bills; every auto-action is tagged and 1-click reversible; all existing transfer/bill/cash-flow tests stay green plus new unit tests for auto-linking and netting.

---

### Phase 2 — Merchant cleaner, composable rules, local ML & Merchant Dossiers

**Goal:** Achieve ~90%+ automatic categorisation across 2020–2026 with zero API cost and full privacy, and surface the Copilot-style **Transaction fixes** card.

- **Merchant canonicaliser (`merchant.ts`):**
  - Strip UK card-statement noise (`AMZN MKTP UK*2X91A` → `Amazon`, `TFL TRAVEL CH` → `TfL`, `SQ *`, `SUMUP *`, `ZETTLE_*`, `PAYPAL *`, trailing card digits/postcodes) before rule matching, ML features, and logo lookup. Preserve raw bank text for audit.
- **Composable Rules Engine (`category-rules.ts` + `CategoryRulesDialog.tsx`):**
  - Upgrade rules from single substring match to Monarch/Actual-style conditions: `merchant/name pattern` + optional `account_id`, `min_amount`/`max_amount`, `direction` (`spend` / `income`), and actions: `set_category`, `rename_to`, `add_tags`, `mark_internal_transfer`.
- **In-browser personal ML classifier (`tx-classifier.ts`):**
  - Pure TypeScript in `src/lib/finance/` (zero external deps; trains on ~14k rows in about 12 ms in the browser).
  - Trains locally on the profile's rows that carry a real category, after rules and the brand list have run.
  - Two kinds of evidence, each kept apart by direction (money in vs out): the merchant's own rows (first two words after bank wording and order references), when 80% agree; otherwise words that mean one category across several merchants, counted once per merchant. Towns (a word ending the text of merchants filed two or more ways), country codes, payment wrappers and filler are never evidence; a brand's bank, betting arm or cash machine is never guessed. No evidence, or evidence pointing two ways, means no guess. Naive Bayes over every word, amount and account type was replaced: on the owner's ledger it was right 18–53% of the time for unseen merchants because town names carried the prediction.
  - Confidence: two of the merchant's own agreeing rows, or a word four merchants agree on, reach the 0.85 auto-fill bar; one row, or two or three merchants, only suggest.
  - Precedence: `manual edit` > `explicit rule` > `high-confidence ML (≥ 0.85)` > `bank provider_category` > `Uncategorised`.
  - Medium-confidence predictions (`0.55–0.84`) and bank-vs-history disagreements (`Uber Eats: Transport → Restaurants`) feed directly into the **Transaction fixes** card (`Dismiss` | `Fix all`, with optional "Always apply as rule").
- **Merchant Dossier (`MerchantInspector.tsx`):**
  - Clicking any merchant anywhere in Finance opens its lifetime profile (2020 → now): logo, total spend, visit count, average basket, monthly sparkline, account breakdown, and full filtered transaction list.

**Acceptance:** Classifier evaluated via a deterministic k-fold Vitest harness on synthetic UK ledger fixtures; never overrides `user_modified` rows; zero raw data leaves the browser.

---

### Phase 3 — Subscription Lifecycle Radar, Budget Rebalancing & Proactive Insights

**Goal:** Turn 6 years of clean rows into active, Copilot/Snoop-grade intelligence.

- **Subscription Lifecycle Engine (`subscription-lifecycle.ts` + `RecurringsTab.tsx`):**
  - Stitch recurring payments by **canonical merchant across all accounts** (so switching HSBC → Amex preserves one continuous subscription).
  - Derive for each subscription: `status` (`active`, `cancelled`, `paused_restarted`, `annual_upcoming`), `firstPaidDate`, `lastPaidDate`, `tenureMonths`, `lifetimeSpend`, `currentAmount`, `annualisedCost`, and `priceHistory` (every detected tier/price jump with date and delta).
  - UI: Active subscription count & monthly/annual burn headline, a **2020–Now Gantt timeline** of active & past subscriptions, price-creep badges (*"£9.99 → £11.99 (+20%)"*), and 14-day annual renewal warnings.
- **Budget Drift & Rebalance card (`budget-drift.ts`):**
  - Compare each category's rolling 3–6 month actual spend against its budget target.
  - When a category shifts consistently (e.g., ≥ 20% over/under for 3 consecutive months), surface a Copilot-style **Budget suggestions** card with a mini 6-month comparison bar chart, proposed `old → new` targets, net monthly delta, and a 1-click **`Rebalance`** action.
- **Snoop-style Proactive Insights Feed (`insights.ts`, extending `alerts.ts`):**
  - Pure-function insight generators returning typed codes + evidence payloads:
    - *Fee & FX leak detector:* non-sterling fees, card interest, overdraft fees, annual card fees vs. card spend.
    - *Duplicate & price-hike radar:* same-day identical charges; recurring bill jumps > 5%.
    - *Lazy cash radar:* excess checking balance above emergency/buffer sitting at 0% (once optional account AER is stored).
    - *Cross-app insights (read-only joins from existing local contexts):*
      - **Finance × Watchlist:** Cost per title watched for active streaming subscriptions (Netflix, Disney+, Prime, Apple TV+, Crunchyroll).
      - **Finance × Travel:** Estimated trip spend from transactions falling within recorded trip dates + travel merchants.

**Acceptance:** All lifecycle, drift, and insight derivations are pure, deterministic functions with unit tests; dismissed insights stay quiet until underlying data materially changes.

---

### Phase 4 — Historical Net Worth (2020–Now), Copilot Pacing & Treasury Assistant

**Goal:** Deliver the complete Monarch + Copilot + Treasury.sh experience.

- **Historical Net Worth Engine (`net-worth-history.ts` + `NetWorthTrend.tsx`):**
  - Reconstruct monthly/daily historical cash & card balances back to 2020 by walking backwards from each account's latest verified balance (`finance_bank_accounts.balance` / `finance_account_balance_snapshots`) using settled transactions. Clearly label reconstructed points vs. verified snapshots and never invent balances for accounts with missing history gaps.
  - Layer investment activity/valuations (`finance_investment_activities` + `finance_investment_holdings`), debt balance anchors (`finance_debt_observations`), and a first-class **Include / Exclude Student Loan** toggle.
  - **Net Worth Attribution:** Split any period's net worth change into `Net Savings (income − spend)`, `Investment / Valuation Change`, and `Debt Paydown`.
  - **UK Tax-Wrapper Tracker (6 Apr – 5 Apr):** Derive live £20,000 ISA allowance used (from tagged ISA accounts/transfers) and £60,000 Pension allowance used (EE + ER from `finance_payslips`).
- **Payday-to-Payday Pacing & Safe-to-Spend (`pacing.ts`):**
  - Cycle switcher across **Payday Cycle** (anchored to `payday.ts` / latest salary deposit), **Calendar Month**, and **UK Tax Year**.
  - **Safe-to-Spend** = `Liquid Checking − Unpaid Active Bills Before Next Payday − Live Credit Card Balances − Sinking Fund Reserves`.
  - **Copilot Spend Pacing Chart:** Cumulative spend line for the current cycle overlaid against the budget target line and your 2020–now historical average pace curve.
- **Calm Finance Home ("Today") & Reports:**
  - Consolidate `DashboardSurface.tsx` into modular, glanceable cards: Safe-to-Spend & Spend Pacing, Net Worth (2020–now sparkline + delta), Upcoming Recurring (14 days), **Transaction fixes** & **Budget suggestions**, and **Insights** — without removing deep-dive surfaces.
  - Extend `CashFlowSurface.tsx` with multi-year Income vs. Lifestyle Creep and filterable Reports (date range, account, category, merchant, tag).
- **Treasury.sh-style `Ask Your Money` (`tools.ts` + `llm.ts` + Edge Function proxy):**
  - Expand `TOOL_SCHEMAS` with read-only deterministic query tools: `query_spending` (by merchant/category/tag/date range), `compare_periods`, `get_subscriptions`, `get_net_worth_history`, `get_tax_wrappers`.
  - Deploy the provider-agnostic proxy Edge Function (allowlisted provider registry, strict PII allowlist — never sending account/sort/card numbers, NI numbers, addresses, or third-party names). When no API key is configured, the bar still answers structured deterministic lookups (merchant lookup, period total, subscription count) locally.

---

## Minimal schema impact

Prefer additive columns on existing tables over creating parallel tables. Every new table carries `profile_id` and RLS using `(SELECT public.is_admin())`.

| Change | Table | Phase | Purpose |
|---|---|---|---|
| Add column `link_source text NOT NULL DEFAULT 'manual'` (`'auto' \| 'manual'`) | `finance_transfer_links` | 1 | Distinguish reversible auto-links from manual confirmations |
| Add column `aer_percent numeric` | `finance_bank_accounts` | 3 | Enable exact lazy-cash & costly-debt comparisons (closes `REHAUL_PLAN.md` Part 2 open item) |
| Add column `tax_wrapper text` (`'isa' \| 'pension' \| 'gia' \| 'cash' \| null`) | `finance_bank_accounts` | 4 | Drive UK £20k ISA / £60k Pension allowance tracking |
| Extend condition/action columns (`account_id`, `min_amount`, `max_amount`, `direction`, `tags`, `mark_transfer`) | `finance_category_rules` | 2 | Support Monarch/Actual-style composable rules |
| New table `finance_transaction_netting` | new | 1 | Link a refund or friend-reimbursement inflow to its parent spend transaction (`kind: 'refund' \| 'reimbursement'`) |
| New table `finance_dismissed_suggestions` | new | 2 | Persist dismissed `Transaction fixes`, `Budget suggestions`, and `Insights` by deterministic fingerprint |

*Note:* The local ML classifier (`tx-classifier.ts`) requires **no database table** — it trains in memory from the loaded ledger in <20 ms.

---

## Invariants & guardrails

1. **Every auto-action is reversible and visible.** Auto-linked transfers, ML categories, and bank-settled bills carry a subtle provenance badge (`Auto`, `Bank`, `Rule`) and a 1-click Undo that records a dismissal so the engine never fights the owner.
2. **Raw bank rows stay intact.** Netting refunds/splits and canonicalising merchant names never overwrite the bank's original `amount`, `date`, or `merchant` columns.
3. **Never fabricate missing history.** Historical Net Worth explicitly marks reconstructed segments and leaves gaps honest when an account has no anchor or pre-import history.
4. **Zero-AI guarantee.** Every number, fix card, rebalance proposal, subscription timeline, and insight runs deterministically in `src/lib/finance/` with no API key required.
5. **Strict privacy boundary.** When `Ask Your Money` is enabled with a provider key, only allowlisted tool schemas and aggregated/anonymised query results cross the network — never raw statements, account numbers, or third-party names.
