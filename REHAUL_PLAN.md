# Rehaul Plan

What is left, and the decisions behind it.

Phases 0-6 are done. Phase 7 — the finance rehaul — has largely landed: every
condition in its own definition of done is met, and what remains is listed in
Part 2. Phase 8 — the collections feature layer, covering the five surfaces
Phase 7 did not touch — is opened in Part 3 and has not started.

| Read this | For |
|---|---|
| `STATE.md` | where things stand *right now* — branch, last green checks, the task in hand. Short and volatile; this file wins wherever the two disagree |
| `AGENTS.md` | the rules that bind every change |
| `FEATURES.md` | what the site actually does today |
| `REHAUL_HISTORY.md` | the 2026-09-04 audit, phases 0-6, and every Phase 7 decision that has closed — including the reasoning behind the rules summarised in Part 1 |
| `DESIGN_SYSTEM.md` | how the UI is built |
| `SECURITY.md` | what is set, what cannot be, and why |
| [FINANCE_BLUEPRINT.md](FINANCE_BLUEPRINT.md) | supporting specification for the holistic Finance OS (Monarch/Copilot/Treasury direction): trust-by-default ledger, auto-transfers, local ML, subscription lifecycle, 2020–now net worth and action cards |
| [MONEY_HUB_BLUEPRINT.md](MONEY_HUB_BLUEPRINT.md) | supporting specification for the city-based money hub; remaining scope, data sourcing and rollout beyond the jurisdiction-neutral comparison |
| [TRAVEL_BLUEPRINT.md](TRAVEL_BLUEPRINT.md) | supporting specification for Travel (8.F): counting, privacy, import review and acceptance rules for the city journal |

**Section numbers are stable, the file they live in is not.** Code and
migration comments cite `REHAUL_PLAN.md 7.B`, `7.C`, `7.D`, `7.N`, `7.P` and
Part 0.5. Those sections closed and moved to `REHAUL_HISTORY.md` Part 4 under
the same numbers, so the reference still resolves — look there first if a
number is not below.

Audit date: 2026-09-04. Plan cut back to what is left on 2026-09-12; Phase 8
added the same day.
Supabase project: `yvtiybyuifkiwyrnjebe` (Personal_Website, eu-west-2,
Postgres 17, upgraded in place from 15 on 2026-10-25).

---

## Part 1 — Decisions that still bind

Settled, and still the rule. Each one is stated here in the form that governs
the next change; the argument that produced it is in `REHAUL_HISTORY.md` Part 4
under the same number.

### The test everything is measured against

**Easy to view, easy to find things, lean.** Not "well-architected" in the
abstract — a change earns its place only if it makes the project smaller or
makes something easier to locate. Judged by findability rather than line count:
that is why the `features/` reorg was reinstated after being dropped for
relocating files without reducing them.

### The model boundary (7.P, 7.Q, 7.F)

Stated as rules in `AGENTS.md` → *How AI is used in this project*, which is the
copy to read before writing code. The reasoning is in history. Three
consequences bind future work rather than describing past work:

- **No feature may hard-depend on a model.** With no key set, everything works
  except the chat box. Any new figure is computed here, from rows, and tested.
- **A model may choose, phrase and explain; it may never compute.** Anything
  reproducible — a balance, a projection, the standing summary — is rules over
  rows. Extending `deriveAlerts` is how "everything in one place" gets built.
- **7.F embeds extracted records, never document text.** `entity_type =
  'document_chunk'` would ship raw payslip text to a third party through a
  different door than the one 7.P closed. If raw text ever genuinely needs
  embedding, that is a reason to self-host the embedding model, not to relax
  the rule.

### Open Banking gives a window; the local store is the record (7.M)

Consent lapses and provider depth varies, so bank-sourced rows are **upserted
and never pruned**. Two facts that shape any future work on the integration:

- The deep history fetch has to happen while the customer is present — at
  connect, and again after each re-consent. Several providers return a short
  window to background polling and their full retained history to an attended
  session. A nightly cron gets the short window by design.
- TrueLayer transaction ids are not stable across the pending-to-settled
  transition, so ingest settled rows only. Deduping on a pending id
  double-counts.

True cursor pagination would mean moving to the Data API v3 connected-accounts
product — client credentials, a different connection lifecycle. That is an
integration migration, not a query-string addition.

### Hosting portability (7.I)

The site is on GitHub Pages and may be self-hosted later. The coupling is
narrow and self-hosting is mostly an *upgrade* — three of the four unmet items
in the vibe-check Security Headers list are unmet only because there is no
server. Keep it that way:

| Thing | Where | On a self-hosted server |
|---|---|---|
| CSP delivered as `<meta>` | `inject-csp-meta` plugin, `vite.config.ts` | becomes a real response header; `frame-ancestors` starts working |
| `frame-guard.ts` standing in for `X-Frame-Options` | `src/main.tsx` | header does the job; keep the guard as defence in depth |
| `X-Content-Type-Options`, `Permissions-Policy` unset | `SECURITY.md` "cannot be set" list | both become settable |
| HSTS inherited from `github.io` | `SECURITY.md` | ours to set, with `includeSubDomains` |
| SPA fallback via `cp dist/index.html dist/404.html` | `postbuild` script | a `try_files` / rewrite rule |
| Chunking tuned for cold CDN round trips | `manualChunks`, `vite.config.ts` | still correct, reasoning just stops being Pages-specific |

Rules that keep the door open:

- `lib/finance/` imports no React, no Supabase, no `import.meta.env` and no DOM
  API. Browser today, server process later, same code.
- Anything model-facing or document-facing is written against a typed HTTP
  boundary, not the Edge Function SDK.
- Storage access goes through one module, not scattered
  `supabase.storage.from(...)` calls.
- **No new `<meta>`-based header workarounds.** They are dead weight on a real
  server and the existing three are enough.

Self-hosting the site does not move Supabase, and self-hosting Supabase does
not require moving the site. Neither is assumed. `SECURITY.md` documents what
is true today; it gets revised at migration, and the table above is the
checklist.

### Consumer credit files have no API (7.G)

Experian, Equifax and TransUnion do not sell consumer credit-file API access to
individuals, the resellers expose no public API, and Open Banking carries
account data rather than bureau files. Automated bureau sync needs a contracted
or licensed entity — a later phase, if ever.

The normalised model, manual capture and PDF evidence are built, so an adapter
drops in behind the same interface when a contract exists. ADR-002 applied as
intended.

### Three deliberate non-builds

Each was measured or reasoned rather than skipped, and each carries the
condition that would reopen it.

- **Per-surface queries (7.E-pre).** Eighteen tables load on mount, in
  parallel, so the mount costs one round trip rather than the sum. Cutting to
  seven would still be one round trip — the saving is in database work, not in
  anything the reader waits for. *Revisit* when a finance table passes ~1,000
  rows, or when switching profiles refetches two full ledgers often enough to
  notice.
- **Alert delivery (7.E-pre000).** Every alert is a pure function of the
  current position and today's date, so it appears and disappears on its own
  with nothing stored and no second source of truth. Push or email needs a
  service worker or a mail provider *plus* a record of what has already been
  sent, and that last part is what makes it a feature rather than a wrapper.
  Not worth building before the alert set settles.
- **Four reference tables keep delete-then-insert (7.E-pre2).**
  `finance_recurring_templates`, `finance_credit_bureaus`,
  `finance_holiday_defaults` and `finance_budget_presets` are saved without an `id`,
  so there is no client-side identity to upsert against. A save inserts the whole
  list, then deletes the list before it. The load reads only the newest list
  (`latestSavedList`), so a failed delete leaves no duplicate on screen.
  Closing it means natural unique keys (`(preset_type, name)`, `month_index`,
  `key`) and a migration. Left undone because the blast radius is seed data
  the code can regenerate (`ALL_PRESETS_FALLBACK`, `DEFAULT_RECURRING_TEMPLATES`,
  `DEFAULT_CATEGORY_TEMPLATES`), not money. Two tabs saving at the same time
  is the remaining gap. *Revisit* if these stop being regenerable from code.

---

## Part 2 — What is left

### Layout containment — what is left

The middle card landed: one framed scroller per route, toolbars that pin only
where they fit, Travel's workspace mode, the income overview, and the nested
caps released (`FEATURES.md`, `DESIGN_SYSTEM.md` responsive contract; the
decisions are in `REHAUL_HISTORY.md`). Public routes were checked in the
browser. Signed-in Finance verification now covers Tax & Income and a synthetic
calculator scenario; the wider pass below remains open.

| Item | Why it is open |
|---|---|
| Signed-in pass over Finance | Income overview, compensation header, Activity panes and released caps are covered by typecheck and tests only. Bills calendar, Forecast, recurring Paid and the Student Loan "You borrowed" figure were checked on the local stack on 2026-10-24, with test rows deleted after: tick, untick, due-day edit, Forecast at 375px, and an empty-date draw left out. Not checked: the early-payment button (its 7-day window cannot open for a monthly bill on 24 October; unit-tested only), and the wider live signed-in flows. Live Tax & Income and a synthetic calculator scenario with negative benefits cash impact render correctly; a 375px viewport has no document overflow. The category-rules loading error is cleared after migration and loader deployment, verified in a fresh signed-in tab on 2026-10-30. The full pass ran live on 2026-12-18: all 22 pages at 1280 and 375px in light and dark, plus the payslip, merchant, leave preferences and setup panels, opened and closed only. Still open: anything that saves, account AER and the costly-debt alert wording (no account has a rate saved), and the early-payment button |
| Real devices | iPhone Safari toolbar and keyboard, iPad split view, Larger mode, 200% zoom. The pin rule re-measures on resize through `ResizeObserver`, which a hidden preview pane pauses, so only the on-load measurement is verified |
| Further consolidation | Debts and Student loan each lead with a `SurfaceHero`. Where its figure repeats the first section's, keep one. The Today page no longer has a hero (Finance redesign, step 1). Audit each pair; remove nothing without a home for every figure and action |
| Home View All | Expands inline. A capped preview linking to Activity is a product decision, not containment work |
| Extreme-height fallback | A document-flow shell for very short windows or high zoom is not built. Build it only if a measured failure needs it |

### Finance redesign — what is left

The owner's verdict on 2026-12-23: Payments, Bills, Cash flow, Income and Accounts are "nice", so they keep their design. "Income as one page" is dropped on that reading. Today, Investments and Debts were not mentioned and are left alone. Six goals are left, in the owner's words where quoted, and one session can take each by its number.

Every goal has two stages. **Mock-up:** two options on one private artifact page, at 440px and 1280px, made-up data, nothing changed in the repo; the owner picks. **Build:** only after the pick.

| Goal | Wrong today | What good looks like | Must keep |
|---|---|---|---|
| **1. Budgets**, picked 2026-12-23: option A, open a row ([mock-up](https://claude.ai/artifact/7Q5Vp9d7Gv3dSLLXH3NmdM)) "needs a better ux and ui" | The page lists amounts and never says what is spent or left. Lines are pills that look like buttons | Each category shows what is left, with a bar, and what came over from last month. Changing an amount happens in place, with what it does to the month beside it | Needs, Wants and Put away; lines with their usual cost; presets; the note on which payments a rename moves; "Forget earlier months"; Rebalance |
| **2. Plan**, picked 2026-12-23: option A, dates ([mock-up](https://claude.ai/artifact/GiHGfzaex5ziYrbGkB1J8d)) "needs an entire redesign" | Goals, Forecast, What if and Retirement are four tabs that do not know about each other. What if opens as an empty page | One page and one timeline, from the next 60 days through each goal to retirement, with a "put away each month" slider that moves all of it | Goal states, dates and linked accounts; the 60-day list of pay and bills; every retirement and forecast setting, State Pension and allowances included; old addresses still open |
| **3. Accounts by bank**, picked 2026-12-23: option A, one list ([mock-up](https://claude.ai/artifact/8ZukZMLhPuVodJVWdPRzzf)) "group multiple accounts within the same bank into one and then click to expand" | A card for every account, so a bank with five accounts fills the screen | One row a bank: logo, name, what is in it, what is owed, how many. Pressing it opens its accounts. What is owed is never netted off what is in | The inspector and its history, sort code and last four, closed accounts, connect and sync state, consent running out, add and edit |
| **4. Credit reports**, picked 2026-12-23: option A, a card on Accounts ([mock-up](https://claude.ai/artifact/7bWWBrnUKxPNMacez2vR7Q)) "needs an entire redesign" | Three tall gauges on three different scales, each with its own band bar and chart | The three read together at a glance: each against its own maximum, the band in words, the change since last time. Logging a month is one step | Every past score, the archived report files, the monthly reminder's link. Reading a score out of a PDF does not exist today, only storing the file |
| **5. Memberships**, picked 2026-12-23: option A, the list ([mock-up](https://claude.ai/artifact/SCBTMvE9QzasjFYxW7S6kX)) "same ... and potential logos" | A six-column table that scrolls sideways on a phone, with no logos | A row each with a logo, tier or points, and what it costs a year, opening one card | Points, cashback, miles and perks; fee; use; add, edit and delete. New, with the owner's yes: a renewal date, one nullable column on `finance_memberships` |
| **6. Student loan**, picked 2026-12-23: option A, what you owe by year ([mock-up](https://claude.ai/artifact/Ds6WVpAcrC9en2MLj5kEqU)) "too much text and can also do with a redesign" | Seven sections, the balance shown twice at the top, about 400 words with almost no data in it | One question answered first: is it cleared or written off, when, and what it costs until then. One picture, three figures, the rest a press away. The simulator apart | The balance build-up, Repaid and interest, recorded balances, refunds and borrowing, "Checking SLC's figures", published rates, income by tax year, assumptions |

**Files each build owns.** No file is in two rows, so builds can run side by side, three at a time at most: they share one computer and one local database. First 1, 3 and 4 with 5; then 2 and 6.

| Goal | Owns | Test server |
|---|---|---|
| 1 | `next/spending/BudgetsPage.tsx`, `components/BudgetRebalanceCard.tsx`, `components/BudgetPresetField.tsx`, `budget-preset-groups.ts` | `dev:test` |
| 2 | `surfaces/{Goals,Forecast,Scenarios,Retirement}Surface.tsx`, `useScenarioState.ts`, a new `next/plan/`, and the wiring: `surfaces.ts`, `FinancePage.tsx`, `finance-lazy-surfaces.ts`, `section-chunks.ts` | `dev:test:8085` |
| 3 | `surfaces/AccountsSurface.tsx`, `components/{BankAccountsSection,AccountInspector,HistoricalNetWorthCard}.tsx`, a new `next/accounts/` | `dev:test:8083` |
| 4 and 5, one session | `components/{CreditReportsSection,MembershipsSection}.tsx`, a new `next/credit/` and `next/memberships/`, both keeping the names `AccountsSurface` imports | `dev:test:8084` |
| 6 | `surfaces/StudentLoanSurface.tsx`, `components/{StudentLoanTimeline,StudentLoanLedger,StudentLoanChecks,LoanMovements,PublishedRates}.tsx`, a new `next/loan/` | `dev:test` |

**Rules for every build.**
- One app, not six pages. The owner, picking Plan: "change some of the other responses I have given on others so everything is cohesive throughout the page", "And the app". Every list opens through `OpenRow` in `next/ui.tsx` (*Rows that open* in `DESIGN_SYSTEM.md`). Where a mock-up differs, the shared row wins: Budgets does not tint the row, Credit reports puts the chevron at the right edge and the detail in the box, and the Student loan rows open in place instead of in a card. The Simulator stays its own page.
- Shared, so read but never edited: `FinanceDataContext.tsx`, `next/ui.tsx`, `next/links/`, `components/{SurfaceHero,BalanceRecords,DebtFormDialog,MerchantAvatar,BankLogo}.tsx`, `src/theme/`, `tailwind.config.ts`, and all documents. A change one of them needs goes in the final report.
- *Card look* and the chart rules in `DESIGN_SYSTEM.md`, and the owner's three corrections of December 2026: no wasted space on a phone, no picture that needs decoding, no amount broken across lines.
- "It should also look good on other screens not just phone" (the owner, 2026-12-23). Look at 320, 440, 820, 1280, 1440 and 1920px. Use the width with columns; keep a figure at the right edge of its row, never floating with a gap beside it.
- Every figure comes from code that already exists or a tested module under `src/lib/finance/`.
- A made-up local profile with its own id, deleted afterwards. Never the owner's figures, never a hosted write.
- Its own worktree and branch, committed there. Not pushed, not merged.

**Joining them.** One session merges the finished branches, makes the shared changes they asked for, rewrites the documents once, runs every check and the `reviewer`, then pushes. The owner said yes on 2026-12-23 to joining, to the renewal date on the live database, and to going live once all six are ready.

**After the six, in order.**
a. **Investment prices** (8.H). The owner picks the price source.
b. **The card look for the rest of the site.** Rounder corners and softer shadows only; the site's colours and fonts stay.
c. **The money calendar in Apple and Google Calendar.** Asked for by the owner for later (2026-12-22). A read-only `.ics` feed from an edge function at a secret, replaceable link, subscribed to once in each app. Every entry needs a fixed id (`bill-<id>-<date>`, `pay-<date>`) so a change moves it rather than doubling it, and links back with `?day=YYYY-MM-DD`, which the calendar already reads. The rules in `money-calendar.ts` are pure, so the function can share them. Owner to decide whether amounts go in or only names, because anyone with the link can read it. Google refreshes a subscribed calendar slowly, up to about a day.

**Known faults to settle on the way.** Goal 2: "Left this month" on What if takes off every bill not ticked by hand, bank payments or not, so it reads lower than Bills; give `useFinanceTotals` the evidence the other pages use. What if and the chat also still total budget lines from their typed "usual cost", where Spending and Today use payments. Goal 5: a logo for a company the site does not know yet needs a line in the logo function and a deploy, which needs the owner's yes; until then it shows initials.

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

### Database follow-ups found in the 2026-10-24 schema repair

All previously missing composite keys (`finance_bank_accounts_id_profile_id_key`, `idx_finance_transactions_profile_id_id`) are now declared in `supabase/schemas/40_finance.sql`. Full empty-DB rebuild against `supabase/schemas/` has not been executed locally yet.

### Security audits, 2026-10-24 and 2026-12-21 — what is left

Both audits (`security/AI-CHECKLIST.md`) found nothing critical or high. The one
MEDIUM left is the first owner item below. The LOWs are the audit's unless marked.
What was checked, and how, is in `SECURITY.md`.

**Owner, outside the code:**

- Enrol the administrator's authenticator on `/auth` (signed in, "Set up two-factor"). Hosted TOTP was already enabled on 2026-10-25; until a verified factor exists the second step does not apply (REHAUL_HISTORY.md, 2026-10-25).
- Apply Supabase's Postgres minor upgrades from the dashboard (Settings, Infrastructure, "Upgrade project") as they appear. No dump and restore is needed; the database is down for a few minutes, so take a copy first. Then link and rebuild the local stack (`supabase/README.md`).
- Delete the `VITE_TMDB_BASE_URL` GitHub Actions secret; no workflow reads it.

**Code:**

- `file-signature.ts` reads 32 bytes. A HEIC with a generic major brand (`mif1`
  or `msf1`) is refused when its HEVC brand is fifth or later in the compatible
  list, or when its `ftyp` box size is 0. It fails safe; widen the read only if a
  real file trips it (`553b08e3`).
- The edge functions load `supabase-js` 2.39.8, whose auth package matches the
  low-severity GHSA-8r88-6cj9-9fh5. No function calls the methods it concerns, so
  raise the version the next time all ten are redeployed.

**Unverified.** Not checked, and not to be read as passed: a real authenticated
run of `truelayer-sync` v48 and `watchlist-cron-sync` v14 (the 2026-10-25 probes
had no admin session); a signed-in upload or
saved link on the live site (checked on the local stack only); a real HEIC file
(the tests use synthetic `ftyp` boxes).

### Public version (UK-only) — what is left

The code no longer names the owner outside `src/config/site.json`
(REHAUL_HISTORY.md, 2026-09-24). Still open:

- Investment import reads only Trading 212 and Kraken CSVs; a column-mapped
  importer would be a feature, not a fix.
- `STUDENT_LOAN_DEFAULT_ASSUMPTIONS` in `student-loan.ts` holds dated figures
  (RPI 4.1, base rate 3.75, threshold 52,885) used when no rates row exists.
- README clone URL and admin email, SECURITY.md project ref. Applied
  migrations `20260904130000` and `20260911090000` carry the owner email; a
  fork needs its own `admin_users` seed step documented instead.

### Money hub — remaining scope

[MONEY_HUB_BLUEPRINT.md](MONEY_HUB_BLUEPRINT.md) holds the supporting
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

### Watchlist News and Library — what is left

Open after the News and Library redesign, 2026-11-17. Its three migrations are applied to hosted; the redesign baseline `63fa21b6` is deployed (see STATE.md for local follow-up changes).

1. **Decide whether favourites become a flag on `movies` and `tv_shows`** instead
   of a separate table of copied titles.
2. **Signed-in admin check in a browser:** Add, Seen it, the rating picker, the
   rating prompts, the favourite toggle, ratings written to and read back from
   `watchlist_ratings`, and "Not interested" synced to
   `watchlist_dismissed_suggestions`. Only signed-out views are verified.
3. **Most watched episodes have no watch date.** On hosted, 2,447 of 2,532 watched
   episodes have no `watched_at`; the earliest dated one is 2026-09-13, and only 57
   dated watches fall before 17 November. A series finished before dating began
   therefore sorts after dated titles under Recently watched. Backfilling is not
   possible from what is stored.

### Watchlist as one place — what is left

Complete as of 2026-12-05 (all five items plus Step 1 review follow-ups landed on `main`).

### Discover as taste data — what is left

The owner's aim, 2026-11-22: Discover's answers become a record of what they
like, what they don't, and what they watched before tracking began, so
suggestions improve and older watches get logged. Step 1 (each answer stores
why and where: `reason`, `source`, `answered_at` on
`watchlist_dismissed_suggestions`, migration `20261122192738` applied to
hosted 2026-11-22) is shipped. So is step 2 (Likely seen from the whole
history, and Not seen in `watchlist_not_seen`, migration `20261122201711`
applied to hosted 2026-11-22). Step 3 (the taste profile, ordering YOU MIGHT
LIKE) is shipped (`fbe288dd`, live via `00527d91`). Answers carrying their
title's genres, so dislikes count, are shipped: migration
`20261123135113_watchlist_dismissal_facts` applied to hosted 2026-11-23, and
the 1,679 existing answers filled from TMDB the same day (SQL written by
`scripts/backfill-dismissal-facts.mjs`, which never writes to a database;
1,666 got genres, 13 only a language or year). The rest is below, in this
order, because each step reads the one before.

Decided, with reasons:
- **Liked / didn't like is the personal rating** (0.5–10, `watchlist_ratings`),
  not a second signal. The library already asks "Watched — rate it?" and seeds
  already read ratings (8 and up lead, under 6 never seed). A thumbs control
  beside it would split one answer into two. On 2026-11-22 there were no
  ratings at all, so the profile in step 3 must work without them.
- **Every score stays rules over rows**, per Part 1: the profile is weights
  computed from stored answers and covered by tests; no model ranks.
- **Not seen is its own table**, `watchlist_not_seen`, not a third reason
  beside Not interested and Skip. Whether you have seen a title and whether
  you want it suggested are independent answers; one row per title would make
  a later answer to one question erase the other. Not seen hides a title only
  from Likely seen.
- **The taste profile is two profiles**, films and series, by genre (series
  genres mapped onto films'), decade and original language. On 2026-11-22
  the owner's series leaned to Drama (283 of about 400) and their films to
  Comedy, Action and Adventure; one blended profile ranked drama films first.
- **Dislikes are a share, not a sum.** Each value's like share less at most
  half its dislike share. Turned-down suggestions are drawn from near the
  owner's taste, so raw sums would mark their favourite genres down most;
  1,679 answers would also outweigh the library. On 2026-11-22 the owner's
  turned down titles were 24% Drama, 17% Comedy, 7% Crime.
- **A few dislikes count for little.** A share of one answer is as large as
  a share of hundreds, so the dislike side is scaled by d / (d + 20): one Not
  interested after a reset would otherwise name its genre as avoided. At the
  owner's hundreds of answers per media it counts almost fully.
- **A title's decade counts against only before this year.** COMING SOON
  shows only the next six months, so turning those down says what was shown,
  not which decades are disliked: 229 of the 1,679 answers were 2026–2027
  titles. Genre and language still count. Each dimension's parts are measured
  against its largest value either way, so a decade barely below zero stays
  barely below zero.
- **The library outranks an answer.** An answer about a title in the library
  or the favourites is left out of the profile: the title's status, rating
  and favourite already say more.
- **Facts describe the title, not the answer.** The table's trigger keeps
  them across later answers, so a writer that lacks them (an old client, a
  franchise entry, which knows only the year) never erases them. New answers
  carry them from the tile; older rows are filled from TMDB by the backfill.
  No genres is null, never an empty list, so the backfill (rows whose facts
  are all null) cannot skip a row a client half-filled.
- **Weights read the library status, not the shelf.** A series between
  seasons or waiting on a return is part-watched, not backlog.
- **History is people, not years.** Likely seen reads the directors and leads
  of the most-watched films (names are all the library stores, so each is
  looked up on TMDB by exact name, at most two calls a person, kept a day in
  the browser; no exact match is no person). An era source
  was dropped: 70% of watched films are from 2005–2019, which the all-time
  most-voted pool already covers.

1. **Browser check, signed in as the owner**, of steps 1 to 3 and dislikes.
   Check that the first For you matches respect dismissals on a second device.
   Verify Not interested and Skip these in Upcoming and For you save their source, a skip
   can be upgraded to Not interested, skipped titles can return to Likely seen
   after 24 hours, and Not seen is written to
   `watchlist_not_seen`. Check the taste line from the owner's whole library
   (hidden titles included), Seen it's rating offer on a Discover tile, and the
   Rate what you’ve watched queue (its count per tab, order, number keys, S, 0 as 10,
   skips kept and ordered last on reopen).
### Watchlist Diary, Franchises, import and public ratings — what is left

Merged to main, deployed, and migration `20261118190243_watchlist_tracking` applied to hosted. Decisions are in `REHAUL_HISTORY.md` under 2026-11-18.

1. **Browser verification of every new screen.** None has been run: Diary (both
   tabs), Franchises, the import review, the Paused label, the Mark as watched
   date menu, the IMDb / RT / Metacritic scores, and the public rating read, plus the signed-in admin
   checks.
2. **Trakt export format**: check the importer's parsing against a real Trakt
   export. It was written against the documented shape.
3. **Trakt watched-movies date.** `last_watched_at` is the latest play, not the
   first. Confirm the importer uses it that way before trusting dates on films
   watched more than once.
4. **Favourites as a flag** and the other open items under "Watchlist News and
   Library" above still stand.
5. **Cron sync, what is still open.** The episode upsert and season-delete fixes
    (`261065c4`, `f99bbc8a`) and the watched-or-rated guard on every season and
    episode delete (`837670f8`) are live in `watchlist-cron-sync` v28 (2026-11-22,
    deployed from this branch; on main after the push). The owner approved the
    guard and its trade-off (a kept episode still counts in progress totals; a
    watched duplicate Season 0 stays). Not yet seen run by a scheduled sync. The
    deploy workflow's new `npm run test:functions` step has not yet been seen to
    run in CI. Open: (b) The season delete is not
    atomic: an episode watched or rated in the round trip between the read and the
    delete can still cascade away, and so can a rating added between
    `ratedEpisodes` and an episode delete. Closing it needs a SQL function, so a
    migration (`migration` agent); optional. (c) Only the helpers in
    `supabase/functions/_shared/owner-data.ts` are unit-tested
    (`owner-data.test.ts`, run by `npm run test:functions`); the function is not.

### Deferred by choice

7.2e (measured, not worth building), 7.12 delivery, 7.13 contacts and
settlements, 7.14 property, bureau API adapters (7.G — needs a contract, not
code).

### The order

1. **A key**, then 7.6 and 7.9.

The ordering principle: data before features, and anything that silently
produces wrong numbers before anything that produces new ones.

---

## Part 3 — Phase 8, the collections feature layer

Phase 7 made the finance section deep. Phase 8 makes the other five surfaces
useful rather than merely present. **The number is claimed here.**
`REHAUL_HISTORY.md` predates this section and uses "Phase 8, if ever" to mean
*some later phase*; read those as unscheduled, not as this. The audit that produced it was a survey of
what the comparable products do — Sequel and Trakt for the watchlist, Are.na
and Raindrop for collections, Polarsteps and Flighty for travel, Kit.co and
LighterPack for inventory — and the finding was not a feature list. It was
that **almost every headline feature in those products is a network effect**:
friend activity, public lists, leaderboards, social feeds. None of that
survives the translation to a single-user site, and none of it is below.

What does survive is the half those products build on top of data the user
already gave them. This site holds six such datasets and is the only thing that
holds all six.

### 8.0 Derive before fetch

The rule this phase adds, and the reason it is a rule rather than a preference.

TMDB exposes `next_episode_to_air`. It was nearly added to the
`append_to_response` in `useTMDB.ts` before anyone checked what
`tv_show_episodes` already stores — which is `release_date`, `watched`,
`runtime` and `title`, per episode. The TMDB field answers "what airs next for
this show"; the rows answer "what should *I* watch next", which is the actual
question and cannot be fetched from anywhere. Deriving was both cheaper and
more correct.

Generalised: **before adding a field to an API call, establish that the answer
is not already in the tree.** The same check killed the snapshot table that was
going to power the announcements feed — a `created_at` default on the season
rows carries the same information, because the sync inserts the row at the
moment TMDB gains the season.

This is the 7.P boundary pointed at a different problem. There, a model may
choose but not compute. Here, a vendor may supply what only it holds, but not
what the rows already answer. Both exist because the imported answer is
impossible to audit once it is rendered.


### 8.B Two columns, and what must not be backfilled

Neither column needs a TMDB call. Both change what is derivable.

**`tv_show_episodes.watched_at timestamptz`** — the `watched` boolean records
that an episode was seen and destroys when. Without a timestamp there is no
stalled-show detection, no watch history, and no year in review. It is the
cheapest column in this phase and it gates four features.

**It must be left null for existing rows.** Backfilling to `now()` would state
that every episode ever watched was watched on the migration date, and a
fabricated timestamp reads exactly like a real one — the same failure 7.P
exists to prevent, in a column rather than a sentence. Every consumer treats
null as *watched, date unknown* and excludes it from anything time-bucketed.

**`created_at timestamptz not null default now()`** on `tv_show_seasons` and
`tv_show_episodes` — the announcements feed is `where created_at > now() -
interval '7 days'`, because the sync inserts a season row exactly when TMDB
gains the season.

The trap is the same one inverted: backfilled rows all take the migration
timestamp, so on day one the feed claims the entire library was announced at
once. Three ways out were considered — seed the backfill to the show's own
`release_date`, stamp it and gate every consumer on a fixed floor of the
migration's timestamp, or leave pre-existing rows null.

**Null won, and this paragraph originally chose the floor.** Both leave the
feed empty for a week, so they differ only in what happens afterwards. The
floor is correct exactly as long as every future consumer remembers a magic
constant that nothing enforces; null is correct by construction, because
`created_at > <cutoff>` is UNKNOWN for a null row and it drops out of a rolling
window on its own. It also makes the column agree with `watched_at` directly
above it rather than arguing against it.

One Postgres detail makes or breaks this: `ADD COLUMN ... DEFAULT now()`
backfills every existing row **even when the column is nullable**. The column
has to be added bare and given its default in a second statement, or the
fabrication arrives anyway.



### 8.D Three primitives, still to build

The watchlist's own countdown card was removed when News moved its pinned
countdown into the featured slot; nothing is left to generalise. The three items below are needed only when a second surface (Travel,
Finance or Inventory) needs the same mechanics.

**The countdown.** A `{ label, date, href, image }` component, serving show
releases, trip departures, warranty expiries and goal dates. Write it once,
outside all surfaces, when a second surface needs one.

**The change feed.** Snapshot or insert-timestamp, then diff. Powers watchlist
announcements today; when subscription price rises or new books in a tracked
series need signalling, `watchlist_events`'s shape scales — `{ surface,
entity_id, kind, occurred_at, payload }` — and one renderer serves them all.
Dead links are not a change-feed user: a dead link is a condition held as state
in `link_checks`, one row per link (see `REHAUL_HISTORY.md`, 2026-11-26).

**Year in review, other surfaces.** The watchlist surface is built
(`src/features/watchlist/year-review.ts`). Five remain feeding the same engine:
countries and distance, books and pages, spend, cost per wear. It is arithmetic
over rows, so 7.P applies in full — computed in `lib/`, tested, never generated.
Unblocked; this is pure function territory.

### 8.E Collections

| Surface | Item | Note |
|---|---|---|
| Links | Preview image (og:image) | needs a column on `links` and a place on the card; name, description and icon already fill on paste |
| Links | Archived text on save | survives the source disappearing |
| Links | Recently added rail, domain rollup | query only |
| Books | Reading progress for books marked Currently Reading | |
| Books | Series position — book 3 of 5 | |
| Books | ISBN autofill via Open Library | free, open, no key: `openlibrary.org/isbn/{isbn}.json` |
| Books | Reading statistics — pages per month, genre split | feeds 8.D |
| Articles | Read / unread, estimated reading time from word count | |
| Articles | Text archived on save | same rot problem as Links |
| Recipes | Serving scaler | **requires quantities stored as `{amount, unit, item}`, not prose. Decide before the table fills** |
| Recipes | Cook mode — step view, screen held awake via the Wake Lock API | small, disproportionately good |
| Recipes | Made-it log — date and note per cook | turns a list into a record |
| Photos | EXIF extraction on upload — camera, lens, aperture, date, GPS | in-browser, same pattern as payslip extraction |
| Photos | Group by camera and lens; GPS feeds Travel | free once EXIF is stored |
| Thoughts | Epistemic status and last-reviewed per entry | |
| Beliefs | Belief changelog — record the change, not only the current view | the point of a Beliefs page; without it the page is a list of assertions |
| Beliefs | Backlinks between entries | |

**The recipe quantity decision is the only one here that expires.** Every other
item can be added to a populated table; a serving scaler cannot be retrofitted
onto free-text ingredients without re-entering them.
Imports store each ingredient line as the page gives it, so they lose nothing whichever
shape is chosen (schema.org gives ingredients as text too). What still expires is
hand-entered ingredients that are not one per line.

Later:

- Image search fallback for a dead picture whose page refuses the function
  (Superdrug, Apple, Lululemon): needs a search provider and key — owner's call.

### 8.F Travel

The detailed specification is [TRAVEL_BLUEPRINT.md](TRAVEL_BLUEPRINT.md):
searchable visited countries, a third-column city journal, dated trips and
confirmed city visits, reviewed Flighty file imports, favourites, city and trip
photos, and a portable backup. Flight records serve as import evidence, not a
standalone flight-statistics product; a connection never becomes a city visit
automatically. One exception, at the owner's request (2026-11-11): a country's
details show the owner four flight rows (flown and planned, most used
airports, first and latest flight), computed from airport codes through a
bundled OurAirports table. That is a readout on a record already selected, not
a flights page, leaderboard or badge, so the statistics rule otherwise holds. Undated legacy history is preserved. New imports stay private
until explicitly published.

Open now that it is live:

- Verify the public/private read boundary on production with a real
  published and a real private row, and one signed-in photo upload through
  `travel-photo`, checking the stored file has no EXIF or GPS (so far only
  signed-out requests and unauthenticated probes have run on production).

Later:

- Add a `travel-photo` delete route for reviewed, unmatched photos. Restrict it
  to the caller's prefix and recheck that no memory references the path
  immediately before removal.
- Thumbnails (blueprint): tiles load the full 2,400 px file; their links are
  already signed in one batch. No photo was stored on 2026-12-20, so this waits
  until there are photos. It needs the upload function to write a second, small
  file, and the storage read policy to allow it: that policy matches a memory's
  `photo_path` exactly.

- Connect a locally hosted photo library to the atlas. Keep originals on the
  owner’s device and let the owner choose which folders to index.
- Explore importing individual places from shared guides. Apple Maps and
  Google Maps links currently need to be pasted manually.

The blueprint also calls for typed links to existing records (a book read on the trip, a recipe tried
there) in place of the free-text link field; flight time zones, which the
Flighty export does not carry; and PDF itinerary templates, only once real
documents justify them. Passport and visa reminders remain deferred.

### 8.G Inventory and EDC

| Item | Note |
|---|---|
| Purchase date, price, warranty expiry | expiry feeds the 8.D countdown |
| Cost per wear or per use | price divided by uses. Arithmetic over rows, so 7.P applies: `lib/`, tested. The most interesting number on the surface |
| Active loadout — what is carried today, with history | |
| Retired rather than deleted | sold and replaced items are history |
| Total loadout weight | needs a weight field; it is the number EDC actually argues about |
| Typed specs per category | dimensions, material, capacity as columns rather than prose |
| Link an item to its finance transaction | nothing off the shelf can do this, because nothing else holds both sides |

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
  Kraken's public market data covers crypto; equities and funds need a
  provider whose terms allow personal use — not chosen. Performance against a
  benchmark and allocation by account and holding are then arithmetic over
  holdings × prices, converted to GBP. Allocation by asset class or sector
  needs per-holding metadata nothing supplies today

Order within these: category rules go with the review queue; splitting
and prices stand alone. Splitting touches the most figures, so it
wants a `reviewer` pass before it lands.

**Forecast follow-ups** — day-to-day spending is not modelled; overdraft limits
are not stored, so "below zero" is the warning; the forecast totals all current
accounts rather than per account.

**Tax engine — what is left.** The Income & tax Calculator and Pay breakdown both run
`src/lib/finance/uk-tax-calculator.ts` (decided in `REHAUL_HISTORY.md`,
2026-10-27). Still open:

- **One tax year.** The engine carries 2026/27 rules only, and no Income & tax
  figure reads a rule set by date any more. A new tax year means editing the
  engine.
  *Decide:* whether multi-year rules come back as rows, or the engine stays
  single-year and says so.

### 8.I Still to build (the order)

1. **8.D primitives**, when a second surface needs the countdown or change feed.
   Do not refactor the watchlist's implementation on spec; refactor when you
   have two callers.

The pin-setting UI depends on building the primitives in 8.D.
Stalled-show detection depends on `watched_at` backfill (8.B) and seeing real
data.

### 8.J Non-builds

Social and network features in full — friend activity, public lists, comments,
follows, leaderboards. They are what the surveyed products are *for*, and they
are the reason those products need accounts. This site has one user.

Also not built: Trakt or Simkl integration. Trakt's scrobbling only reaches
media played through a server this site does not run, and Simkl's Netflix
coverage depends on a Chrome extension holding a logged-in Netflix session and
reporting history to a service whose own consent notice names 210 advertising
partners. Neither clears the bar in Part 1 for what this site sends outward.
What was worth taking from Trakt is its `last_activities` delta shape, and the
`created_at` column in 8.B is that idea at a tenth of the cost.

---
## Part 4 — Personal tracking expansion

Proposed additions from the owner's personal-tracking discussion, 2026-11-17.
These are backlog candidates, not implemented features or a commitment to build
every tracker. The site already covers money, travel, entertainment, reading,
possessions, projects and personal writing. The opportunity is to connect those
records to everyday actions and progress.

**Selection test:** what will seeing this information help the owner do
differently? A tracker earns its place through that answer and a sustainable
amount of data entry. Extend existing surfaces where possible rather than
creating a separate section for every idea. Personal tracking is private by
default; any public summary needs an explicit publishing choice.

### Suggested order

1. **Health & Fitness** — the strongest next standalone addition.
2. **Goals & Habits** — personal goals beyond the existing financial goals.
3. **Today / This week** — one private overview connecting existing and new
   sections, once there are useful records to bring together.

Life Admin can move ahead of these if forgotten dates are the more pressing
problem. Other candidates below remain optional; implementation order and
detailed designs are still open. This does not replace the remaining Phase 8
work or its order in 8.I.

### Health & Fitness — first useful scope

- Quick phone-friendly workout logging: date, exercise, sets, reps and weight;
  duration and distance where appropriate for activities such as running.
- Reusable routines, showing the previous session's values during entry.
- Progress and personal bests for the exercises or activities the owner chooses.
- Weekly completed sessions against the owner's own target.
- Optional body measurements, sleep and energy entries, only if useful enough
  to maintain; these must not be required to log a workout.

Start with this small core. Nutrition, meal planning and shopping lists could
later extend Recipes. Detailed food logging is a separate decision because it
adds substantial daily input. Device integrations and automatic imports are
not prerequisites for the first version. All progress figures are deterministic
calculations over stored entries, following the existing model boundary.

### Goals & Habits

Track non-financial goals, milestones, recurring habits and weekly targets
across fitness, learning and personal projects. Link a goal to its relevant
records where possible so one workout or study session does not need entering
twice. Decide the smallest useful goal and recurrence model before building;
avoid duplicating Finance's savings-goal ledger.

### Today / This week — private overview

The existing Watchlist Your Week is entertainment-specific. A broader personal
view could bring together:

- The next workout and current personal goal.
- Upcoming appointments, renewals and planned trips.
- The book or course currently being worked through.
- Quick entry for a workout, habit or journal note.
- A short weekly review of progress and items needing attention.

Read from each section's existing records rather than maintain a second copy.
The review's counts and summaries must work without a model. Placement,
cross-section date handling and which items deserve attention remain design
decisions; this is not yet a notification or calendar-integration commitment.

### Other candidates

| Candidate | Potential scope | Relationship to the existing site |
|---|---|---|
| Life Admin | Passport expiry, insurance renewals, MOT/service dates, warranties and appointments | Extend Inventory for item-related dates; decide whether other deadlines need a shared view |
| Journal & Weekly Review | Short daily notes, optional mood/energy, highlights, what worked and next week's priorities | Private personal context alongside Thoughts and the proposed weekly overview |
| Learning & Skills | Courses, skills being practised, study sessions and completed qualifications | Connect Books, Projects and experience to evidence of learning and application |
| Experiences & Bucket List | Gigs, theatre, restaurants, hikes, activities and things to try | Extend Travel beyond trips, including experiences close to home |
| People & Occasions | Birthdays, gift ideas, planned catch-ups and shared memories | Private reminders, not social-network features; third-party names remain outside model projections |

No feature moves into FEATURES.md until it exists in the tree. These proposals
remain here until selected, refined or explicitly declined.

## Appendix — Verification commands

```bash
npm run lint                 # 0 errors, 0 warnings
npm run typecheck            # application TypeScript (CI gate)
npm run typecheck:functions  # Edge Function Deno check (CI gate)
npm run test
npm run build
npm run ship-check           # launch-readiness scan, writes to .should-i-ship/
```

Supabase advisors after every migration phase:

```
get_advisors(project_id, type: "security")
get_advisors(project_id, type: "performance")
```

Expected steady state: security clean except the accepted `is_admin` RPC lints
(S-4); performance clean.
