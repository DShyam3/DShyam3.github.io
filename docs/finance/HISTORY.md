# Finance history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

## Part 4 — Phase 7, closed

Moved out of `REHAUL_PLAN.md` on 12 September 2026, when the plan was cut back
to what is actually left. Everything below is settled: the decision was taken,
the work landed, and nothing in it is waiting on anyone. It is kept because the
*reasoning* is the expensive half — deleting a finished plan line loses why the
thing is shaped the way it is, and that question outlives the task.

The rules these produced live in `AGENTS.md`. What the built thing does lives
in `FEATURES.md`. This is the record of how both got that way.

### The executive summary, as it read

The site works and the design system is genuinely good. The problems are structural, not functional:

- **Frontend**: three competing implementations of the same "list of cards" idea. ~1,200 lines of near-duplicate component code, 7 near-identical hooks, 450 lines of dead code, and a 12,237-line Finance page. *(That page is 2,442 lines as of 2026-09-07 — see 7.J for what remains.)*
- **Backend**: RLS is correctly conceived but has one live gap (storage), a hardcoded admin email, no query discipline (`select('*')` everywhere, no pagination), and a migration history that has drifted from the files in the repo.

Nothing here is on fire except item S-1 below. Everything else is accumulated drift.

#### The test everything is measured against

**Easy to view, easy to find things, lean.** Not "well-architected" in the
abstract — a change earns its place only if it makes the project smaller or
makes something easier to locate.

| Phase | What | Passes the test? | Status |
|---|---|---|---|
| 0 | Apply pending storage migration | closes a live hole | **done** |
| 1 | Supabase quick wins (indexes, policies) | fewer surprises | **done** |
| 1.5 | Declarative schemas, one file per collection | read one file, know the schema | **done** |
| 2 | Delete dead frontend code | nothing left to read | **done** |
| 3 | Build card + collection system, convert one page | one card system instead of three | **done** |
| 4 | Convert remaining collection pages | one file per collection | **done** |
| 5 | Watchlist decomposition | one folder, named modules | **done** |
| 6 | Finance boundary move (not rewrite) | containment | **done** |
| 7 | Finance rehaul | multi-profile decision engine | **every condition in 7.J met**; what is still unbuilt is in `REHAUL_PLAN.md` Part 2 |
| — | `features/` reorg | **reinstated** — measured against findability rather than line count, co-location is the point | **done** |

The last row is worth keeping visible as a record of a reversal. It was
originally Phase 6, then dropped on the grounds that it "relocates files
without reducing them" — true, but that judged it by line count. Judged by
"can I find things", co-location is the whole point, so it was reinstated and
done as part of Phase 5.

---

---


---

#### 7.A What this changes

The feature list barely moves. Ten tabs already exist — Dashboard,
Transactions, Goals, Cash Flow, Budget, Recurrings, Accounts, Investments,
Tax & Income, Time Spent — and they cover most of the spec's own "private MVP"
list. What changes is the shape underneath:

| | Today | After Phase 7 |
|---|---|---|
| Source of truth | 18 `localStorage` keys seeded into React state | Postgres, one query layer |
| Persistence | delete-all-then-reinsert, 37 call sites | targeted mutations |
| Load | 17 parallel `select('*')` on mount | per-view domain queries |
| Subject | implicitly one person | explicit profiles |
| History | none — current state only | snapshots |
| Calculation | inline in a 12,335-line component | pure, tested `lib/finance/` |
| Question it answers | "what did I spend?" | "what happens if I do X?" |


#### 7.D Build order

| # | Step | Gate |
|---|---|---|
| 7.0 | Pure calc → `lib/finance/` with tests — **DONE** | none |
| 7.1 | `finance_profiles`, `profile_id` on 13 tables, transfer links — **DONE** | none |
| 7.1b | Thread `profile_id` through the existing write paths so the page keeps working before the decomposition — **DONE** | 7.1 |
| 7.2a | Routes and surfaces: ten tabs become five routed surfaces with a section nav — **DONE** | 7.1b |
| 7.2b | Lift the data state and the load/save into a provider, so surfaces can be separate components — **DONE** | 7.2a |
| 7.2c | Extract the six inline sections into `surfaces/*.tsx`; per-surface chunks — **DONE** | 7.2b |
| 7.2c-i | Move each dialog to the surface that opens it, and lift the page-computed totals — **DONE** | 7.2c |
| 7.2d | Profile switcher and profile-filtered reads — **DONE** | 7.2c |
| 7.2e | Per-surface queries | **measured, not built** — see below |
| 7.3a | Targeted mutations: upsert-then-prune instead of delete-then-insert — **DONE** | 7.2d |
| 7.3b | Retire the remaining `localStorage` seeds — **DONE** | 7.3a |
| 7.4 | Snapshots — balance, net worth, per profile — **DONE** | none |
| 7.5 | Scenario engine — "what happens if I do X?" — **DONE** | 7.0 |
| 7.6 | AI tool layer: typed tools over 7.0 + 7.5 — **tools and context done; assistant needs the key** | Edge Function + API key |
| 7.7 | **Private bucket — DONE** + document *storage*, field capture and a native payslip view. Extraction is manual, then templates, then self-hosted OCR (7.P) | none — no key needed |
| 7.8 | Reconciliation engine — evidence, provenance, match scoring | 7.7 capture (not extraction) |
| 7.9 | pgvector + hybrid retrieval | corpus from 7.7 |
| 7.10 | Credit: full model + PDF ingestion now; API adapter when contracted | see below |
| 7.11 | Monthly review / "what changed" / anomalies | 7.4 |
| 7.12 | Alerts and notifications — **in-app alerts done; delivery deferred, see below** | none |
| 7.13 | Cross-profile transfers — **DONE**; contacts and settlements deferred | 7.1 |
| 7.14 | Investments deepening, property, retirement projection — **retirement done** | none |

Two notes on the ordering. **7.4 gates more than it looks** — without snapshots
there is no history, and "what changed this month", anomaly detection and
trajectory are not merely unbuilt but unbuildable. **7.7 is the cliff**:
everything above it is a bounded refactor of code that already exists, while
document extraction and reconciliation is where scope becomes genuinely
open-ended.

7.0 first is not arbitrary. Pure functions know nothing about profiles, so the
extraction is unaffected by everything below it — and doing 7.1 before 7.2
means the queries get rewritten once rather than twice.

#### 7.H Deviations from the spec bundle

Recorded so the disagreements are deliberate rather than forgotten.

- **Households become profiles.** 7.B. Roughly 80% of the value at ~5% of the
  cost, with the upgrade path preserved.
- **"Thin client, calculations on the backend" is not adopted literally — but
  it is not architected against either.** There is no application server today
  (see 7.J). Determinism is achieved by isolating pure functions in
  `lib/finance/`, which is deliberately a *location-independent* boundary
  rather than a browser one: the same modules run in the browser now and in a
  Node or Deno process later, unchanged. Postgres functions and Edge Functions
  carry the work that must be server-side regardless.
- **Marketplace (§95), monetisation architecture (§97), pricing tiers
  (§31–32) and 10k-MAU cost modelling are out of scope.** They are business
  planning, not application features, and belong in Phase 8 if ever.
- **The bundle's own document defects are not inherited.** Its `ROADMAP.md` has
  two conflicting Phase 6 sections and its `PRODUCT_SPEC.md` restarts its
  numbering twice; the ordering in 7.D supersedes both.

#### 7.B Profiles, not households

The spec's household model — multiple auth users, roles, permissions, privacy
walls, consent — is an auth and privacy problem, and it is not the one we have.
What we want is one operator (the admin) configuring finances for several
subjects: himself, family, friends.

That is a scoping column, not a tenancy model.

```sql
CREATE TABLE finance_profiles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  is_self       boolean NOT NULL DEFAULT false,
  owner_user_id uuid REFERENCES auth.users(id),   -- NULL until someone else logs in
  currency      text NOT NULL DEFAULT 'GBP',
  region        text NOT NULL DEFAULT 'england',  -- Scottish bands differ
  created_at    timestamptz NOT NULL DEFAULT now()
);
```

RLS is untouched — it stays `is_admin()`, because there is still exactly one
reader.

Not all 20 `finance_*` tables want the column, which only became clear on
reading the schema. Every table already carries `is_default`, and the page
reads it as a user-row/template-row pair (`data?.find(d => !d.is_default)`
against `data?.find(d => d.is_default)`). So the tables fall into three groups:

| Group | Tables | Gets `profile_id` |
|---|---|---|
| Per-profile | bank_accounts, budget_categories, budget_items, credit_scores, debts, goal_contributions, goals, memberships, recurring_bills, settings, transactions, user_holidays, truelayer_connection | **13** |
| Shared reference | budget_presets, credit_bureaus, holiday_defaults, recurring_templates, tax_configs | no — bureau definitions and tax bands are the same for everyone |
| Legacy, being dropped (H-2) | finance_data, finance_defaults | no |

`finance_tax_configs` staying shared corrects an earlier assumption that tax
config would go per-profile for Scotland. It does not need to:
`finance_settings.uk_region` already exists, and that column is per-profile.

The column is **nullable**, not `NOT NULL`, because a template row belongs to
nobody. The invariant is a CHECK rather than a convention:

```sql
CHECK ((is_default AND profile_id IS NULL) OR (NOT is_default AND profile_id IS NOT NULL))
```

`finance_truelayer_connection` is the exception: it has no `is_default` column,
because a bank connection is never a template, so there the column is plainly
`NOT NULL`. Each scoped table also gets a `(profile_id)` index.

`owner_user_id` is the entire upgrade path. It is null today. The day another
person should log in and see only their own profile, that is a policy edit, not
a migration and not a rewrite.

Backfill is one migration: insert one profile, `UPDATE` all 20 tables with its
id, then `SET NOT NULL`.

Two consequences worth planning for:

- **`localStorage` stopped working, and is now gone.** `finance_settings` means
  nothing once there are three profiles, and a cached blob outlives a switch, so
  one profile's ledger would surface under another's name. All eighteen
  seed/write pairs are retired: Postgres is the only source of truth, state
  starts at its defaults, and the first fetch replaces it. The active tab went
  with 7.2a, when a surface became a route.
- **Cross-profile money is real.** "I sent Mum £300" is an expense in one ledger
  and income in another. This is the one piece of the household model worth
  keeping — the *linking* half, not the auth half. A
  `finance_transfers(from_profile_id, to_profile_id, transaction_id)` link is
  designed in at 7.1 or net worth double-counts across profiles forever.



#### 7.C Design language — nothing new

Finance takes its structural cues from Copilot and Treasury and its visual
language entirely from what this site already has. No new fonts, no new
colours, no new dependencies. `recharts@2.15.4` is already installed.

**What is borrowed — structure, not style:**

| Pattern | Where it lands |
|---|---|
| One hero number per view, everything else is evidence for it | Dashboard, Net Worth, each tab header |
| Review inbox as a first-class surface with a count badge | Transactions — the review queue |
| Summary card opens a detail dialog | `CardDetailDialog`, already built |
| Trajectory inline, not in a separate report | vs-last-period delta on every headline figure |
| Fact / estimate / forecast / recommendation are visually distinct | badge + `muted-foreground`, no new tokens |
| Density in tables, air in summaries | dense rows for transactions, roomy cards above |

**What is fixed — tokens only, from `src/theme/`:**

- **Type.** Space Mono throughout, which is already the body face and is
  monospace, so figures column-align for free. Doto via `DotMatrixText` for
  section headings only, exactly as the rest of the site. The scale in
  `src/theme/typography.ts` is the ladder, and 12px is the floor.
- **Colour.** Only the tokens in `src/index.css`. No palette is added.
- **Charts.** The plan originally called for a monochrome ramp of
  `--foreground` at stepped opacity. That was written before checking what
  shadcn — which this project already follows, tokens and all — says about the
  problem: its Charts work defines `--chart-1` … `--chart-5` as themed tokens
  for exactly this. Adopting those is staying inside the system rather than
  adding to it, and it keeps the information a category legend carries, which a
  grey ramp would have flattened. `--chart-1` is the accent itself, so a
  single-series chart still matches the page.
- **One addition beyond the standard contract: `--positive`.** shadcn ships
  `--destructive` and deliberately no success token, but a finance view has to
  tell a gain from a loss, and the site's accent is a warm orange that reads as
  a warning. It is shaped exactly like `--destructive`.
- **Brand colours stay as data.** Monzo's coral and Amex's blue live in
  `getAccountDefaultColor`; they are identity, like a logo, and the point is
  that you recognise an account by its colour. Tokenising them would make the
  accounts list less informative, not more consistent.
- **Surfaces.** `ui/card.tsx`, `--shadow-card`, `--radius`. Nothing bespoke.

**Navigation — ten tabs become five surfaces.** Ten top-level tabs is the other
half of why the page feels like a different product; neither Copilot nor
Treasury runs anything like that many. Nothing is deleted — Budget stops being
a destination and becomes the frame around Spending, Time Spent becomes a lens
on Income.

| Surface | Absorbs | Hero number |
|---|---|---|
| **Home** | dashboard | safe-to-spend, with trajectory, alerts and the review count |
| **Spending** | transactions + review inbox + budget + recurrings | spent this month, against budget |
| **Plan** | cash flow + goals + scenarios (7.5) | free to spend before payday |
| **Wealth** | accounts + investments + debts + credit + memberships | net worth |
| **Income** | tax & income + payroll + time spent | take-home this tax year |

**Positive, but true.** Two of the four heroes opened on a large red negative,
and neither negative was telling the truth.

Plan's was an artifact: `freeToSpend` was `totalBudget - spent - bills`, so with
no budget set it reported the spending back as a negative and called it
overspent. It is now measured against the budget when one exists and against
take-home income when one does not, which answers the same question honestly
rather than alarmingly — the same figure went from a large negative to a positive, and
the second number is the accurate one. The dashboard's Free to Spend card reads
from the same value and was wrong in the same way.

Net worth's negative is real, so it stays, but it is no longer red. The minus
sign already carries the fact; red reads as an alert, and a net worth held down
by a student loan or a mortgage is a state of life rather than something that
went wrong this month. Red is kept for what you can act on.

Home is the exception: it is already a cockpit of several figures, and crowning
it with one more would only repeat whichever it picked. Plan's hero is named
"free to spend", not "projected balance" — the figure is budget minus spent
minus unpaid bills, which is what is left to commit rather than what will be in
the account, and naming it the second thing would be a lie by label.

Budget and Spending merge because they answer one question — *what am I
spending against what I meant to spend* — and splitting them forces the reader
to hold half the answer while navigating to the other half. Credit sits under
Wealth: a score is a statement about borrowing standing, not about income.

Each surface becomes a real route (`/finance`, `/finance/spending`, …) rather
than tab state in `localStorage`. Three consequences, all good:

- Surfaces are linkable and bookmarkable, which tab state never was.
- Each route lazy-loads separately. `recharts` is deliberately excluded from
  `manualChunks` today so it stays in the finance chunk; with five routes it
  loads only on the surfaces that actually chart, instead of on all ten tabs.
- The 7.1 profile switcher lives in the finance shell above the surfaces, so it
  is global to the feature and survives navigation between them.

Progressive disclosure inside each surface uses `CardDetailDialog`, which
already exists and already behaves correctly.

**Layout: the shell, and scrolling that stops at a card.** Finance was the only
page on the site that was not inside `AppShell` — every other page, including
Travel, Watchlist, all the collections, Auth and the About page, already sits in
the frame where the header and footer are pinned and only the middle moves.
Finance was `min-h-screen` with both in the flow, so the whole document
scrolled and the page read as a long report rather than an application. That is
the same story as the fonts and the colours: not a new idea to introduce, a
system finance was ignoring.

The surface and section navs go in `AppShell`'s `toolbar` slot, which sits
outside the scroll area, so navigation stays put while the surface scrolls
underneath.

Inside a surface, scrolling stops at a card rather than running the length of
the page: a transaction list scrolls within its own pane, inside the shell's
scrolling middle. This keeps a surface roughly one screen tall whatever the row
count, and makes the structure legible — a scroll bar tells you where one thing
ends and the next begins. `holiday-months-container` already worked this way and
was the model; Home's transactions card already capped at 300px.

Now also capped: Home's upcoming bills, the three account tables on Wealth
(`60vh`, so they shrink with the window rather than a fixed pixel count), and
the transactions list, which is the one that mattered most — its detail panel
sits beside the list, and before this it scrolled out of reach as soon as the
list grew.

Not every list wants this. A short one gains nothing and a nested scrollbar
costs something, so the rule is: cap a list that can outgrow the viewport,
leave the rest alone.

**Where the collection system does and does not fit.** `EntityCard`
(`CardVariant = 'media' | 'text'`) and `CollectionConfig` exist for walls of
entities. That fits Goals, Accounts, Memberships and Recurring bills, which are
genuinely lists of things and should be converted. It does **not** fit
dashboards, dense transaction tables or charts — forcing those through
`EntityCard` would bend the primitive out of shape. Finance therefore reuses
the *tokens and `ui/` primitives*, and adds a small `StatCard` built from
`ui/card.tsx` for metric tiles. That is the boundary.

**Why the current page did not look like this site.** Measured on 2026-09-04:
264 arbitrary sub-12px sizes, 19 off-scale weights, 38 distinct hardcoded hex
colours, against 817 design-token references — genuinely mixed rather than
wholly off-system. Sizes and weights are now zero; twelve hex colours remain
(7.J). Current counts live in `src/theme/README.md` rather than here, so they
stay true.

So 860 pieces of text sit at 12px or below against 24 at body size — body copy
effectively does not exist on this page — and the charts run the full default
Tailwind palette (`#10b981`, `#f59e0b`, `#ef4444`, `#3b82f6`, …) inside a warm
near-monochrome design system built on one accent.

That is the whole diagnosis. Finance is the one page that ignores the design
system, which is why it reads as a different product bolted to the side of the
site. These match what `src/theme/README.md` already records (263 and 19); an
earlier count of 468 here was a double-counted glob, not a real figure.

**What visibly changes, and what does not.** The visual *language* does not
change at all — same tokens, same two faces, same card chrome, same header and
footer. What changes is proportion and layout:

| Changes | Stays |
|---|---|
| Text gets substantially bigger; 264 sub-12px instances rise to the scale | Every colour token in `src/index.css` |
| Charts drop 38 hex colours for the monochrome ramp + `--accent` | Space Mono body, Doto display |
| One hero number per view; cards gain air | `ui/card.tsx`, `--radius`, `--shadow-card` |
| 19 `font-extrabold` fall back to the two-weight scale | Header, Footer, shell, theme toggle |
| Tab structure consolidates (see 7.2) | Light/dark behaviour |

The page ends up looking *more* like the rest of the site than it does today,
not less. The density loss is real and intentional: 9px text is the reason the
page feels cramped.

**What extraction actually costs, measured.** Each of the six inline sections
uses only 11–37 names from page scope, and the ledger data it needs comes free
from the provider — Cash Flow, extracted first, needed three context names and
two props. So the sections are far more separable than an 800-line block
suggests.

The remainder are not blocked by size but by two specific couplings:

- **Every dialog lives in the page.** So a surface's prop list fills up with
  openers — `setIsAddGoalOpen`, `setIsEditItemOpen`, `setIsAddCreditScoreOpen`.
  Worse, handlers like `handleDeleteGoal` are one-line arrows delegating to
  `askDelete`, the page's confirm-delete machinery, so they cannot move while
  it does not.
- **The totals are computed in the page.** `totalSpent`, `breakdownRates`,
  `nextPayday`, `freeToSpend` and friends are derived in `FinanceView` and read
  by several sections at once.

Between them these account for most of the 5–19 props each remaining surface
would need. Extracting first and fixing later would bake a wide prop interface
into five files and then have to unpick it, so 7.2c-i comes first: move each
dialog to the surface that opens it, and lift the derived totals to where the
data lives. The prop lists collapse on their own after that.

##### Emoji identify things you named; icons do everything else

Settled while doing the design pass, and recorded because it is a rule rather
than a preference. Emoji and lucide icons were both in use with nothing
separating them -- a grey 14px glyph beside a full-colour emoji on the same
row, which is what read as unpolished rather than the emoji themselves.

- **Emoji** mark a thing the user named: a category, a goal, an account, a
  budget item. They are open-vocabulary, cost nothing, and colour genuinely
  helps when scanning a long list. They stay, including in the database.
- **Icons** do everything structural: actions, status, navigation, type
  indicators, and decoration inside labels.

The one caveat is that emoji render differently per platform, so a screenshot
from a Mac will not match Android. Irrelevant for a private dashboard, worth
remembering if the demo profile ever becomes public.



#### 7.E Security — the `documents` bucket is public — **bucket DONE**

Blocking prerequisite for 7.7. `finance-documents` now exists: private, with
`is_admin()` on select as well as write. The public `documents` bucket is left
alone -- it holds one file, the CV, which is meant to be downloadable.

The original finding, for the record. The existing bucket is world-readable:

```sql
('documents', 'documents', true, 52428800, ARRAY['application/pdf'])
```

`public = true`, plus a `Public Access` SELECT policy carrying no `is_admin()`
check. That is fine for the site documents in it today. Payslips, bank
statements and credit reports must not go near it. 7.7 opens with a new private
bucket:

```sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('finance-documents', 'finance-documents', false, 52428800,
        ARRAY['application/pdf','image/jpeg','image/png']);

CREATE POLICY "Admin reads finance documents" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'finance-documents' AND public.is_admin());
```

Private bucket, signed URLs only, `is_admin()` on **select** as well as write.

Also carried into this phase from Part 1: **S-10**, the `anon` write grants
still held on all 19 finance tables. `REVOKE ALL ON <finance tables> FROM anon`
lands with the 7.1 migration.

Once other people's payslips are in the system, that is third-party personal
data. Profile deletion must cascade cleanly from day one — the `ON DELETE
CASCADE` above is load-bearing, not decoration.



#### 7.P The model sees a projection, never the source

A rule that outranks the phases below it, and a correction to how 7.7–7.10
were originally drawn.

**Documents are not sent anywhere. They are stored.** A payslip PDF goes into
the private bucket and stays there, so it can be downloaded in five years when
a mortgage application asks for it. Nothing uploads it to a model. The figures
that matter are captured into columns, and the app renders its own payslip view
from those — which is better than a PDF viewer anyway, because it can be sorted,
charted and compared.

That inverts the original 7.7. It was drawn as *upload → model extracts →
store*, which sends an entire document — salary, National Insurance number,
address, employer reference, sometimes a bank account number — to a third party
in order to learn six numbers. Storage and extraction are separate concerns and
only one of them ever needs to leave the machine.

**And what does leave is a projection.** 7.6 already works this way:
`FinanceToolContext` is a closed set of derived figures with "nothing else is
reachable" written on it. The rule generalises — every path to a model goes
through a projection that is built by listing what to include, never by taking
a row and removing fields. A denylist silently leaks whatever gets added to the
table next; an allowlist cannot.

Never sent, in any phase: National Insurance number, account and sort numbers,
card numbers, addresses, employer references, payroll numbers, dates of birth,
and any third party's name. Sent: amounts, dates, categories, and figures
derived from them.

##### The consequence for 7.F that is easy to miss

Generating an embedding means sending the text to an embedding provider. So
`entity_type = 'document_chunk'` in the 7.F table contradicts this section: it
would ship raw payslip text to a third party through a different door. Embed
the *extracted* records — "salary payment, £3,200, employer, 2026-08-28" — not
the document they came from. If raw text ever genuinely needs embedding, that
is a reason to self-host the embedding model, not a reason to relax the rule.

##### Extraction, in the order it should be built

1. **Manual entry, and it is not a stopgap.** A form with gross, tax, NI,
   pension, student loan and net. Six fields, once a month, and it makes the
   payslip view, the deduction trends and the 7.N student loan reconciliation
   all real without any model at all.
2. **Templates, for your own payslips.** One employer means one layout, and a
   stable layout is a case where a template beats a model outright: it is
   deterministic, testable, free, offline, and it fails loudly instead of
   confidently inventing a number. This is the right tool for the job, not the
   cheap version of it.
3. **OCR in the browser, for the varied stuff.** Receipts are where layouts
   genuinely differ and a template stops paying. Tesseract compiles to WASM and
   runs client-side, so this needs no server either.

The ordering matters because 1 and 2 cover the documents that recur, which are
exactly the ones worth the effort, and neither needs a key or a vendor.

##### None of this needs a server, and OCR is mostly the wrong tool

A payslip from a payroll system is a digital PDF with a text layer already in
it. Pulling that text out is `pdf.js` — a library, in the browser,
deterministic, exact. **OCR is for images**: a photographed receipt, or a
scanned document. Reaching for it on a digital PDF trades exact text for
recognised text and gains nothing.

So the ladder runs in the browser end to end, and static hosting is not a
constraint on any of it:

| Step | Where it runs | Needs |
|---|---|---|
| Read the text layer (`pdf.js`) | browser | nothing |
| Match a template against that text | browser | nothing |
| OCR an image (Tesseract WASM) | browser | a few MB, lazily loaded |

This is better than the self-hosted framing it replaces, and not just for
convenience: extracting in the browser means the document is parsed before it
is uploaded anywhere. It reaches Supabase as an archive and a set of figures,
having never been sent to anything in order to be read. 7.P's rule holds by
construction rather than by policy.

##### What this changes elsewhere

- **7.7** becomes storage plus capture plus a native payslip view. Extraction
  moves out of it and stops being a blocker for anything.
- **7.8** reconciles captured figures against transactions, which was always the
  interesting half, and no longer waits on a document pipeline.
- **7.9** embeds records rather than document chunks, per the note above.
- **7.10** credit reports follow the same shape: archive the PDF, capture the
  scores and accounts, never ship the report.


#### 7.Q The app is complete without a model

Stated as a constraint rather than an aspiration, because it is currently true
by accident and should be true on purpose.

Today there is not a single model call anywhere in `src/` or
`supabase/functions/`. All sixteen `lib/finance` modules are pure and all 274
tests run without a network. Every number the app shows — take-home,
free-to-spend, net worth, the pension projection, the debt curve, the scenario
verdicts, the alerts — is computed here, deterministically, from rows.

The constraint: **no feature may hard-depend on a model.** With no key set,
everything works except the chat box. That is not a degraded mode to apologise
for; it is the product, and the assistant is an addition to it.

##### The sharper half: what a model must never do

"Take all the information and show it in one place" is the right ambition and
the wrong job for a model, because a summary of your finances has to be
reproducible. The same data must produce the same summary today and tomorrow,
and every figure in it has to be traceable to the arithmetic that made it. A
model that writes the summary gives up both, and does it invisibly — a wrong
number reads exactly like a right one.

So the standing summary stays deterministic. `deriveAlerts` already is: rules
over rows, seven typed codes, tested. Extending that is how "one place" gets
built, and the result is better than a generated paragraph — instant, free,
identical every time, and correct by construction rather than by luck.

7.F already says this for retrieval: structured SQL produces the number, vector
search only finds which records are relevant. The same division applies
everywhere. A model may choose, phrase and explain. It may not compute, and it
may not be the only thing that knows something.

##### What the model is genuinely for

- **The question nobody built a screen for.** "How much did I spend on trains
  to Manchester last winter, and was that more than the year before?" is a real
  question that does not deserve a permanent UI. This is the actual case for
  7.6, and the tool layer already answers it with arithmetic — the model picks
  which tools to call and writes the sentence around their output.
- **Phrasing, not figures.** Turning `{verdict: 'breaks_emergency_fund',
  shortfall: 340}` into a sentence that lands.
- **The messy, one-off, varied input** — a receipt in an unfamiliar layout —
  where a rule would need writing per case and never gets written.

Anything that recurs monthly and matters is worth a rule instead.



#### 7.K Tax bands have no year, and that is the real problem

The question "how does the site keep up when the Budget changes?" turns out to
be two questions wearing one coat, and only one of them is hard.

`finance_tax_configs` used to hold one current row: income tax bands, NI bands,
student-loan thresholds and rates. Updating it for a new Budget would not *add*
the new bands, it would *replace* the old ones — so last year's take-home could
be recomputed with this year's numbers the moment the configuration was saved.

That is a schema gap, not a news problem.

| Option | Verdict |
|---|---|
| Edit the bands by hand each April (today) | Correct going forward, wrong for every past figure |
| Store bands per effective date, pick by the date being computed | **Do this** |
| Scrape gov.uk / HMRC for band changes | No. There is no stable API for this; the rates live in Budget documents and HTML tables that are restructured yearly. A scraper here fails silently and produces wrong money |

**Implemented:** an `effective_from date` column rather than a `tax_year`
string (migration `20260910061010_tax_config_effective_from.sql`).
Bands mostly change at the April boundary, but not always — the NI rate moved
twice inside 2022/23 — so a year label cannot express the real history.
Selection becomes: take the most recent band set whose `effective_from` is on
or before the date of the figure being computed. `calculateFinance` now takes
that date explicitly and refuses to apply a future configuration when history
is missing.

The existing default and custom rate sets are both seeded from 6 April 2026;
earlier years get added as and when a historical figure actually needs them.
No point inventing history nobody reads. The settings dialog exposes the date:
saving a different date creates a new version, while correcting an existing
date remains an explicit edit to that historical rate set.

**Tax news is a separate feature and should stay separate.** A change in the
additional-rate threshold is *data* and belongs above. "The Chancellor has
announced X and it affects you because Y" is *content*, needs a source and a
model to summarise it, and therefore lands with 7.7–7.10 behind the same API
key. Conflating them produces a scraper that pretends to be a ledger.



#### 7.M TrueLayer — the bank is a source, the local store is the record

The integration predates Phase 7 and was never revisited. Reading it back
turned up one bug that loses data, one that crosses profiles, and a set of
structural limits.

**It deletes history on every sync.** `sync_transactions` builds its write list
from the API response plus manually-added rows; existing `tl_tx_` rows outside
the fetch window are consulted for their review status and then dropped. It
then deletes every non-default transaction and reinserts only that list. The
window also narrows from 90 days on the first run to 30 on every run after, so
the store converges on a rolling month. Once a transaction is past the
provider's own window it cannot be re-fetched, so this is unrecoverable loss.

**It ignores profiles.** Both deletes are scoped by `is_default` alone, across
every profile, and the reinserts stamp `profile_id = selfProfileId` on every
row — including the manually-added ones it went to the trouble of preserving.
One sync collapses every profile's accounts and transactions onto the self
profile. The connection table gained `profile_id NOT NULL` in the profiles
migration; the function never reads it.

**It holds one connection.** The table has no provider identity — no provider
id, no name, no consent expiry — and `exchange_code` deletes all rows before
inserting. One bank is structural, not incidental.

**The prior pagination finding was wrong for this integration.** The Data API
v1 account/card transaction endpoints accept inclusive `from` and `to` dates
and document no page or cursor token; they promise the settled transactions in
that range. The earlier audit conflated this product with TrueLayer merchant
accounts and the newer, separately-authorised Data API v3 connected-accounts
flow. `truelayer-sync` now sends the documented date-only range rather than ISO
timestamps, which also removes a likely cause of provider-specific historical
HTTP 400 responses.

True cursor pagination is possible only as part of an intentional move to the
v3 connected-accounts product: it uses client-credential requests and a
different connection lifecycle. That is an integration migration, not a safe
query-string addition to the current OAuth v1 connection.

The principle that follows: Open Banking gives a limited window and consent
lapses, so the local database has to be authoritative. Bank-sourced rows are
upserted and never pruned.

| Step | Work | Gated on |
|---|---|---|
| A | Scope deletes by profile, carry each row's own `profile_id`, upsert transactions instead of delete-then-insert | deploy only |
| B | Provider identity, `consent_expires_at`, `last_synced_at`, `UNIQUE(profile_id, provider_id)`; connect inserts rather than replaces; sync loops connections | **DONE** (migration `20260908180000_truelayer_multiple_connections.sql` + edge function v19) |
| C | Backfill history in date windows, resumable via `backfilled_from` because an edge function will time out before a multi-year walk finishes | **DONE** (Data API v1 has no in-window cursor; requests use its documented inclusive date range) |
| D | Daily `pg_cron` sync, as `watchlist-daily-sync` already does; surface consent expiry before it lapses | **DONE** (migration `20260908200000_truelayer_cron_sync.sql`; deployed job verified active and completing daily) |

A is worth doing on its own and immediately: it is small, and it is the
difference between syncing being safe and being destructive.

**How much history is actually available, and how to get all of it.** The 90
days in the current code is a number this codebase invented, not a limit the
banks impose. Two different constraints get confused here and neither is a
90-day history cap:

- *Consent* must be reconfirmed roughly every 90 days. That governs how long
  access keeps working, not how far back the data goes.
- *Depth* is set per provider. Under the Open Banking spec the CMA9 generally
  expose up to about 24 months of current-account transactions; some give less,
  and it varies by product. There is no published figure that is reliable
  across providers.

The practically important part is the distinction between *attended* and
*unattended* access. Several providers return a short window for background
polling but their full retained history when the customer has just
authenticated. So the deep fetch has to happen at the moment of connection —
in the callback, while the session is still customer-present — and again after
each consent reconfirmation, not on a nightly cron.

The strategy that follows is: do not guess the limit, discover it.

1. On connect, immediately walk backwards in windows (90 days per request is a
   safe chunk) from today toward an optimistic floor — six years — issuing
   requests until the provider returns empty ranges consistently.
2. Record per connection how far back it actually yielded. That number is the
   provider's real limit, learned rather than assumed, and it tells you what a
   later re-consent can hope to add.
3. Persist `backfilled_through` after every window so the walk resumes on the
   next invocation. An edge function will time out long before a multi-year
   backfill finishes, so this has to be a resumable loop, not one long run.
4. Once backfilled, scheduled syncs only need a short incremental window. The
   deep walk is a connect-time and re-consent-time operation.

Everything fetched is kept permanently. The bank's window moves; the local
store does not.

One wrinkle for C: TrueLayer transaction ids are not stable across the
pending-to-settled transition, so deduping on `tl_tx_<id>` will double-count
anything ingested while pending. Ingest settled rows only at first; treat
pending as a display concern later, if at all.



#### 7.N Loan balances — project from an anchor, reconcile against the source

There is no API for a student loan balance, and none for most mortgages or car
finance either. The answer is not to find one. It is to hold a number that was
true on a known date, project forward from it, and correct the projection when
a real figure is next observed.

Most of the machinery exists. `projectDebtBalance` already runs both repayment
shapes — amortising, and income-contingent with a write-off term — and
`finance_debts` already carries `original_amount`, `interest_rate`,
`min_payment`, `student_loan_plan`, `write_off_years` and a `draws` jsonb. What
is missing is the part that makes a projection trustworthy over years rather
than months.

**The balance has no as-of date.** `finance_debts.balance` is one mutable
number. `startDate` is when the loan began, not when the balance was last
known, so projecting from a figure typed in eight months ago silently treats it
as today's. That is a live accuracy bug, not a future feature.

**Overwriting loses the evidence.** Checking gov.uk and correcting the number
throws away the only data that could tell you how wrong the model was. Without
a history of observations there is no drift to measure and nothing to tune.

So: `finance_debt_observations` — `debt_id`, `profile_id`, `observed_on`,
`balance`, `source` (`manual` / `statement` / `provider`), `note`. Each row is
an anchor. Projection runs from the most recent anchor rather than from a
floating `balance`, and `finance_debts.balance` becomes a cached view of the
latest observation rather than the source of truth.

Reconciliation then has something to say. Given two consecutive anchors, the
gap between what the model predicted for the later date and what was actually
observed is the drift, and it is attributable: an implied interest rate, or a
payment total that did not match. Surfacing "your projection was £340 light
over eleven months, which implies 7.1% rather than the 6.4% recorded" turns a
chore into a correction. That is the whole feature.

**One fact must be written down before anyone reconciles a student loan
against gov.uk, because getting it wrong makes the model worse rather than
better.** HMRC collects the deduction through PAYE every month, but passes it
to the Student Loans Company only once a year, after the tax year closes. The
balance shown on the SLC portal is therefore stale by design — by up to about
eighteen months at the worst point in the cycle, and it does not include this
year's deductions at all. A naive reconciliation would read that as the model
under-paying and "correct" a correct model into a wrong one.

The rule that follows: an SLC observation anchors the balance *as at the date
SLC's data was last updated*, not as at the date you looked. The observation
row needs `statement_date` distinct from `observed_on`, and the projection runs
forward from `statement_date` applying the deductions since. Done properly,
the local figure is more accurate than the official one between updates — which
is the reason to build it at all.

**A second gap for student loans specifically.** `calculateFinance` already
computes the monthly deduction from salary and the plan threshold, and
`projectDebtBalance` independently re-derives repayments from `grossSalary`.
Two models of the same quantity, neither aware of the other, and neither
reading what was actually deducted. Where payslip data exists it should drive
the projection, with the modelled figure as the fallback — same precedence the
rest of the app uses for observed over estimated.

**Rate periods, for the amortising loans.** A single `interest_rate` cannot
express a two-year fix reverting to SVR, a tracker following base rate, or Plan
2's income-linked RPI-to-RPI-plus-3% sliding scale. Add `rate_periods` as jsonb
on the debt, following the precedent `draws` already sets: a list of
`{ effective_from, rate }`, with the projection taking the rate in force at
each month it steps through. A single-entry list is the current behaviour, so
this is additive.

Car finance is worth naming as its own shape. Hire purchase amortises to zero
and is covered. PCP does not — it runs to a balloon payment, so the projection
must stop at an agreed final value rather than at zero, and the interesting
number is the optional final payment against the car's likely worth. That is a
`repayment_type` of its own, not a variation of amortising.

| Step | Work | Gated on |
|---|---|---|
| A | `finance_debt_observations`, projection anchored on the latest one, `balance` demoted to a cache | **DONE** |
| B | Drift on reconcile: predicted vs observed, with the implied rate | **DONE** |
| C | `statement_date` on observations, and the SLC lag handled explicitly | **DONE** |
| D | Projection steps the rate in force, reading an optional list of periods | **DONE** |
| D2 | `rate_periods` jsonb column feeding D | **DONE** |
| E | PCP as its own repayment type, terminating at a balloon | **DONE** |
| F | Payslip deductions drive the student loan projection where present | **DONE** |

D and E are pure changes to `lib/finance/debt.ts`: the projection takes an
optional list of rate periods and an optional balloon, and falls back to
today's behaviour when neither is given. Both are testable and shippable with
no migration and no key, so they go first whenever the schema work is blocked.
D2 is the column that eventually feeds D, and only that part waits.



#### 7.R Decomposition, and one gap in the toolchain

##### The shape a surface collapses into

`BudgetSurface` went 2,172 → 1,290 lines and 30 → 15 `useState`, and the method
generalises to the files still outstanding.

What was actually wrong was not length. It was that fifteen category kinds each
had a hand-written copy of the same three things: a `useState` pair, an arm of a
fifteen-branch `if/else`, and a ~45-line arm of a fifteen-deep JSX ternary. The
differences between them amounted to a preset list, an emoji, a label and a
placeholder. So:

1. **The differences become a table** — `budget-preset-groups.ts`, one row per
   kind, with the matcher, options and copy as data.
2. **The repetition becomes one component** — `BudgetPresetField`, 103 lines
   replacing 677 of ternary.
3. **The arithmetic leaves the render body** — `lib/finance/spend-history.ts`,
   pure and tested, taking `today` as a parameter like everything else there.

The table also pinned behaviour that had been accidental: first-match-wins
ordering means a category named "Travel" routes to *transport*, because
`isTransportCategory` matches "travel" and sat earlier in the chain. Preserved
deliberately and covered by a test, so changing it later has to be a decision.

##### The thing to look for in the remaining files

`BudgetSurface` and `FinancePage` both wrap their entire render in
`const content = (() => { ... })()`. That single expression is why ~25 derived
values sit in the render path with no `useMemo` and why a 2,000-line file has
almost no top-level structure — everything is one function by construction. It
is also why a `const totalSpent` can coexist with a `totalSpent` prop without
TypeScript objecting.

`AccountsSurface` was next: its 2,071 lines, 17 `useState`, and 7 dialogs
were decomposed into 4 dedicated section components and reduced to 21 lines.

##### `supabase/functions/` is not type-checked by anything

`tsconfig.app.json` is `"include": ["src"]`, so no npm script covers the Edge
Functions. `deno check` on `truelayer-sync` found six errors that had been
sitting there, including `error.message` on an `unknown` in a catch — which was
also returning stack detail to callers, against the error-handling rule in
CLAUDE.md.

Deno is the runtime these actually run on, so it is the right checker:

```bash
deno check supabase/functions/**/*.ts
```

`typecheck:functions` now runs in both CI and the production workflow, so an
Edge Function type error is caught before merge rather than by chance.




#### 7.O What landed in Phase 7

The status board as it read on 10 September 2026, kept as the record of what
was built and in what order.

**7.7 payslips — done.** Storage, capture, native view and browser-side PDF
extraction are all in the tree:

- `finance_payslips` table plus `lines` jsonb (migrations through
  `20260907210000_payslip_lines.sql`)
- `PayslipsSection` on Income: manual capture, tax-year totals, model
  comparison for student loan
- `PayslipImportDialog`: folder import with review-before-write
- `PayslipDetailDialog`: native payslip view with line items
- `payslip-parse.ts` / `payslip-pdf.ts`: pdf.js extraction in the browser, no
  model, tested against real layouts

**AccountsSurface decomposition — done.** Reduced from 2,071 lines down to 21
lines, decomposed into 4 self-contained components in `src/features/finance/components/`
(`BankAccountsSection.tsx`, `DebtsSection.tsx`, `MembershipsSection.tsx`, and
`CreditReportsSection.tsx`), eliminating cascading rerenders across the 17 `useState`
hooks and 7 dialogs.

**7.N loan balances & drift reconcile — done.** Anchored balance projections
stepping forward from verified anchors rather than a floating mutable balance:
- `finance_debt_observations` table (migration `20260907230000_finance_debt_observations.sql`)
- Drift calculation & numerical solver for implied annual interest rate (`calculateDebtDrift`)
- SLC reporting lag handled by bridging statement dates with captured payslip deductions (`reconcileStudentLoanWithPayslips`)
- `rate_periods` and `final_payment` (PCP balloon) stored and wired into projection
- `DebtReconcileDialog` with live drift preview, implied rate, and observation history

**7.M step B multi-bank TrueLayer connections — done.** Multiple distinct banks
can now be connected and synced simultaneously without overwriting:
- `finance_truelayer_connection` gained `provider_id`, `provider_name`,
  `provider_logo_uri`, `consent_expires_at`, `last_synced_at`, and
  `UNIQUE(profile_id, provider_id)` (migration `20260908180000_truelayer_multiple_connections.sql`)
- `truelayer-sync` discovers provider identity via `/data/v1/me`, upserts
  per provider, supports individual disconnect, and loops all active
  connections during `sync_transactions` (deployed to live Supabase)
- `BankAccountsSection` renders individual bank cards with logos, consent
  expiration timers, individual disconnect actions, and "+ Connect Another Bank"

**7.M step D scheduled TrueLayer sync — done.** `truelayer-daily-sync` invokes
the protected Edge Function at 05:00 UTC using a service-role secret read from
Supabase Vault at execution time. The job and its HTTP request both completed
successfully on 2026-09-10; the function refreshes balances, transaction
history and daily snapshots without requiring the browser to be open. Individual
provider failures remain visible in the normal sync result, rather than making
the other connected banks stale.

**7.K effective-dated tax configurations — done.** Rate sets are now versioned
by their first applicable date, with one version per date for each default or
override timeline. Calculations accept an explicit date and select the latest
applicable set, so they cannot accidentally turn a historical calculation into
a calculation using a future Budget. The settings UI makes that date visible
when adding the next rate set.

**Statement import, 7.8 payslip reconciliation, and the standing summary — done.**

- `statement-import.ts` parses CSV, OFX and QFX locally, preserves the
  ledger's sign convention and provides stable per-account identities, giving
  history older than an Open Banking provider returns.
- `finance_payslip_transaction_reconciliations` stores only user-confirmed,
  one-to-one payslip-to-transaction links. Composite foreign keys make a
  cross-profile link impossible; matching is pure, penny-exact and limited to
  a five-day window.
- `change-summary.ts` compares like-for-like calendar month-to-date windows
  over ledger rows. Home renders its actual received, spent, net and biggest
  category movement; there is no generated or model-derived arithmetic.

**7.10 credit-report evidence — done.** Manual score capture can now archive
its source report beside the score in the existing private finance bucket.
Every archive is file-signature checked, never exposed through a public URL,
and displayed only through a short-lived signed URL. No report contents are
sent to a model or treated as data until the user explicitly captures a score.

**Investment holdings and local import — done.** The Investments screen is no
longer populated by demo rows. Current positions are saved as profile-scoped,
RLS-protected records in `finance_investment_holdings` (migration
`20260910074712_finance_investment_holdings.sql`), with an optional link to an
existing Investment account such as a broker or exchange. A composite foreign
key makes a cross-profile account link impossible; its covering index lives in
`20260910122724_investment_holding_account_index.sql`. An investment account's
balance is deliberately described as uninvested cash, so its positions and
cash cannot be counted twice.

The CSV review flow reads Trading 212 activity/holdings and Kraken
Trades/Balances exports locally. It saves only selected, normalised current
positions and buy/sell history (`20260910124547_investment_activity_history.sql`);
the original CSV is discarded when the dialog closes and no broker credential
or raw export reaches Supabase. The importer never invents a price: a missing
or non-GBP cost/valuation stays explicitly unknown (`cost_basis_known` /
`current_price_known`, migration `20260910123738_investment_holding_price_facts.sql`)
and is excluded from value/return figures until the user reviews it. Overlapping
export periods are idempotent through a per-account provider reference.


#### 7.J Done means

Checked against the tree on 2026-09-07 (evening) rather than left as an
aspiration, because a list of conditions nobody measures is not a definition
of done.

| Condition | State |
|---|---|
| `npm run lint` 0/0, `typecheck`, `build` | met — and 379 tests |
| `lib/finance/` pure, no React or Supabase, tested | met |
| Finance is five routed surfaces, not ten `localStorage` tabs | met |
| No `localStorage` key holds financial truth | met |
| Every non-template `finance_*` row carries a `profile_id`, CHECK-enforced | met |
| Zero sub-12px sizes and zero off-scale weights in `features/finance/` | met |
| Finance renders inside `AppShell`, no surface scrolls the document | met |
| `anon` holds no write grant on any finance table | met |
| No financial document readable without `is_admin()` | met — 7.E |
| 7.7: payslips stored, captured, viewable; PDF archived; extraction in-browser | met — `finance_payslips`, `PayslipsSection`, import and detail dialogs |
| `FinancePage.tsx` no longer exists as a single file | met — decomposed: `TaxIncomeSettingsDialog.tsx` extracted, unused components removed, reduced from 2,442 to 865 lines as an AppShell-level routed coordinator |
| No hardcoded hex colour in `features/finance/` | met — 0 remain; all design tokens or semantic HSL |
| No `select('*')` on the finance mount path | met — 17 finance tables use explicit column allowlists; 1 deliberate documented exception on `profiles` to preserve schema compatibility |

All conditions are met.

---

## Part 5 — Verification and defects, 2026-09-12

**Browser smoke test — closed.** The smoke test listed in `STATE.md` was executed
end-to-end against the local Supabase stack on the Demo profile. All four steps
ran; two defects surfaced, below.

1. Home dashboard figures hand-checked against UK tax stack: £6,226 income tax,
   £2,674.40 NI, £1,577.70 Plan 2 student loan, £2,300 pension, take-home
   £33,221.90/yr = £2,768.49/mo. Payslip add/detail dialogs and bank-payment
   confirmation exercised.
2. CSV/OFX import on credit card: 3 rows imported with sign convention correctly
   inverted. Re-import showed "3 duplicates unticked · already in ledger" and
   added nothing.
3. Investments: holding created linked to an account, reloaded, edited, removed.
   Portfolio total equalled that account's cash plus its positions exactly
   (£16,800 = £14,300 cash + £2,500 position).
4. Re-import of Trading 212 CSV: holdings stayed at 1 (25 shares) and activity
   rows stayed at 3. No duplication occurred.

This closes the item "logic that has not been seen is not fully verified" for
the four paths above, and no further. The review-queue keyboard loop was
attempted and is **inconclusive** — the rows carry no `aria-selected`, so
automation cannot read the selection. The budget add-item dialog, the goal
picker, and the sizes and radii the design pass touched were not opened at all.
Nothing here licenses the claim that the section has no layout regressions.

**Defect: composite onConflict index — FIXED, 2026-09-12.**

`src/features/finance/FinanceDataContext.tsx` line ~736 upserted payslip
bank-payment reconciliations with `onConflict: 'payslip_id'`, but migration
`20260910054857_payslip_reconciliation_fk_indexes.sql` had replaced that
single-column unique index with a profile-scoped composite
`(profile_id, payslip_id)`. Every confirm failed with Postgres `42P10` — *there
is no unique or exclusion constraint matching the ON CONFLICT specification*,
which is a reference error, not a duplicate key. Changed to
`onConflict: 'profile_id,payslip_id'`. This was a live bug, not local-only.

The lesson generalises: a migration that replaces a unique index silently breaks
any client upsert naming the old one. Nothing catches it — the conflict target
is a string, the generated types in `src/integrations/supabase/types.ts` carry
constraint names but nothing forces the upsert to agree with them, and the
failure is a runtime 400 behind a toast rather than a build error. Two things
would have caught this one earlier: grepping `onConflict` whenever a migration
touches a unique index (this file had exactly one upsert not on `id`), and
exercising the path in a browser, which is how it was in fact found.

**Seed data defect: student loan rate — FIXED, 2026-09-12.**

`supabase/seed.sql` seeded `student_loan_rates` at `9` (a percent) where
`src/features/finance/finance-calcs.ts` multiplies the rate as a fraction.
Deducting £157,770/yr rendered monthly take-home as −£10,247.53. Changed to
`0.09` and `0.06`. Local seed only — the code contract (fractions) is confirmed
by the test fixture in `src/features/finance/finance-breakdown.test.ts`.

**Transfer detection: propose and confirm, never auto-apply — 2026-09-12.**

Internal transfers — money moving between the owner's own accounts — are detected
by matching amount and date across pairs of transactions. A likely transfer is
proposed in Transactions for the owner to confirm or reject. Confirmed transfers
are stored in `finance_transfer_links`; the joined pair is excluded from Cash
Flow aggregates (income and spending categories).

The decision against auto-apply: an amount and a date agreeing is not proof.
Silently reclassifying real income or expense that happens to match a transfer
pattern is worse than the double-count bug it fixes. A person must choose, and
the UI makes it one click.

The decision to exclude only at aggregates, not the ledger: the rows stay in
`finance_transactions` unchanged. The provider's classification is unchanged.
Reverting a confirmation is undo (delete the link), not a reconciliation. A
second report from a different angle — budget, dashboard — can still see the
rows if written later, which is why exclusion is this filter's job, not the
schema's.

The provider's classification has its own column, `finance_transactions.provider_category`,
which is never backfilled. It is not written yet either: `truelayer-sync` still
files TrueLayer's TRANSFER under 'Wants' and populates nothing, so the column
exists ahead of its writer. It is evidence — what the
bank told us the payment was — not a categorisation. A transaction's own category
(where the owner filed it, or the default) is separate and changeable. Keeping
evidence immutable prevents the question "did the provider or the user categorise
this?" from ever having an ambiguous answer.

**SSRF in redirect: first hop is not all hops — 2026-09-12.**

`supabase/functions/merchant-logo-cache/index.ts` fetches merchant logos from
URLs provided by the BRANDFETCH API. The function checked only the first URL
against an allowlist before following HTTP redirects; a redirect to an internal
IP would reach it anyway. Redirects are now followed with manual steps, and the
allowlist is re-checked on every hop, capped at three. An allowlist verified
once is not verified when the response points elsewhere.

### Phase 7.J — Wealth sections: Student Loan split from Debts (2026-09-23)

**7.J.1 — Student loans belong in their own section.** Income-contingent
repayment and write-off make "paid off %", "debt-free by" and DTI calculations
wrong for student loans when combined with mortgages, car finance and credit
cards. Phase 7 modelled repayment from a fixed interest and minimum payment;
student loans need a salary-linked calculation and a write-off date instead.
Finance › Wealth splits Debts from Student Loan, giving each a separate hero
number and projection, and allowing the dashboard and Plan surface to calculate
net worth and DTI correctly without student loans skewing them.

**7.J.2 — Projections draw from verified anchors only.** The earlier code
interpolated balances between statements using a geometric curve, which was
fiction wherever it was drawn. Phase 7.J stops drawing years before the first
verified balance, because there is no non-invented way to fill them. A debt's
projection runs from its latest known statement; a student loan's runs from the
latest SLC statement plus interest accrued since then, with payslip deductions
replacing modelled ones up to the latest payslip date.

**7.J.3 — Real student loans use actual payslip deductions where known.** The
projection could match the headline balance only if the interest and repayment
calculation came from one run. It does: the simulator runs the loan month by
month using actual student-loan line items from payslips where they exist, and
models the rest from salary and an assumed pay rise. Anywhere payslip data
ends, the model continues seamlessly, and the two halves cannot disagree.

**7.J.4 — Course end date is inferred, not stored.** Repayment begins the April
after the course ends, and write-off counts from that April. Storing the date
would need a migration and a new column. Instead, it is inferred from the
borrowing pattern: Aug–Dec draws ⇒ course ends 30 June next year; Jan–Jul
draws ⇒ 30 June same year. Keeps the schema stable and lets every loan's
inference stand as a testable rule in the code.

**7.J.5 — Published student loan rates are versioned rows, not code constants.**
`finance_student_loan_rates` is keyed by effective date, the same shape as
`finance_tax_configs`. A year's SLC rate update is one INSERT, not a code
release. The app falls back gracefully if the row is not yet applied (reads are
unoptimistic; rates assume sensible defaults until a table query returns the
actual rows). New rows may be added retroactively — the engine re-runs interest
calculations when a loan's balance is recorded with an earlier date than the
latest rate row.

**7.J.6 — Interest rate is derived, not entered.** The student loan shows which
published rate applies to its balance. Storing one is history; the engine
derives it. Changing SLC rates changes every loan's displayed rate without
edits, and the feature survives `finance_student_loan_rates` being empty while
deploying. A student loan's stored interest rate is used for the projection when
no published row covers it; a one-click save updates the stored rate when the
derivation changes.

**7.J.7 — Interest in an anchor month is pro-rated.** When a balance is recorded
on the 15th, the interest charge for that month runs from the 15th only, not
from the 1st. The engine calculates the number of days after the recorded date,
applies the daily rate to that period, and adds it to that month's interest.
This keeps interest accrual aligned to reality: if a balance is known on a
specific date, what happened before it is not the engine's business.

**7.J.8 — SLC's billing timing is modelled exactly — 2026-09-23.** The owner
reconciles the app against SLC's own statements, so the model must reflect SLC's
timing rather than accruing the full income-linked rate as it accrues: Plan 2
interest charges at the annual RPI rate during the tax year, and the income-linked
portion accrues monthly as a pending top-up, landing at a fixed lag after the tax
year ends (default 6 months, matching typical HMRC confirmation timing, editable
as the owner sees SLC's own landing dates). The headline figure shows what SLC
should display at the end of this month, plus the pending top-up and roughly when
it lands.

**7.J.9 — A tax year's income, not current salary, sets its Plan 2 rate.** Each
year's Plan 2 threshold is compared against the *prior* tax year's actual income
to set repayment *this* year. The engine derives annual income from payslips
(stored in full for complete past years, scaled for partial past years, this
year's pay so far plus current salary projected to year end for the current year)
and surfaces it under "Income by tax year" so reconciliation is legible.

**7.J.10 — Published rate history seeded from gov.uk announcements.** Rather
than hardcoding rates in code or requiring a migration for each SLC update, the
`finance_student_loan_rates` table captures each published change — one row per
effective date, with RPI, cap, Plan 2 threshold, Plan 2 full-rate income and
Bank Rate — sourced from gov.uk/guidance/how-interest-is-calculated-plan-2 and
cross-checked against the owner's statement. Rows are matched at month end so a
6 April threshold change applies from April. Historical rows seeded 6 April 2020
through 1 September 2026 (24 rows); new rates are added as SLC publishes them.
A published rates editor appears in the Student Loan assumptions panel, with
add/delete for rows and a notice when no row covers today — the yearly update
step that happens each April.

### 8.L Transfer detection — pairing, dismissal, and evidence (2026-09-24)

**Binding multiple profiles by amount, not by date window.** The initial plan
grouped likely transfers in a date window (same day or day before/after) and
paired the largest unmatched amounts. This could hide unconfirmed transfers that
sat unsquared for months. Instead, transfer detection now builds an index of
inflows keyed by amount in pence, so any two transactions matching that amount —
regardless of date — are proposed as a pair. The cost is roughly linear (one hash
lookup per outflow) while keeping the whole history in scope. Confirmed pairs are
removed from the pool before one-to-one assignment, so dismissing a link does not
prevent a transaction from pairing with another match.

**Dismissed transfers are stored, not filtered after the fact.** Initial design
proposed storing only confirmed links and deriving dismissals by exclusion: rows
that matched but were not linked. This forced every consumer to remember the
exclusion rule and apply it independently, a fragile pattern. Instead, dismissed
pairs live in their own `finance_transfer_dismissals` table alongside links,
scoped to `(profile_id, outflow, inflow)` — the pair itself, not the individual
transaction — with a `reason` column for notes. The table itself enforces the
uniqueness that matters: a dismissed pair cannot be re-proposed without undoing
the dismissal. RLS grants SELECT/INSERT/UPDATE/DELETE to `is_admin()` only;
dismissals are profile-scoped via foreign keys.

**A failed transfer-links read clears stale data and flags the figures.** When a
profile is switched, the cached links for the previous profile may belong to a
different set of accounts entirely. Stale links silently exclude amounts from
Cash Flow and spending, invisible to the reader until they notice the figures
changed. Now: a failed fetch clears the cache (no stale data), sets a flag
`transferLinksFailed`, and the Cash Flow header and Possible Transfers card
render a red alert line saying totals include money moved between own accounts
until links load. Stale exclusions are impossible; missing exclusions are visible.

### 8.M Bank sync history — logging proof and run visibility (2026-09-24)

**Sync proof is a row, not pg_cron's job_run_details.** The nightly bank sync
runs on a pg_cron schedule at 05:00 UTC, calling an HTTP endpoint that queues
the sync work. PostgreSQL's `pg_cron.job_run_details` records when the call was
queued, not when the work completed — a "succeeded" status means the HTTP
request succeeded, not that transactions arrived or balances synced. Without a
row written by the function itself, there is no way to detect a timeout, a crash,
or a queued-but-never-completed run. The new `finance_sync_log` table records
one row per sync run (triggered or manual), with status (success/partial/error),
banks synced, transaction counts, duration, and per-bank outcome. A night with
no row means the scheduled run was missed.

**Sync history is visible on the client.** A popover on the Transactions tab
toolbar and beside "Sync All Banks" in Wealth → Accounts shows run history
(Nightly / Manual / Missed), each bank's last sync and consent expiry within 14
days, the next nightly run time, and a manual sync trigger. A red dot on the
trigger marks the newest run or newest nightly run when it is not a success. The
frontend reads the history once on mount and clears the params; it does not poll.
The `formatRelativeTime` function, shared with Watchlist, renders relative times.

### 7.L Guidance alerts and credit limits (2026-09-24)

**Guidance reuses the alerts engine, not a separate module.** Statements like
"you are carrying £2,400 at 24.9% while £3,000 sits in a current account" are
arithmetic over rows already read (`lib/finance/credit.ts`, `lib/finance/debt.ts`).
The alerts engine (`src/lib/finance/alerts.ts`, phrased in `components/AlertList.tsx`,
shown in Home's alert list) is where decisions live as data: `costly_debt_beside_cash`
and `credit_utilisation_high` are typed alerts keyed by the data they need. One
derived, never-stored list. Same pure/deterministic stance as the ledger.

**10% APR is a named constant, not a Bank Rate comparison.** No account interest
rates (AER) are stored, and `finance_student_loan_rates.bank_rate_percent` is NULL
in every seeded row. The threshold sits well above Bank Rate's 2023 peak of 5.25%
and stands in for what cash earns. Storing AER would let the rule compare debt
against actual cash rates — left open for a future migration.

**Spare cash measured against the emergency-fund goal target, not all cash.**
With no target the rule is silent rather than treating all account balances as spare.
Credit unions and home-saver accounts (typical savings buckets) are left out because
they have no balance row; the current+savings account sum is the reachable spare cash.

**Student loans and mortgages excluded.** Income-contingent forgiveness carries
writeoff dates and caps that early repayment would foreclose — different question
than "this debt is costing interest I can afford to stop". APR-based guidance is
for debt where paying early is always right.

**Utilisation compares the rounded displayed percent.** The percent shown and the
reason it fired never disagree. Unknown limits are left out entirely (not treated as
zero), so a card's utilisation cannot be calculated when the limit is not known.

**Credit limit storage.** New nullable column `finance_bank_accounts.credit_limit`
(CHECK ≥ 0; migration `20260924130000`); field on add/edit account forms for credit cards.
Blank means unknown, not £0. Account view shows "Credit limit" or "Not known". TrueLayer
sync upserts rows in homogeneous batches (all with limit, all without limit) so the union
operation does not NULL a hand-entered limit on a row without one in the same batch.
Sync now writes the card's limit from TrueLayer's `credit_limit` when returned.

**Wording is figures only, never instruction.** FCA framing: alert list provides
information, not advice. "Debt at 10% APR / Spare cash £3,000 / Coverable £2,400 /
About one year's interest £240/yr" names facts. No recommendation, no redirect toward
a product.

### 8.H Finance transfer detection — extend and complete (2026-09-24)

**One hook owns "which rows count as spending/income":** `useSpendingLedger()`
filters confirmed transfers and supplies Home's month summary, Budget's spending
history and Cash Flow. Before, only Cash Flow excluded transfers, so the same
month showed two spending totals depending on the page — Home showed one figure,
Budget showed another. Transaction lists keep every row; the filter applies to
figures only.

**One-sided transfers use a separate verdict table, not nullable legs or a column
on transactions.** A one-sided transfer is a bank or name-identified row with no
matching payment in another tracked account. They are stored in `finance_transfer_single_legs`
as a separate decision table `(profile_id, transaction_id, verdict)`, where verdict
is `internal` (the owner's own account), `external` (real spending/income), or NULL
(undecided). This keeps `finance_transfer_links` strictly pairs, and confirmations
stay beside the ledger rather than splitting into separate storage. The same stance
as payslip reconciliations and dismissals: decisions live in a separate table, keyed
by the transaction itself.

**Only direct evidence proposes a one-sided transfer.** The bank's own `transfer`
label (written to `provider_category` by TrueLayer) or a transfer-like pattern in
the transaction name are the only signals. The "Savings" budget category does not
count — it says how the owner labelled spending, not where the money went. No silent
categorisation happens; every one-sided transfer waits for an owner verdict before
it affects figures.

**Bank transfers are filed as "Transfers", not the Wants fallback.** TrueLayer
returns `provider_category = "TRANSFER"` for rows the bank itself calls a transfer.
Instead of mapping this to `Wants` as before, the sync now files it as a row with
`category = "Transfers"` (a user-facing label, not a verdict). Transfer detection
still runs and proposes confirmation; the label is a signal from the bank, not a
final answer.

**The sync keeps an existing row's category.** Previous syncs re-mapped every row's
category from the bank's `provider_category` on every run. This meant a re-categorisation
made inside the 7-day overlap window that the next sync re-reads would be silently
overwritten. Now: on insert, `provider_category` maps to `category`; on update, the
category stays unchanged. Re-mapping happens only if the owner re-categorises by hand.

### 8.H Finance — Cash Flow rebuilt on tested ledger engine (2026-09-24)

**Cash Flow reports the ledger only.** It previously added every recurring bill due in a
month on top of spending, which double-counted any bill paid from a synced account.
To forecast spending including unpaid bills, Recurrings is the right surface. Cash Flow
shows what actually moved.

**No payroll invention.** A month without income rows showed an estimated salary from
tax settings. Removed: placeholder figures from the original template (`net2025 ||
8754.61` and raw literals) read as the owner's numbers, fake account digits ('3860'
and '8901'), and fixed hard-coded rows for 2025 and 2026. Year rows are now derived
from the chosen period.

**The Sankey reads the same months as the headline.** `summariseCashFlow` and
`cashFlowSankey` share `monthlyCashFlow`, so the two cannot disagree on income,
spending or period totals. recharts' Sankey with `iterations={0}` and `sort={false}`
is deterministic, already a dependency, and cheaper to deploy than `d3-sankey`.

**"Other" nodes always last; the hub names the larger side.** Recharts sizes nodes
per their flow, so a smaller source or sink always occupies less space. Naming the
hub for the major direction — "Spending" when outflows exceed inflows — ensures
it never labels a figure bigger than income as income. "From balances" uses hatching
(plus red) because the project's positive/destructive tokens fall below colour-blind
separation in dark mode (deutan ΔE 5.3), a problem per-chart tokens do not fix.

**Drawers list each year with its monthly average.** When a period spans 2024 and
2025, users see both years' totals and monthly figures separately, not a blended
average.

---

### Phase 8 — Transactions performance and sync

**Transactions list pages at 100 rows.** The owner's page with 1,000 transactions rendered 18,656 DOM nodes, and clicking the sync button triggered a 963ms long task before the popover opened. The restyle/relayout cost of adding the sync popover on top exceeded 1,000ms total. The popover itself opens in ~20ms, so the bottleneck is DOM size. Paging draws 100 rows at a time with "Show 100 more". The data set — rows matched by filters and search — stays unified so filters, select-all and the review queue see every transaction; only the rendered list is paged. The selected row is always drawn so keyboard navigation and deep links from Home remain unaffected.

**Sync bug: `annual_fee: 0` was written every run.** The original sync sent all columns including `annual_fee`, so a row synced from the bank arrived with `annual_fee: 0`. That overwrote the owner's manually entered value. The fix omits `annual_fee` from every synced row — Postgres defaults it to 0 on insert, and the upsert preserves the owner's value on update, the same reasoning as `credit_limit`. The owner then chose that the sync sets `name`, `emoji` and `color` only when it first creates an account. The first attempt omitted them for existing accounts, and the nightly run of 2026-09-25 failed on every account: an upsert is an INSERT first, and Postgres checks NOT NULL on the proposed row before it finds the conflict, so a row without `name` fails even when it exists. The fix sends each existing account's stored values back. Omitting a column is safe only where it is nullable or has a default (`annual_fee`, `credit_limit`); a NOT NULL column with no default must be on every row. `_shared/upsert-batches.ts` records the rule.

### Finance — Provider field, save safety, defaults cleanup (2026-09-27)

**Budget item and recurring bill IDs are profile-scoped at load.** Every profile can own a row with `id = "home"` (a code-default category or preset). When a profile inherits a merged code default or shared `is_default` row, it gets a synthetic scope-wide id (`<id>__<profileId>`) at load, returned to the API as the scoped id, and resolved back to its original id before save. Links between tables (item.category_id, recurring_bill.category_id) follow the scoped id, not the original. Why: in `BudgetSurface.tsx` the owner's category name is "home"; Demo's default category is also "home". Using the owner's row's id (stored code-default id) as the key would move Demo's rows to the owner's profile on save. Composite keys are ruled out: default categories have `profile_id = null`, and item FK references category.id alone. Scope IDs are a runtime load-time projection, not stored.

**The immutability trigger prevents profile takeover after load.** A `BEFORE UPDATE` trigger on budget categories, items and bills blocks any attempt to change `profile_id`, `is_default` or `is_template` for existing rows. Why: a row's profile ownership and default/template status are immutable once created. An UPDATE that rewrites these columns would corrupt the ledger silently (e.g., moving an item from owner to Demo). The trigger is defensive; the client encodes the immutability rule already.

**Collections whose load failed refuse saves.** A collection loaded from the server into `FinanceDataContext` is marked incomplete if a query fails, or before the first successful load, or while a newly selected profile is loading. When a user opens a dialog to add/edit items, `saveFinanceData` checks completeness and refuses with a "Not saved" message rather than overwriting the stored collection with incomplete data. Why: Finance's code defaults are generated at load, not stored in the database. An item load failure leaves the collection without any items, and the next save would delete every item ever created. Refusing saves until the load succeeds prevents silent data loss.

**Reset to defaults clears only the current profile's ledger tables.** When an admin clicks reset, the code deletes rows from `finance_budget_categories`, `finance_budget_items`, `finance_recurring_bills` scoped to `profile_id = <current>`, and refills them from `DEFAULT_CATEGORY_TEMPLATES` and generated defaults. Reference tables (`finance_recurring_templates`, `finance_budget_presets`) are unchanged; shared `is_default` rows in the three ledger tables are untouched because they have `profile_id = null` and the filter misses them. Why: a profile's reset is a local operation, not a cascade.

**Shared templates are backed up to a locked table; existing names are not split.** The `finance_seed_backup` table snapshots the 47 shared `is_default` rows (15 recurring templates + 32 budget items) before the cleanup migration runs. This table is Postgres-only, has RLS enabled, holds no policies, and is granted no access to any role (anon or authenticated). Why: the repository is public, so a git history cannot hide sensitive data; a database table with no read policies and no exports is the safer archive. Template and budget-item names that include provider information (e.g., "Streaming (Netflix)") are not split into the new `provider` column because transactions are matched to budget items by name, and splitting would orphan the existing categorisation. The `provider` field is separate, for future enhancement.

Migrations `20260927192000` and `20260927192100` implement the cleanup and trigger; both were applied live on 2026-09-28 and checked on 2026-09-29.

### Finance — Settings uniqueness, Reset scope, upsert pattern (2026-09-27, round 3)

**Settings rows are chosen by latest updated_at, with profile uniqueness enforced by migration 192200.** The save bug occurred because the lookup query had no profile_id filter and `.maybeSingle()` returned an error when two or more rows existed (the error was silently ignored). The load took the first row of an unordered query. The fix uses `latestOwnRow` — selecting by `profile_id`, `updated_at DESC`, then `id DESC` to break ties — for both load and save. A unique index `(profile_id) WHERE NOT is_default` on `finance_settings` is added by migration 192200, executed after the client ships. Why the order matters: under the old client, an unchecked insert on the new unique index fails silently; under the new client, the scoped lookup finds the row and save becomes an update. The lookup pattern works before and after the index exists, so the client can ship first.

**Reset to defaults is scoped to what its dialog edits.** The Tax & Income settings dialog edits the settings record and the holiday table for the current profile. Reset clears both for that profile only, and also clears the shared reference tables (tax configurations, recurring templates, credit bureaus, holiday defaults, budget presets) used as defaults for dropdowns and presets. It now asks for confirmation. It does not touch accounts, transactions, budget categories/items, bills or goals. Why: a profile's reset of its own settings and holidays is local; shared defaults are configuration, not ledger. The prior description ("clears ledger tables") was wider than the actual scope.

**All save methods now upsert-then-prune.** Where saves previously delete-then-insert for reference tables, all collections now match the pattern: upsert every row (errors thrown), then prune only rows that are no longer in the local set. Why: upsert-first prevents a transient failure during a save from deleting data (if only deletes succeed before the insert fails, the prune has already run and the data is lost). Prune-after also matches the pattern for collections with code-generated defaults (`BudgetSurface`, `TaxIncomeSettingsDialog`), which must preserve defaults even if the user deletes them locally.

### Finance — Transaction and bank account saves are row-level (2026-09-28)

**Transactions and bank accounts are never saved as whole collections.** The bank sync (`truelayer-sync`) writes both tables too: it upserts transactions and advances its cursors past them, updates balances and credit limits every run, and adds account rows when a bank is connected. A list on screen can therefore predate rows the server gained or changed. The old save upserted the list and pruned every row of the profile not in it, so a tab loaded before a sync deleted the synced rows on its next save; the accounts save also rewrote every balance from the tab's copy on any membership or credit-score edit.

A save now sends only rows an edit replaced (edits copy the row they change; untouched rows keep the object the load produced — `rowsToWrite`), and for rows already stored only the columns the edit changed, by id and profile_id (`planRowWrites`). New rows are plain inserts; rows owned by another profile or shared are never written. There is no delete in the save path: the delete buttons send deletes by id (`deleteFinanceRows`, chunked, profile-scoped). Saves and deletes of one collection are queued one after another, and a save is refused when requested, not when its turn comes, if the profile's rows are not yet on screen.

Rejected: diffing the list against a fingerprint map of stored rows. A same-profile refresh replaced the map, so a list built before the refresh read as "missing" the synced rows and deleted them, and read the sync's column changes as edits and reverted them.

Left open: memberships, debts, credit scores and goals are still saved whole (no server-side writer); the row-scope trigger (`20260927192100`) covers only budget categories, items and bills.

### Shared default rows — copy per profile, plus DB trigger backstop — 2026-09-30

**Goals, goal contributions, memberships, debts, credit scores and holidays
are copied per profile on first save.**

Each shared default row carries `profile_id` NULL and `is_default` true in the
database. When an admin user edits one and saves, the save code finds or creates
a profile-scoped copy (same data, NULL → `profile_id`, is_default: true → false)
and saves edits to that copy instead. The database trigger (`finance_keep_row_scope`)
also enforces the invariant: an insert with `(is_default AND profile_id IS NULL)
OR (NOT is_default AND profile_id IS NOT NULL)` is kept; anything violating the
invariant is rejected.

**Transactions and bank accounts deliberately refuse edits to shared rows.**
Five other tables have foreign keys to bank accounts by id, and copying would
orphan the links. Shared bank rows stay read-only in the UI (latent today, no
profile reads shared rows in these tables). If they need materialisation, it is
a separate decision with a separate reason.

### Whole-collection saves replaced by row-level saves — 2026-09-30

**Goals, goal contributions, memberships, debts, credit scores and holidays are
saved row by row.**

Every save previously deleted the whole collection and re-inserted it. A sync
running in parallel would write new rows; if a page was stale and loaded rows at
time A but saved at time B (after sync had run), the save would delete the
sync's rows. A row-level save deletes only rows that were in the list the save
is built from, updates only rows the user edited, inserts only new rows the user
added. Deletes are skipped if a sync has happened since the list was loaded.
This means a list two loads stale no longer undoes a sync, and a list loaded
before a sync runs through its entirety no longer sees its rows deleted after
the sync completes. Closure: applied 2026-09-30 with fixes to shared default
copy logic, stored row tracking, and deadline deadlock on save refusal.

**Correction to an earlier entry (2026-09-27):** The `finance_seed_backup`
table, taken as a locked backup before cleanup, held 79 shared `is_default` rows,
not 47: 5 categories, 32 budget items, 30 recurring templates, 12 settings rows.
The earlier entry understated the backup size.

### Payslip matching window — calendar month plus five-day grace — 2026-10-06

**`findPayslipTransactionCandidates` now accepts exact-amount incoming payments
from the payslip's calendar month or within five days either side.**

The ±5-day window originally matched most payslips. December early pay broke the
pattern: an employer can pay a payslip dated the end of December before
Christmas, more than a week early. The calendar month window captures the rule that employers
generally pay within their own month, with the five-day grace allowing for
month boundaries. Closure: `findPayslipTransactionCandidates` in
`src/lib/finance/payslip-reconciliation.ts`.

### Recurring suggestions require human review — 2026-10-07

Repeated bank payments establish a pattern, not an ongoing commitment. Detection therefore runs deterministically over merchant/account groups and proposes candidates for review; only the user confirms active status and the last-paid date. The latest ledger evidence remains separate from that confirmation, and inactive or dismissed entries remain restorable without contributing to recurring totals. Recurring CRUD and paid checks no longer debit or credit bank balances: the ledger already records those movements. This closes the distinction between evidence, a reviewed commitment and an actual bank payment. Implementation is local and uncommitted; migration `20261006220926_finance_recurring_review.sql` is written but unapplied, and live persistence remains unverified.

### Bills calendar and balance forecast share one schedule — 2026-10-09

**The decisions:** the forecast starts from checking accounts only, lists overdue
unconfirmed bills rather than subtracting them, and lets one bank payment settle
exactly one due date, whatever range is on screen.

Checking accounts only, because bills and pay move through them. A savings or
card balance would need a transfer or a repayment the forecast does not model,
so bills paid from another account are listed, not counted.

An overdue bill that is not confirmed is usually a payment the app could not
match, not a missed one. The money has probably already left the balance, so
subtracting the bill again would count it twice.

A payment settles the one due date whose window holds it. The window opens up to
seven days before that date (three for a weekly bill) and closes where the next
one's opens. The rule depends only on the bill, its coverage and the payment,
never on the range shown, so the calendar and the forecast agree. Known limit: a
payment for a missed date that lands within a week of the next date reads as the
next date paid early, so the missed date shows as not confirmed. Settling the
older date instead would double-count every bill debited a day early while the
previous period is unticked, which is the common case.

Pay counts as landed if a non-transfer credit of at least half a payday's share
reached a checking account from five days before the coming payday up to today.
This errs low: weekly pay arriving two or more days late can leave one pay out
of the forecast, but a pay is never counted twice.

Next-payday details now come from `nextPayday` and `paydaysBetween` in
`lib/finance/payday.ts`, the same functions the forecast uses, so the two cannot
disagree about a payday. `calculateActualPayday` is deleted.

Closure: `src/lib/finance/bill-schedule.ts`, `balance-forecast.ts`, `payday.ts`;
`src/features/finance/finance-calcs.ts`.

### Recurring Paid follows the covered period; early payment is explicit — 2026-10-10

**The decisions:** for monthly, quarterly and annual bills, the period a payment
covers is the single source of truth for Paid. The stored tick can only hide Paid,
never show it: a row is shown Paid when the tick is on and the covered period
includes today's.

- **The old trust-the-tick rule is gone.** A bill with a ticked row and no payment
  date used to show Paid every month. Five live bills were in that state (Rent,
  Gym Membership and Octopus Energy on the owner's profile, two on Demo). They now
  show Unpaid until ticked once, because a tick alone cannot say which period it paid.
- **A tick never gives early credit; only the explicit early button does.** A tick
  covers the period containing today. Early credit through a tick could only come
  from an inconsistent untick state, and it would claim a payment that was not made.
  The "Paid {date} early" button appears from seven days before the next due date,
  and only while the current period is covered.
- **An untick hands back exactly one period, counted from coverage** rather than
  from the stored field alone, so rows confirmed before `paid_for_due_date` existed
  hand back the same way. Unticking an early payment leaves the current period Paid.
- **Edits map coverage, they do not re-derive it from the tick.** A due-day or month
  change maps the covered period as it is onto the new schedule. A last-paid date
  correction earns against the coverage before that payment, decided by whether the
  coverage includes the old payment (judged from stored dates), not by the shown
  tick, which changes as periods roll over. A frequency change moves the payment back
  one period when the new period is longer or the old coverage did not include its
  payment, so a monthly payment never becomes a whole annual period and an untick
  never comes back.
- **Only lists that grow over time are paged.** A read capped at 1,000 rows returns
  a shorter list with no error, so transfers and matches would miscount silently.
  Paged now, through `selectAllPages`: transfer links, transfer dismissals,
  one-sided transfers, transfers between profiles, payslips and their bank matches,
  net-worth snapshots, goal contributions, investment activity and debt observations.
  Settings-sized lists stay single reads. This supersedes the 2026-10-06 note in
  pagination (P-6) that the other finance reads were under 300 rows.

**Known limits:** a weekly untick leaves coverage at `lastPaidDate`, so the calendar
can still show that week paid (no weekly bills are live). Changing frequency on a
bill marked unpaid leaves it Unpaid.

Closure: `src/lib/finance/recurring-detection.ts` (`tickRecurring`, `untickRecurring`,
`payRecurringEarly`, `coverageAfterEdit`, `isRecurringPaidForPeriod`);
`src/features/finance/FinancePage.tsx`, `FinanceDataContext.tsx`, `tabs/RecurringsTab.tsx`;
`src/integrations/supabase/select-all-pages.ts`. Reviewed by Opus in three passes, all
findings fixed. Not checked signed in in a browser, and not deployed.

### Merchant-logo index and bucket listing are admin-only — 2026-10-24

**The index of cached merchant logos, and the listing of the `merchant-logos` bucket, are readable by the administrator only.** `merchant-logo-cache` resolves only brands found in the owner's transactions, so the index's slugs and `resolved_at` said which brands the owner pays and roughly when each first appeared, and the bucket listing named the same slugs. Both were readable by anyone holding the publishable key.

The fix is `20261024140000`. The public read policy on `finance_merchant_logos` is dropped; the remaining admin policy has no `FOR` clause, so it covers SELECT too, and only the administrator passes it. anon's privileges on the table are revoked, because TRUNCATE is not filtered by RLS and the grant is the only guard against it. The bucket's public list policy is replaced by an admin-only read, created before the old one is dropped so the bucket is never without one.

Logo images stay public. The app loads them through public URLs, and the public object route does not consult `storage.objects` policies (per the migration header, which records that check on the local storage API). Authenticated and service_role keep their grants on the index; `authenticated`'s wider grants are the separate decision in the table-grants entry above, applied by `20261024150000`.

Applied to hosted on 2026-10-24. Not yet confirmed live: that a logo image loads over HTTP after the change, which is an owner check. Still open, in REHAUL_PLAN.md: the public object route answers "exists" or "no such key" for a guessed `<slug>.<ext>`, and the candidate slugs ship in the client bundle, so a guessed brand can still be confirmed. Closing that needs unguessable keys or a private bucket with signed URLs, which is an owner decision.

### Malformed student-loan draws are excluded from projections — 2026-10-25

The simulator and course-end inference exclude draws with invalid calendar dates
or non-finite amounts before selecting dates or performing arithmetic. A malformed
row therefore cannot turn the whole projection into Invalid Date and £NaN; valid
rows still produce a projection instead of the entire calculation being refused.
Finite negative and zero draws remain valid: this is a validity check, not the
positive-borrowing rule used by the Borrowed card. Consolidating the card, Edit
field and saved original amount remains open in REHAUL_PLAN.md.

The guard is local and uncommitted. Thirteen regression cases cover it; the full
1,347-test suite passes, and 967 finance tests pass in both Europe/London and
America/Los_Angeles on 2026-10-25. No new live verification was performed.

### Logo names, the debt key, per-row saves, and the visitor's rate-limit key — 2026-10-25

Three owner decisions and one finding, all settled on 2026-10-25. The logo item is mitigated in code and in the index, and stays open until the owner deletes the old objects.

**Merchant logos get random object names, not a private bucket.** The bucket is public and a logo's object name was its brand slug, so `aldi.webp` confirmed a guess about where the owner shops. The slugs also ship in the client bundle, which made the guesses cheap. Two fixes were open: a private bucket with signed URLs, or unguessable names. Random names were chosen. Signed URLs are minted per logo on each render, which costs a request for every row and stops the browser caching an image under a stable URL. Random names keep the public route, its caching and its speed, and the admin-only index (`20261024140000`) is the only map from brand to file. `merchant-logo-cache` v15 writes `<uuid>.<ext>` and claims an index row only while it records no file, misses included. It removes its own upload only after a confirmed lost race or a read-back, so overlapping runs cannot orphan an object or null another run's path. The 41 logos were copied to random names and the index repointed: 41 rows, no guessable path, and all 41 new URLs return 200 `image/webp`. The 41 brand-named originals stay public until the owner deletes them, and CDN copies can outlive that deletion by up to a week (`cacheControl` 604800), so the item is mitigated, not closed.

**`finance_debt_observations` is keyed on the profile's own debt.** The key was `debt_id` alone, so an observation carrying one profile's `profile_id` could name another profile's debt, or a shared default. The rule for `finance_*` rows is that a key crossing profiles is made impossible by the database, as the payslip and transfer links already are, not left to the app picking the right `profile_id`. Migration `20261025090000` makes the key `(profile_id, debt_id)` → `finance_debts (profile_id, id) ON DELETE CASCADE`. The cost is that an observation against a shared default debt is now refused, and that was accepted: `addDebtObservation` saves a profile's own copy of a default debt before it writes a reading, so the write path does not depend on the old behaviour. Hosted had no default debts, one observation and no mismatches, and the observation survives. A fresh local reset showed a matching pair accepted, a cross-profile pair refused, a debt delete cascading to its readings, and a re-run as a no-op. The two indexes the key made redundant were dropped; the migration refuses to run unless a covering index remains.

**Per-row saves stay as they are.** Saves already group rows that share one change, so 1,000 rows with one patch are about 10 requests. The slow case is 1,000 distinct edits, one request each: about 6 s locally, unmeasured on hosted. No screen makes that many distinct edits, and a different save design would change the save order and profile scoping, which is where the save-safety items in REHAUL_PLAN.md sit. Revisit only if a real flow proves slow.

**The `tmdb-proxy` rate limit keys on the visitor, not on a gateway node.** It keyed on the last `X-Forwarded-For` entry, which is a Supabase gateway node. Three probes from one machine within a minute hit three different keys, so the limit did not hold for one visitor. Cloudflare sets `cf-connecting-ip` to the visitor's address and refuses a request that supplies its own (a probe that did got 403 at the edge). `_shared/client-address.ts` reads that header, shape-checks it, and falls back to a forwarded hop only when it is missing. An IPv6 visitor is keyed on its /64, since a client holds the whole block and can pick a new address per request. Live after `tmdb-proxy` v13, three probes from one machine gave one key with three hits. That probe was IPv4; the IPv6 grouping is covered by a unit test only. `truelayer-sync` uses the same helper for `X-PSU-IP`, falling back to the first forwarded hop, which is the visitor unless the caller set the header itself. Its `verify_jwt` setting is unchanged.

Status: the migration is applied to hosted with `supabase db push`, after a dry run that listed only `20261025090000`. Code on `main` is `8e8c4c19`, deployed to Pages by run 40202391722. Edge functions on hosted: `tmdb-proxy` v13, `truelayer-sync` v48, `merchant-logo-cache` v15. The reviewer (Opus) ran three passes and every finding was fixed; the last small fixes were not re-reviewed. Not checked live: any write (uploads, saved links, Paid ticks) and the IPv6 path.

### Tax & Income uses the Tax Calculator's engine — one implementation of tax law — 2026-10-27

**The decision:** Tax & Income works out income tax, National Insurance and student loan repayments with `calculateUkTax` in `lib/finance/uk-tax-calculator.ts`, the engine the Tax Calculator already ran. `calculateFinance` no longer reads `finance_tax_configs` for those figures, so 7.K's rate set chosen by date decides no Tax & Income figure. The Student Loan section still picks its threshold that way. The engine carries 2026/27 rules only.

The two pages had drifted apart. Tax & Income ignored the region, so a Scottish profile was taxed on the rUK bands. It took a relief-at-source pension from pay in full, with no 20% relief and no widening of the bands; the Calculator did both. For the same salary the two pages reported different take-home, and the difference was in the rules, not the display. Fixing it on one page meant copying the rules to the other and keeping two copies in step. One function removes the second copy.

Three inputs were settled on the way. The settings pension percentage is read as the gross contribution, which is what the Calculator already read it as; under relief at source the amount from pay is 80% of that. The settings personal allowance is the base allowance, 0 included, so a BR or 0T code is taxed as entered rather than replaced by £12,570. The taper applies to whatever base is stated. A missing allowance still means the statutory £12,570.

**The trade-off is that the rules live in code, not rows.** A new tax year now means editing the engine and shipping it, where a row could have carried the new bands without a release. The cost is accepted because a single function with one set of rules is easier to check than rows that two pages read differently. The rows are not fully retired: student-loan thresholds and rates still come from `finance_tax_configs` for the Student Loan section and the debt form, and Settings still edits income tax and NI bands: the income tax bands feed nothing, and the NI bands feed only the note on the NI row. The Tax Calculator does not yet read the tax-code allowance. These are open in REHAUL_PLAN.md 8.H, and the table is not dropped until the student-loan thresholds have a home.

Closure: `src/lib/finance/uk-tax-calculator.ts`, `src/features/finance/finance-calcs.ts`, `src/features/finance/FinanceDataContext.tsx`. Status: in the working tree on `claude/finance-calculator-followups`, not committed, not deployed.

### Benefit-in-kind tax is worked out, and cash items are taxed as pay — 2026-10-27

**The decision:** each package item is Cash or Benefit in kind. A benefit's tax is the extra income tax its value causes: the engine's answer with the benefit counted, less its answer without. It comes off take-home, unless the tax code's allowance is below £12,570, when the tax is shown as collected through the code and not taken again. A cash item is paid through payroll, so it shows its own income tax, National Insurance and student loan, and its after-tax value, and it stays out of salary take-home. The typed "tax taken off" field and the 20/40/45% helpers are gone. An item saved with no kind reads as Benefit in kind.

A typed figure was the wrong quantity. Whatever the owner typed ignored the allowance, the £100,000 taper and the Scottish bands, so the helpers were wrong for anyone off the plain basic-rate path. A typed figure could also be counted twice. Under a reduced code, such as 1107L, the allowance already carries the benefit's tax, and subtracting the typed amount from take-home taxed the same benefit again. Taking the tax from the engine, and only when the code does not already collect it, follows how HMRC collects it.

A cash item lowered take-home by its tax while its value never reached the page: a bonus was taxed but not added. Now the tax on a cash item is the extra tax that the salary plus the item causes, so a bonus that crosses the higher-rate threshold is taxed partly at 20% and partly at 40%. The item shows its own net figure beside the salary, and the salary and take-home figures do not include it.

The trade-off is that the tax moves with the salary, region and code, and there is no typed figure to override it. A wrong code gives a wrong benefit tax, as it already gives a wrong income tax. The legacy `annualTaxCost` field stays on stored rows so they still type-check and round-trip. No calculation reads it.

Closure: `src/lib/finance/uk-tax-calculator.ts` (`ukBenefitInKindTax`, `ukCashAfterTax`), `src/features/finance/finance-calcs.ts`, `src/features/finance/finance-narrow.ts`, `src/features/finance/finance-types.ts`, `src/features/finance/surfaces/TaxIncomeSurface.tsx`. Status: in the working tree on `claude/finance-calculator-followups`, not committed, not deployed.

### Student loan — repayments follow current pay, and a top-up's landing month is decided — 2026-11-03

**Repayments are modelled on current pay, not the tax year's income.** Payroll works out each deduction on that pay period's pay. Taking the deduction from the tax year's income let an earlier low-paid month lower every later deduction, which payroll does not do. The year's income still sets that year's Plan 2 interest rate, because SLC sets the rate from it.

**A top-up that lands in a reading's own month is inside SLC's figure.** The reading already carries it, so recording borrowing does not count it twice. The prior tax year's top-up is seeded when it lands after the reading.

Closure: `src/lib/finance/student-loan.ts` (`simulateStudentLoan`, `incomeByTaxYear`) and `src/lib/finance/student-loan-check.ts`. Status: working tree, uncommitted, not deployed.

### Finance data is kept for the admin's session, not refetched per visit — 2026-11-03

**The decision:** `FinanceDataProvider` stays mounted for the admin's session. `FinanceSession` sits beside the routes, loads the provider on idle from whichever page the admin opened first (or at once on /finance), and the Finance view is portaled into the route. Signing out unmounts it and drops the rows. The alternative was to move finance rows into the react-query cache, as Watchlist does.

**Why the provider was not moved into the cache:** its save safety is built on owning its state: load generations, blocked save keys, flushes before a load, and coalesced saves. Seeding it from a cache, or mirroring it back into one, would route writes around those guards. Keeping it mounted leaves them untouched, and turns a return visit into the refresh-while-open path that already existed.

**The costs are accepted.** Finance rows are held in memory for the session, admin only and dropped on sign-out. The first load now runs on idle from any page, not only when Finance opens.

Closure: `src/features/finance/FinanceSession.tsx`, `src/features/finance/FinanceDataContext.tsx` (`refreshIfStale`), `src/features/finance/FinancePage.tsx`. Status: deployed as `033a6583`, 2026-11-04 (Pages run `41895639334`). The owner reports the admin-session behaviour tested signed in.

### Tax calculator — the pension is a share at every income, and it starts from Standard — 2026-11-04

**The decision:** a pension in the UK tax engine is a share of salary (or of auto-enrolment qualifying earnings) with an optional fixed £ sum. The curves recompute the share at every income. The calculator opens on **Standard**, a general ordinary employee, and the owner's own settings sit behind the **Yours** switch.

Holding a fixed £ pension across incomes made the pension 61% of a £4,500 salary and moved the point where income tax starts to £15,320. That read as a bug in the engine, and it was the chart applying one pound figure to every salary. The share is the thing the user enters, so it is the thing the curves hold.

The default is Standard because the calculator is meant for anyone on ordinary terms, not only the owner. The personal view is the Yours switch, one toggle away, and edits in either view never write back to settings.

The £10,000 auto-enrolment trigger is deliberately not modelled. The owner chose to keep contributions starting at £6,240 (as if opted in), which keeps the contribution continuous across incomes.

Closure: `src/lib/finance/uk-tax-calculator.ts`, `src/features/finance/finance-calcs.ts`, `src/features/finance/surfaces/TaxCalculatorSurface.tsx`, `src/features/finance/components/TakeHomeShareChart.tsx`. Status: local working tree, uncommitted, not deployed.

### Bank linking — the browser's OAuth state is per browser, and phones stay in one tab — 2026-11-06

**What was decided.** The browser no longer keeps its copy of the TrueLayer
OAuth state in sessionStorage, which belongs to one tab. It now keeps one
localStorage key per state. The key expires after the server's 10 minutes, and
a callback clears only its own key. On a computer, "Connect Another Bank" runs
the consent in a new tab. The first bank, and any bank on a phone or tablet,
stays in the same tab.

**Why.** On a phone, the bank's own app approves the link and hands the
callback back to the browser, usually in a fresh tab. A copy held by one tab
was missing there, so the browser rejected the link before the server ever saw
it. The server's check is the binding one: the state is hashed, tied to the
profile and the redirect URI, single-use, and expires after 10 minutes. That
check is unchanged. So the browser's copy only has to tie the callback to the
browser that started it, not to one tab.

**Rejected.**
- *One shared key.* Two links started in two tabs overwrite each other, and a
  stray callback deletes a link still in progress (found by `reviewer`).
- *A new tab on phones.* iOS may pause the starting tab while it is still
  fetching the auth URL, which would leave the new tab blank. The bank's app
  returns in a fresh tab anyway.

Closure: `src/features/finance/truelayer-oauth.ts` (with its paired test),
`useTrueLayer.ts`, the callback in `FinancePage.tsx`, and the "Connect Another
Bank" button in `components/BankAccountsSection.tsx`.
Status: committed as `e64741b2` and deployed 2026-11-06 (Pages run `42295536086`);
follow-ups `13cc7cca` and `60de9ebf` deployed the same day (Pages run
`42301589737`). Checked: lint, typecheck,
`typecheck:functions`, 200 finance tests and the build. Not verified: none of it
has run in a browser. That covers the desktop new-tab round trip, the cross-tab
refresh, Safari, and a phone link through the Barclaycard app.

### A bank link opens its own tab on phones too — 2026-11-06

**What was decided.** "Connect Another Bank" opens the bank's consent in a new
tab on every device, phones and tablets included. The tap opens that tab
synchronously at `/finance?connect_bank=1`, and the new tab fetches its own
TrueLayer auth URL in the foreground. The first bank still stays in the same
tab. This reverses the phone rejection in the entry above.

**Why.** The owner reported that on a phone, "Connect Another Bank" did not
open a new page. The earlier rejection rested on iOS pausing the starting tab
while it fetched the auth URL, but that only mattered because the opener filled
in a blank tab after an await. Now the opener does no async work and returns at
once, and the new tab makes the fetch itself, so a paused opener no longer
matters. The new tab strips the parameter before it starts, so a reload or the
back button does not start a second link. One path for every device also
replaces a coarse-pointer guess, which misreads touch laptops and iPads with
keyboards.

**Rejected.**
- *Keeping the coarse-pointer split, with the new mechanism on phones only.* It
  means two paths to verify for no gain.
- *Prefetching the auth URL before the tap.* It creates a server state row per
  render, with a 10-minute TTL and single use.
- *The parameter alone starting a link.* A link to `/finance?connect_bank=1`
  from anywhere would send a signed-in admin to TrueLayer consent and create a
  pending state row without a tap here (found by `reviewer`). Harmless, because
  the server binds the state and consent is still required, but a GET should
  not start an action. The tap now writes a localStorage intent first, and the
  new tab starts only on an intent under a minute old, clearing it either way.

**Costs accepted.** A phone can be left with a third tab parked on TrueLayer,
because the bank's app returns in a fresh one. A paused starting tab may miss
the BroadcastChannel message: coming back to it re-reads the connection list,
but not the ledger, until a reload or the next sync. The new tab is the first to
run the admin check without a cached answer, so an `is_admin` error or timeout
sends it to `/` without a message while the starting tab waits.

Closure: `src/features/finance/useTrueLayer.ts` (`connectTrueLayer`), the mount
effect in `src/features/finance/FinancePage.tsx`, and
`src/features/finance/truelayer-oauth.ts` (`TRUE_LAYER_CONNECT_PARAM`).
Status: committed as `13cc7cc` plus a `reviewer` follow-up (the intent, the
parameter stripped through the router rather than `history.replaceState`, and
the re-read on return) (`60de9eb`), on `main` and deployed by Pages run
`42301589737`; not yet checked on the live site. Checked 2026-11-06:
lint 0/0, `npm run typecheck`, 204 finance tests across 13 files, `npm run build`.
Browser, by Playwright device emulation against a local dev server with Supabase
and TrueLayer mocked: on iPhone 13 and Desktop Chrome the tap opened a second tab
at `/finance?connect_bank=1` with opener null, which reached the TrueLayer URL
with its state key stored, while the original tab stayed on Accounts and made no
`get_auth_url` call; on Pixel 7 with `window.open` stubbed to null, the original
tab navigated to TrueLayer; opening `/finance?connect_bank=1` directly made no
`get_auth_url` call and cleared the parameter. Not verified: real iOS Safari and Android Chrome, the
phone app-to-app round trip, whether a paused original tab on iOS receives the
BroadcastChannel refresh when resumed, the desktop round trip against real
TrueLayer, and signed-in production.

### Transactions details become a sheet below 1024px wide, not below 1024×720 — 2026-11-24

The plan row for Transactions said the details should open as a sheet below 1024×720, with the list capped until then. The row assumed the inspector stood under the list below 720px tall. It did not: the grid was side by side from 1024px wide at any height. A height floor would have turned common laptop windows (1366×768 is about 1366×650 inside a browser, 1280×800 about 1280×700, and Windows at 125% lands in the same range) into open, close, next for every row reviewed.

Decisions:

1. **The sheet threshold is width only.** From 1024px wide the list and the details sit side by side at any height, and the details pane is sticky with its own bounded scroll. A short wide window keeps that layout. Below 1024px wide the list is full width in the page's scroll and the details open as a bottom sheet. No capped list remains.
2. **The sheet opens only on an explicit open.** A tap, Enter or Space on a row, Enter after moving the highlight with J or K, or a link from Home opens it. Focus and J or K never do, so the keyboard review loop never throws a sheet up.

Closure: in the tree on `discover-answers`, not committed. Verified on the local stack only; the owner's signed-in pass is still open in `STATE.md`.

### Finance: a table that fails to load after a profile switch is emptied and named, not kept — 2026-11-27

Why: A failed read left whatever was on screen. After a profile switch that was the previous profile's rows under the new profile's name. Saves were already refused for a failed table (save-safety), so this was display only, but a wrong ledger reads exactly like a right one, which Part 0.5 rules out.

Decisions:

1. **Empty the failed collection and name it.** A failed profile table after a switch, on the first load, or after a load that threw part-way is emptied, and a page-level notice names what did not load with a "Try again" button that reads everything again. Empty states for those tables say the data did not load, rather than "none yet", because empty figures otherwise look like real zeros.
2. **Rejected: rolling the switch back when any table fails.** That would make a profile unreachable while one table is permanently broken (for example a missing migration), which per-table tolerance exists to prevent.
3. **Rejected: emptying without a notice.** Empty figures with no explanation read as real zeros.
4. **A same-profile refresh keeps its own rows.** A failed refresh of the profile already on screen keeps its last-loaded rows, which are its own. Shared reference tables (tax rates and similar) are kept once they have loaded, because every profile sees the same rows, and are named only if they have never loaded since sign-in.
5. **Pairs count as one collection.** Budget categories with their items, and goals with their contributions, are judged together, because the load sets each pair only when both reads succeed.

Closure: the rules live in `src/features/finance/unloaded-tables.ts` (`planFailedLoad`), covered by `unloaded-tables.test.ts`. Verified on the local stack by revoking read on bank accounts and budget tables (grants restored). Not verified: the whole-profile notice after a load that throws, real devices, and hosted.

### A bank that refuses older dates has finished its history, not failed — 2026-12-07

Why: Revolut's history import was reported as failed every day ("Bank access needs renewing; reconnect this bank") although its consent ran to 2027-02-04. Its first sync walked back eight windows of 90 days, to 2024-11-16, the per-run cap. Every later run asked for the next older window and Revolut answered 403, because older history is served only right after SCA, at connect time. The loop treated only 400 and 422 as the end of history, so it repeated the same window eight times a run and never saved progress. Recent transactions were still written each day, so no data was lost.

Decision: A 403 on a historical window is the bank's boundary, the same as 400 or 422. It is not an access failure. This holds because any recent-window failure skips the whole connection first, so reaching the backfill means the token works. A failed window is not requested again within the same run. Gating on the response body (`sca_exceeded` against `access_denied`) was considered and not needed for this reason.

Closure: Pushed on `main`; `truelayer-sync` v54 deployed to hosted 2026-12-07 21:23 UTC, unverified until a 05:00 UTC run uses it. Checks of 2026-12-07 are in `STATE.md`. Revolut history before 2024-11-16 was never fetched and is not fetched by this change.

### Reconnect renews a bank's consent through its own connection, not a TrueLayer renewal endpoint — 2026-12-07

Why: Four bank consents expired on 2026-12-07 (Santander, Lloyds, American Express, HSBC). The only route to renew was Connect Another Bank, which asks for a bank again and leaves the old connection to be matched by hand.

Decision: Reconnect uses a fresh auth link with `provider_id` pre-selected, not TrueLayer's `/v1/reauthuri` or `/connections/extend`. The existing connect and callback path is proven, and account ids are stable across reconnects on hosted: Lloyds, reconnected 2026-09-08, still has its two 2026-07-18 accounts; Revolut, reconnected 2026-11-06, kept its 2026-09-08 account; 0 duplicate `provider_transaction_id`s. The callback upserts on `(profile_id, provider_id)`, keeps transactions and restarts the history import.

Unverified: that TrueLayer accepts the stored `/data/v1/me` provider ids as the auth link's `provider_id`. The first real Reconnect shows it. The fallback is Connect Another Bank.

Closure: Pushed on `main`; `truelayer-sync` v55 deployed 2026-12-07 21:55 UTC. Reconnect has not been clicked end to end: no local functions server and no TrueLayer keys locally.

### Categories are chosen at read time; the budget's groups are the taxonomy — 2026-12-11

Why: The hosted ledger (14,130 rows, Oct 2020 onward) held Transfers 5,660, Wants 4,523, Uncategorised 3,554 and Needs 382. Budget matches spending to its 14 groups and their items by name, so almost no spending reached a budget line, Budget suggestions could not fire, and the in-browser classifier could only learn Wants and Needs.

Decision: Categories are chosen at read time, and the budget's groups are the taxonomy. A brand category, like a rule's category, is shown and not stored: storing it would freeze today's brand list into the rows and make them indistinguishable from the owner's choices. `storedCategory` carries the stored value, and `transactionRow` writes it back unless the owner edited the category. Reviewing a row pins the category it shows. Brand categories live in `src/lib/finance/merchant-category.ts`, not in `merchant-directory.ts`, because the merchant-logo-cache edge function mirrors the directory and would need a redeploy.

Closure: On the tree, uncommitted, 2026-12-11; not pushed. Held by `merchant-category.test.ts` and the finance suites. Not seen signed-in: the check waits on another session's warmup edit.

### Category guesses come from agreeing evidence, not a model over every word — 2026-12-11

Why: The in-browser Naive Bayes learned from every word, amount and account type in a row, so town names carried predictions: a town in a card line pulled a merchant toward whatever category that town's other rows had. Held out by brand on the owner's ledger, the old model auto-filled 212 rows at 53% and suggested 389 at 18%.

Decision: A guess needs evidence that agrees, and there are two kinds: the merchant's own rows in the same direction (80% must agree), and words that several merchants agree on, each merchant counted once. Towns are found from the text endings of merchants filed two or more ways, across categories, so a town is never evidence. Country codes, filler, payment wrappers and a brand's bank, cash machine or betting arm never count. Where the evidence conflicts the learner guesses nothing. Auto-fill (0.85 or more) needs two of the merchant's own agreeing rows or a word four merchants share; thinner evidence only suggests.

Cost: The hold-out now gives 92 auto-fills at 79% and 45 suggestions at 96%, far fewer guesses than before. Every miss is Uber Eats, which the brand list files first at read time. A town bought in only one category (Newton Abbot, food only) can still suggest that category, though not auto-fill it. A new Uber Eats spelling missing from the brand list would be guessed Transportation.

Boundary: The learner stays rules over rows, not generated output. It lives in `src/lib/finance/tx-classifier.ts`, is covered by `tx-classifier.test.ts`, and runs in the browser, so no row leaves it.

Closure: On the tree, uncommitted, 2026-12-11; not pushed. Checked by lint, typecheck, build and the finance Vitest suites.

### Shared tax tables are read-only on the new Income page — 2026-12-12

The tax engine is fixed to the 2026/27 rules and does not read the stored tax configuration (`finance-calcs.ts` says so). An editable table on the new page would change no figure, so its "Tax rates" view reads the engine's own bands, National Insurance and student loan plans instead, and editing the shared tables stays in the full settings dialog.

### The old Income page is deleted, not kept at /old — 2026-12-12

Decision: the Tax & Pay page at `/finance/income/old`, with its Tax Calculator and Money Hub tabs, is deleted. Income is one section at `/finance/income` with Overview, Payslips, Calculator, Leave and People, and Pay breakdown at `/finance/income/breakdown`. `/finance/income/tax-calculator` opens the Calculator, and `/finance/income/money-hub` redirects to `/thoughts/money-hub`.

Reason: the owner ruled "I dont want the old page at all now". The `/old` route existed only to compare the two pages before deleting the old one. The owner judged that the new page now covers what the old one was for: payslip add and edit, bank matching, job history, PDFs on a payslip, and package editing. Once that holds, a second copy of the same figures costs more than it returns.

Boundary: removed with the page were TaxIncomeSurface, TaxCalculatorSurface, PayslipsSection, LeaveSuggestions, LeaveInsights, TakeHomeSlices, MarginalSteps, TaxCurveChart, PayslipDetailDialog, IncomeEntry and MoneyHubSurface. Not decided, and left in `REHAUL_PLAN.md`: whether the leave planner's plan preferences come back on the new Leave page.

Closure: on the tree, uncommitted, 2026-12-12; not pushed.

Leave plan preferences: the owner chose to port them to the new Leave page, not drop them (2026-12-13); built on the tree, uncommitted, not pushed.

### Calculator parity: the loan combination and watch notes were ported; three things were dropped on purpose — 2026-12-13

Decision: the Calculator takes from the old Tax Calculator the undergraduate plan with a postgraduate loan together, and the watch notes. The salary slider, the old charts and the editable allowance field were dropped on purpose. The child benefit charge is warned of from £60,200 because it is taken per complete £200,

Reason: the owner ruled the three drops. The grounds for each are not written in the record and are not reconstructed here; do not reinstate them from this entry alone. The £60,200 threshold follows from how the charge is taken.

Boundary: `src/features/finance/next/income/Calculator.tsx` and `calculator-model.ts`, with the thresholds from `ukIncomeAtAdjustedNet` in `src/lib/finance/uk-tax-core.ts`.

Closure: committed on `main`, 2026-12-13 (`feat(finance): edit booked leave, Calculator watch notes, drop dead tax code`).

### Editing a booking removes the entry and books it again under the same id — 2026-12-13

Decision: Edit on a booked leave entry removes the entry and books it again under the same id, rather than changing its fields in place, so every booking rule still applies. If only the name changes, the entry keeps its stored day count. Half-day sick and half-day birthday entries have no Edit, because the form books a half day only as annual leave.

Reason: the booking checks (birthday attachment, sick and birthday overlap, the allowance) run when an entry is booked. An in-place edit would have to repeat them field by field, and a missed one would let an edited entry break a rule the form enforces.

Boundary: `src/features/finance/next/income/Leave.tsx`, `BookLeaveSheet.tsx`, and `canEditEntry` in `leave-model.ts`.

Closure: committed on `main`, 2026-12-13 (`feat(finance): edit booked leave, Calculator watch notes, drop dead tax code`).

### The costly-debt alert compares debt against what the cash earns — 2026-12-13

Decision: the costly-debt alert compares debt against what the cash earns.

Reason: the 10% APR bound stood in for cash rates that were not stored. With account interest rates (AER) stored, the honest comparison is the debt's APR against the cash's own AER, and the honest figure is the net saving after the interest that cash stops earning.

Boundary: the best stated rate among current and savings accounts holding money is used, so the saving is a lower bound. The rule applies only when every such account states a rate, because an unstated account could hold most of the cash at any rate; otherwise the 10% APR rule with gross interest stays. `cashRateOf` and the alert in `src/lib/finance/alerts.ts`.

Closure: migration 20261213170000 applied to the hosted project with `supabase db push --linked`, 2026-12-13; the client change committed on `main` the same day.

### Four finance decisions close with the Merchants, safe-to-spend and subscription work — 2026-12-13

Decision 1: student-loan thresholds have one home, the tax engine (`uk-tax-core` and `student-loan-assumptions`), for one tax year at a time. Settings no longer edits a copy in `finance_tax_configs`.

Reason: the Student Loan section read that second copy while every other figure read the engine. Both hosted rows matched the engine, so removing the copy changed no figure. The dated Plan 2 override in `finance_student_loan_rates` stays, because it records an announced change rather than a second copy.

Decision 2: safe to spend is the lowest current-account balance the balance forecast reaches before the next pay event, minus credit-card debt. It shows no figure when the forecast cannot be made or bills have not loaded.

Reason: the old rule (current-account cash minus this calendar month's unticked bills) counted bills paid from savings or cards, ignored bills due after month end but before payday, and showed a figure that left every bill out while bills were loading. Known gap: a card repayment set up as a bill is counted twice, because a bill records only the account it is paid from. The info tip says so.

Decision 3: there is no subscription price-rise alert. Today's price-hike insight already reports rises.

Reason: a second alert with different thresholds reported the same rise twice, could fire on a later price cut, and put a payee's name into alerts that the model tools can read.

Decision 4: merchant figures are gross spend (positive rows), the same convention as Cash flow's Out. Money in from a merchant, such as a refund, counts as income on Cash flow.

Reason: netting negative rows per merchant let pay from an employer that is also a shop brand push the shop below zero and hide it.

Boundary: `src/features/finance/surfaces/MerchantsSurface.tsx`, `src/features/finance/components/SpendPacingCard.tsx`, `src/lib/finance/uk-tax-core.ts`.

Closure: uncommitted in the working tree on `main`, 2026-12-13. Not yet committed or shipped.

### A name the merchant directory knows is never read as a person — 2026-12-13

Decision: a payee the merchant directory recognises is never read as a person, so it stays in Merchants and out of People.

Reason: bank initials forms such as "J SAINSBURY PLC" have exactly the shape of "J SMITH", and only the directory can tell a shop from a person. Reading by shape alone put shops on People and left them out of the merchant rankings.

Boundary: initials-style shop names the directory does not know, such as a made-up "A B PERIWINKLE", can still read as people. Hide on People is the fix for each one, and a hidden payee counts as a merchant again. Since 2026-12-21 a trade word where the surname would be ("A B HARDWARE") rules a person out, except trades that are common surnames, such as Baker. The opposite case was also settled then: Costa, Chase and Bolt are surnames as well as brands, and the shops never print lone initials, so "COSTA J" is the person. Every other brand keeps that form, because "WAITROSE A" has the same shape and nobody is called Waitrose. A "To/From" payee must match a directory name outright, so "To Zara Smith" stays a person. The directory gained bank spellings for Sainsbury's and Morrisons, plus WHSmith and HMRC.

Closure: `src/lib/finance/people.ts` and `src/lib/finance/merchant-directory.ts`, committed and pushed to `main`, 2026-12-13.

### A recurring bill can repay a card, and safe to spend counts the repayment once — 2026-12-13

Decision: a bill may link to the credit card it pays off (`finance_recurring_bills.pays_account_id`). Safe to spend subtracts max(0, card owed − repayments in the window before payday), so a repayment is counted once rather than as both a bill and a card balance.

Reason: a bill records only the account it is paid from, so a card repayment set up as a bill was subtracted twice. The link lets the card's balance absorb the bill that already covers it. Only the part of the balance that is covered is removed; any balance still owed stays in the figure.

Boundary: `src/features/finance/components/SpendPacingCard.tsx` and the Add and Edit bill dialogs. The link is optional; a bill without one behaves as before.

Closure: migration 20261213200000 applied to the hosted project with `supabase db push --linked`, 2026-12-13; the client change is committed and pushed to `main` the same day.

### finance_tax_configs is dropped; its values live in the tax engine — 2026-12-13

Decision: the `finance_tax_configs` table is dropped (migration 20261213200100). Student-loan thresholds are read only from the tax engine.

Reason: the table was a second copy of values the engine already held. Nothing in the app read or wrote it, so keeping it only let the two drift. Its two rows matched the engine before the drop.

Boundary: a JSON backup of the two rows is kept locally in `backups/`, which is git-ignored, so the values can be restored if needed. Stale worktrees that still reference the table are not updated by this entry.

Closure: migration 20261213200100 applied to the hosted project with `supabase db push --linked`, 2026-12-13; the removal is committed and pushed to `main` the same day.

### A bank sync never writes the owner's columns — 2026-12-18

Decision: `truelayer-sync` updates stored transactions without naming `category` or `is_reviewed`. A category that is still missing is filled in a separate update that touches only rows where `category` is NULL.

Reason: an upsert that carried the category read at the start of a run overwrote a category the owner set while that run was going.

Boundary: `truelayer-sync` only, planned in `supabase/functions/_shared/synced-transaction-writes.ts`. New rows still carry every column. Deployed as `truelayer-sync` v61 on 2026-12-18.

### Finance loads wait for writes that may still land — 2026-12-18

Decision: after a delete or save gives up, loads of that profile wait for the late write, for at most 30 seconds (`src/features/finance/late-writes.ts`). After a profile switch the load reads at once and reads again when the late write has settled.

Reason: a read sent before a late delete landed brought the deleted row back on screen, and nothing reloaded later.

Rejected: timing the wait on the raw request. An aborted request gives the browser no answer, so the wait could not tell whether the write had landed.

Boundary: each wait is held per profile, so only that profile's loads wait.

### A profile switch counts as not loaded until that profile's rows arrive — 2026-12-18

Decision: `FinanceDataContext` stores which profile last finished loading and derives `hasLoaded` from it. A switch clears that id and empties the lists that load on their own, so sections show "Loading section…" until the new rows arrive.

Reason: the previous profile's figures stayed on screen under the new profile's name until the new load finished.

Rejected: resetting a loaded flag at the start of each load. A refresh that failed closed an open form. Deriving from the id alone also failed: a quick switch there and back showed the first profile at once, with its transfer links already emptied, so transfers counted as spending.

Boundary: a switch unmounts the section that started a bank sync, so `refreshAfterBankSync` is one stable function that always refreshes the profile on screen.

### Figures wait for the four answer lists — 2026-12-18

Decision: every Finance section waits until confirmed transfers, dismissed transfer pairs, one-sided transfers and matched refunds have loaded. A list whose read fails counts as settled and is named in the shared not-loaded notice, so the figures draw without it.

Reason: these lists decide which rows count as spending. Drawing before they arrive shows a wrong total, and a wrong total reads exactly like a right one. Waiting for ever on a failed read would hide every figure.

Rejected: a failure flag per list. The shared notice already warns on every page and offers a retry, so the per-list flags were removed.

Boundary: bill matching stays switched off only when confirmed transfers or one-sided transfers fail, because only those can make a transfer look like a bill payment.

### A payslip keeps the company that paid it as its employer — 2026-12-20

Why: importing a payslip from a payroll company linked to a job filed it under the place worked at. The same payslip then looked new beside an older copy, and repairing it could add a second one.

Decision: a job's other names count as names of their own on a payslip. They still lend the job's logo, but the printed company stays the employer. An import replaces a saved payslip with the same date and either the same employer or the same gross and net, and takes over only the fields the file gave. Where the file's figures add up on their own, a deduction it does not show becomes zero. A filename with a month and no day replaces a payslip only when exactly one in that month fits, because equal weekly pay is normal.

Rejected: changing the payslips already saved under the other name. Which company paid is printed on the PDF, so importing it again is the safe repair.

Boundary: another name that is only a short form of the job's name is kept as printed too, so it groups apart from payslips saved under the full name.

### Finance has five sections, and Today's figures come from the bank ledger — 2026-12-21

Decision: Finance has five sections, not eight: Today, Spending, Income & tax, Net worth and Plan. Budget and Bills sit under Spending, and each other old section is a sub tab of its surface.

Decision: "spent" on Today comes from the bank ledger, and the spending budget leaves out the savings group. Money moved to savings is therefore not spending, so a payment filed under a savings budget or one of its lines is left out of "spent" as well. A name a needs or wants budget also uses stays spending.

Decision: the student loan is shown apart on Today and left out of net worth, matching the Net worth page's default.

Decision: the usual pace is the average of the six real previous pay cycles or months, not fixed 30-day blocks. Fixed blocks slid rent paid on the 1st to the end of a block, and understated the usual pace by hundreds of pounds. A cycle the records start part-way through is not averaged in.

Decision: a bill due soon is not repeated in Needs you, because Coming up shows it.

### A split is child rows, saved whole through one function — 2026-12-22

Decision: a payment split across categories is kept as child rows in `finance_transaction_splits` (payment id, category, amount). `save_finance_transaction_split` writes them whole. The parts must add up to the payment to the penny, and the function checks that as well as the form. The payment stays one row for everything except category figures: Budget and Cash flow read the parts, while shops, bills, subscriptions, transfers and payday read the whole amount. A part is never a transfer. A matched refund is shared over the parts in proportion. If the payment's amount later changes, the split stops counting until it is fixed.

Reason: bank sync rewrites the parent row, so the split sits beside it and is never touched by it. Shop, bill and transfer matching all depend on one whole amount, so the parent stays whole. A sum checked only on screen could be saved wrong, so the database checks it too.

Decision: the layout of Activity follows the page's own width, not the window's. The side menus take about half of a 1024px window, so a rule on the window's width left no room for the details beside the list.

Rejected: replacing the payment with several rows. Every match, count and bank sync would have to treat a group of rows as one payment.

Rejected: a category list on the payment row. It would hold no amounts and would need its own sum check.

Boundary: without the split table on the server, splitting is not offered and the rest works as before.

### Finance takes the white-card look first, and pills open into cards — 2026-12-22

Decision: the owner chose the white-card look for the whole site, Finance first.

Decision: the look is switched by path, with one attribute on the page's root element, rather than by a second set of components. `src/theme/look.ts` sets it for `/finance` pages and `src/theme/cards.css` holds the styles. The rest of the site can follow by widening that one pattern.

Decision: a form opened from a button grows out of that button as a card, instead of a side drawer or a centred window. It shrinks back into the button when it closes, and focus returns to the button. With reduced motion it only fades.

Boundary: unpicked chart bars are pale grey and under 3:1 contrast against the card. Kept as the chosen look because every value is also readable as text.

No new package.

### Finance is linked cards over fewer pages — 2026-12-22

Decision: one card type opens every payment, shop, category, account, bill, goal, debt, payslip and month, rather than a page for each. A card shows its figure, its links and its quick edits. Cards stack with a back trail.

Decision: the open cards live in the browser's history entry, not in the address. Names and sums stay out of the URL, and Back closes the newest card.

Decision: Add, Find or ask and Export are one button each on every Finance page, not a button per page.

Decision: a typed payment is read by rules, and the reading is always shown before the payment is saved.

Decision: every leave change shares one save lock, because each save writes the whole list of leave.

Reason: the old pages held 160 to 826 words each, and 11 of the 19 linked to nothing except through the menu.

Rejected: a search page of its own. Rejected: putting the open card in the address.

### Every Finance row wears a logo it can stand behind — 2026-12-22

Only 21% of 14,196 payments resolved to a brand. The rest were initials in a colour hashed from the name, and about half the ledger was round-ups, savings moves and transfers dressed as if they were shops.

Decision (owner): a move between the owner's own accounts wears the bank's logo, not a generic sign. The bank is the other end of a paired transfer, else one the row names, else the bank the row is on.

Decision: hashed colours are gone. Initials are grey, so only logos carry colour.

Decision: a brand's domain is stated in the logo function, never searched for by name. Search gave HMRC a photo of a toy car. Domains that already gave a good icon are kept, even where they are not the UK site.

Decision: newly recognised chains are known for their logo alone (`LOGO_DIRECTORY`), not added to the list that groups payments. Grouping by brand joined ChatGPT and the OpenAI API into one merchant and dropped both from the subscriptions total.

Rejected: fetching every logo again at one size. All 82 cached were looked at; only HMRC and Three were wrong, and 128px is sharp at the size they are drawn.

### A missing logo is looked for in more than one place — 2026-12-23

Brandfetch had no icon for EE, Vue or Taco Bell, and only a sync pressed in the app fetched logos.

Decision (owner): the nightly run fetches them too. It is a job of its own at 05:20, so the bank sync does not depend on it.

Decision: after Brandfetch come the App Store, then the brand's own site icon from Google's cache. Both are free and need no key. The App Store is searched by name, but a result counts only when the app's website is the brand's stated domain, so the rule against trusting a name search stands. A site icon under 96px is refused: blurred is worse than initials.

Decision: the long tail is met by naming more public chains, not by asking about unknown payees. A payee nobody has named may be a person, so it is still never sent anywhere.

### Overspending comes off next month — 2026-12-22

Decision (owner): what a category overspends in one month comes off its budget the next. Money left over is added the same way.

Decision: the carry is worked out from payments and dated budget amounts (`budget_history`) every time, never stored as a running balance. A payment filed late or corrected then changes every month after it, and there is no balance to drift from the payments behind it.

Decision: it starts in December 2026 for budgets that already existed, because only today's amounts were ever stored. Earlier months are drawn against that first amount and carry nothing.

Decision: a category's carry starts again in the current month when a rename, or a line added, removed or moved, changes which of its earlier payments count in it, and when it turns between savings and spending. Payments are matched to a category by name, so without this a rename would leave its old payments behind and read as months of money left. Changing the amount alone restarts nothing. The rule is `datedBudgets`, and every save of a budget goes through it.

Decision: "left" on the whole month measures only spending inside a budget. What was spent with no budget is named beside it, not taken off.

Decision: a month with no budget ends the carry, and money put away never carries. "Forget earlier months" on a category's card is the way out of a debt from a one-off month.

Decision: spent is always payments. The old Budget page added up amounts typed on each line and bills ticked by hand, so it disagreed with Today and Cash flow. Lines keep a "usual cost" that only What if and the chat read.

Rejected: a reset each tax year. A budget is lived by the month, and the forget button covers the need.

### Spending is one page — 2026-12-22

Decision: months, categories, shops and payments sit on one page and narrow each other, instead of a tab each. The row of seven tabs is gone; the pages still needed open from the part they belong to.

Reason: "what did I spend on food at that shop in October" took three tabs and could not be asked in one place.

### The bank says when pay came — 2026-12-23

Decision (owner): calendars show the day and the sum the bank had, not the payslip or the schedule. "It should take in real data and not hypothetical."

Decision: pay is worked out from payments, payslips and the links between them each time (`src/lib/finance/pay-received.ts`), never stored. It is a payment linked to a payslip, one that equals a payslip's take-home near its date, or money the size of a wage from someone who has paid one. The forecast, Safe to spend, the calendars and Leave all ask the same function.

Reason: the forecast looked only five days back for early pay. Pay that came a week early in December would have been expected again on the 31st and counted twice.

Decision: a payment that is pay is filed as Income by itself. That category is derived on load and never saved, so a category chosen by hand always wins.

Decision: asking whether a payment is your pay comes on Today, after late bills, not only as a row inside Payslips.

Decision: pay belongs to the payday it is nearer to, up to 13 days off on a monthly schedule. Money from an employer with no payslip counts as pay only from three quarters of the usual wage, because expenses paid back come from the same payer.

### One calendar, and no page to turn — 2026-12-23

Decision (owner): every calendar in Finance is drawn from the same parts. The wire rings, the page turn and the dots for bank holidays, birthdays and paydays are gone.

Decision: a bank holiday is shaded as the day off it is, and leave takes in the weekend beside it, so the calendar on Today and the one on Leave shade the same days.

Rejected: rings on both. They belonged to a page that turned, and the owner did not want the turn.

### Each extra £10k is a column — 2026-12-23

Decision (owner): the stacked step chart with its two tables was "not a nice ui or ux graph". A column for each £10,000 above the salary replaces all three, and the reasons for a step show for the column that is pressed.

Boundary: it starts at the salary typed in. Stretches of salary below it are no longer drawn.

### Six Finance pages, one app — 2026-12-23

Two mock-ups were drawn for each of Budgets, Plan, Accounts, Credit reports, Memberships and Student loan. The owner picked option A for all six, and asked that they be "cohesive throughout the page".

Decision: a list opens one way everywhere. A chevron down opens a box under the row; a chevron right leads to a card or another page; the row itself is never tinted. Where a mock-up differed, the shared row won.

Decision: a bank is one row, and what is owed is never taken from what is in it. One net figure would hide a card debt behind a balance.

Decision: a credit score is read against its own bureau's maximum and in that bureau's words. The three scales are not comparable, so the made-up overall standing and its tiers are gone. The bureau's name leads and the app it is read in stands beside it, on all three.

Decision: a membership has one renewal date, as typed. The next yearly date is worked out in the app and never written back.

Decision: Plan is one page, because goals, the next 60 days, a big purchase and later life move each other. A slider or a what-if is a trial until Save.

Decision: a finished goal's money is assumed to move on to the goals still open. `src/lib/finance/goal-plan.ts` is the one sum for a goal's date; Plan, Today's late goal and the goal's card all use it. Before it, each goal was worked out alone and the same goal had two dates.

Decision: "Left this month" is the budget with what earlier months left, less payments seen and bills still to pay, the same evidence Today and Budgets use. It had taken off only bills ticked by hand and no real spending. Safe to spend did not move; a test holds that.

Decision: the student loan page answers how the loan ends first, then shows what is owed by year. The engine did not change.

Rejected: joining a goal's monthly amount to Budgets' Put away in this round. It needs a database change of its own.

### A goal's amount is the one that counts — 2026-12-23

Decision: Budgets' Put away now includes what goals get, so the total and what is spare count each goal's monthly amount once. A savings line with a goal's name gives way while that goal gets money, and cannot be saved under that name. No database change was needed. This replaces the rejection of the same change recorded under *Six Finance pages, one app*.

Reason: a goal and its savings line already share a name, so the match needs no stored link.

Rejected: a `goal_id` on budget lines. The names already match, and a link could go stale when either is renamed.

### The student loan sums — 2026-12-23

Decision: Plan 2 thresholds are held at their 2026/27 figures until April 2030 (Budget 2025), then rise with RPI each April. Where no published rate covers a period, RPI is taken as 2.5% a year, the same as other prices, and can be changed.

Reason: the 4.1% used before, for 28 years beside 2.5% inflation, overstated the interest.

Decision: repayments are whole pounds a month, rounded down, as payroll takes them.

Decision: a part tax year is not scaled up. Fewer than twelve payslips are taken as they are.

Reason: a scaled year would show deductions that were never taken.

### Costs that come round — 2026-12-23

Decision: a budget line still stores its cost a month and how many weeks lie between payments. The cost each time is worked out from those two, and a year is 52 weeks.

Reason: every total that reads a month stays right, whatever the rhythm of the line.

### Logos the owner adds — 2026-12-23

Decision: a logo the owner adds goes in the `merchant-logos` bucket beside the fetched ones, under a random name, with its row marked `owner`. The nightly job leaves those rows alone.

Reason: one index answers for every logo. The bucket is public and a shop's name is spend history, so the file name says nothing. The job can fetch its own logos again, not these.

Rejected: copying the About page's logos into the bucket. Payments read the same file the About page shows, so there is no second copy to keep in step; two are SVG, which the bucket refuses because it can carry scripts.

Decision: the request for an AI agent holds only the names the owner ticks, and nothing is ticked for them.

Reason: a bank row can be a person, and no rule tells every person from a shop.

### One subscription, whatever the bank calls it — 2026-12-23

Decision: suggestions from the same shop with the same rhythm are one subscription when they were not being paid side by side, on any account. One overlap is allowed, for the month a price or an account changes. The price is not used, since a changed price is the usual reason for a new bank name.

Reason: a name match alone joins two real plans at one shop; an exact match splits one subscription into several. Payments landing side by side are what tells the two apart. Where that is still wrong, Link, "Same as…" and the ticks in the bill card settle it by hand.

Decision: the joined bank names are a list in the existing `detection_key` column, so no migration was needed. A single name is stored as before.

Decision: Today asks only about transfers and shops with a payment in the last 14 days. Counting every one since 2020 made a queue nobody would finish.

### One deduction, several student loans — 2026-12-23

Decision: a payslip's one student loan figure is divided the way gov.uk describes. Undergraduate plans take 9% over the lowest threshold held; the lowest plan is capped at the pay between its threshold and the next plan's, and the rest goes to the next. A postgraduate loan has its own 6%. A loan takes nothing before it is due, after it is written off, or after its first reading of nothing; what it took before that stays. Each payslip uses its own tax year's thresholds, from 2023-24 on.

Assumption: two loans on the same plan share by balance. No published rule was found; the Student Loans Company treats a plan as one balance.

Decision: a subscription's price is what was charged before a refund, but after a share someone pays back.

Reason: a refund is a one-off and the next charge is full price again. Half of a shared plan paid back every month is what it really costs.

### Cards that ask only what nobody else can say — 2026-12-23

Decision: the 37-box tax and income settings card is gone, not shortened. Your setup already held everything in it that anyone used, so the two could disagree. With it went the bill template editor, the credit bureau editor, the savings type switches, the tax year picker and Reset to defaults, which also deleted booked days off.

Decision: the tax year follows the calendar when Finance loads. The stored year is not read.

Reason: a year picked by hand stays picked, and weekends and bank holidays are then counted for the wrong year. Tax rates are fixed at 2026/27 in the code and never followed it.

Decision: every savings line in a budget counts. Before, a line counted only while its type was switched on in a list nobody opened. A profile with a type switched off sees that line join its totals; the columns stay in the database, unread.

Decision: a card's folded row shows its answer, and an amount left blank is kept as not known.

Reason: a fold that hides an error or a guessed £0 is worse than a long card.

### Every tax year since 2020, chosen by date — 2026-12-25

Decision: the UK rules live in the code, one row a tax year, from 2020/21 to 2027/28 (`uk-tax-years.ts`). The year in force is picked from today's date, so 2027/28 starts by itself on 6 April 2027. A payslip is read by its own year's rules.

Reason: a rate typed into the database can be wrong for one profile and nobody notices; a row in the code has a source link and a test against the published figures. A year nobody has added falls back to the newest one.

Decision: a figure that is not final is marked, not guessed. Plan 4's threshold for 2027/28 was not announced when the row was added.

### What the bank shows repeating, before anyone saves a bill — 2026-12-25

Decision: the calendar shows a payment that leaves by itself on the same day each month as expected, with no setup. It is in no total: not in safe to spend, the forecast, or what is left to pay. Today asks "Is … a monthly bill?", and a yes saves the bill and counts it.

Reason: an owner with no bills saved saw £0.00 due for a month full of subscriptions. Counting a guess would be worse: a wrong bill changes what is safe to spend and reads exactly like a right one.

Decision: a habit is not a bill. It has to land within four days of the same day in at least 80% of its last six payments, or, weekly, at the same price.

Decision: a card's repayment shows what the card owes for the next one only. After that the day shows with no amount, because nobody knows what will be spent.

Decision: a payment to a card whose own rows have stopped counts as the owner's own money when two earlier payments with the same words were matched to that one card. Otherwise the app asks.

### A second service, or the first one back — 2026-12-25

Decision: the price now counts in one case. Two lists of payments at one shop are two services when more than one payment was missed between them and no price in one is within twice any price in the other. This narrows *One subscription, whatever the bank calls it*, which did not use the price at all.

Reason: either sign alone is common for one subscription: a card that lapsed leaves a gap, a new plan changes the price. Every price is compared, not the two beside the gap, because a first payment back can be an offer or part of a month.

Decision: a refresh reads everything again when anything was saved while it ran, until nothing was, rather than holding saves back or merging rows.

Reason: the saved row is the truth, and a merge would be a second copy of the rules that decide what a list holds.

### The calendar link is a file the browser writes — 2026-12-25

Decision: the money calendar reaches Apple and Google Calendar as an `.ics` file in a public storage bucket, under a random name. The owner's browser writes it while Finance is open. It holds names and dates only (owner's choice). Every word with a number is taken out of a name, bar ones like O2, and a repeat nobody saved as a bill goes in only if it is a known brand or the owner's card, because the bank's text can be a person or an account number. The plan had an edge function working the days out at each request.

Reason: a calendar app cannot sign in, so whatever answers it is public. A function would have needed the service role and a second copy of how rows become days; a file can only give away what was put in it. The price is that it changes only when Finance is opened, which is enough for a year of bills read by apps that refresh about once a day.

Decision: before each write the browser looks whether the link is still the newest, and after it whether the file is still the same one. Reason: storage's `update` makes a missing file again, so a tab left open would have brought back a link stopped on another device.

### Prices from the broker that holds the shares — 2026-12-26

Decision: Trading 212 holdings come from its own API, not from a price vendor. It gives shares, cost and worth together and in pounds, so nothing is converted here: its price per share is in the instrument's currency, and London quotes in pence. Kraken's public prices and EODHD's free key are the plan for the rest.

Decision: the function reads and answers, and the page saves after the owner has seen the change. Reason: a broker answer that leaves a holding out looks the same as one that was sold, and an update removes what is no longer held. It also keeps one path that writes holdings. The price is that nothing updates by itself.

Decision: the update sets the account's balance to the uninvested cash, and does so before the holdings. Reason: the balance of an investment account means cash alone, so shares saved beside a balance typed in as the full worth would be counted twice.

### Savings a bank does not share follow the payments beside them — 2026-12-26

Decision: a hand-kept savings account is worked out from the last balance typed, plus every payment to or from it on the linked account at the same bank, plus interest. It is always worked out again from the typed figure, never added to, so a late, changed or deleted payment corrects itself.

Decision: the sum is in the database, set by triggers, and not in `src/lib/finance/`. Reason: the bank sync, a file import, a change by hand and the nightly history all have to end with the same stored figure, and only the database sees all four. It is a small sum over rows, covered by `supabase/sql-tests/finance_followed_savings.sql`.

Decision: interest is for each day on the balance before that day's payments. Reason: two real readings of one account, 16 days apart, agreed with this to a penny; counting it on the day's closing balance did not.

Boundary: payments dated on the day a balance was typed count as already in it, because a payment carries a day and no time. One rate covers the whole stretch since that day (FIN-F51).

### Stored bank payments are not rewritten by a sync — 2026-12-26

Decision: a sync stores the settled payments a bank returns and never rewrites a row already stored. The owner's edits to a synced payment (name, amount, account, category) stay, and a payment the owner deletes stays deleted.

Reason: only settled payments are fetched, so a stored row has nothing new to learn from the bank, and a later bank figure would quietly undo the owner's edit. A pending payment is never stored, because its id changes when it settles. A bank correcting a settled payment afterwards is not picked up; that is the price.

### Deleted bank payments are remembered by row id — 2026-12-26

Decision: deleting a synced payment writes a row to `finance_deleted_bank_payments` by trigger, keyed by the payment's row id with the bank's own id beside it. The sync skips any payment listed there.

Reason: the bank keeps sending a payment the owner has deleted, so the app has to remember the deletion itself. A trigger covers every delete, whatever code path made it. The row id is kept as well as the bank's, so a payment whose account changed before it was deleted is still recognised.

### A broker file is asked whether it holds everything — 2026-12-26

Decision: where a holding did not come from a file, the broker import asks whether the file has only the trades made since or all of them.

Reason: a file cannot say whether it lists the whole history. Read as complete, a file of recent trades would drop what was bought before it; read as partial, a file of every trade would count the shares twice. Only the owner knows which export it is, so the import does not guess.

### Ready-made categories never add themselves — 2026-12-26

Decision: a new profile's budget starts empty. A ready-made category is offered when the owner adds a category; nothing is put into a budget on a load.

Reason: a category put back on every load came back after the owner had deleted it, and the app could not tell a saved budget from one it had made up. A budget that holds only what was saved is one whose figures can be trusted.

### A card's sign comes from available against limit — 2026-12-26

Decision: a card counts as money in credit when what is available is more than its limit, and as owed otherwise. The sign the provider sends is not used.

Reason: the sign TrueLayer sends for a card in credit was not confirmed on a real account. The figures on the card say the same thing without it, so the sign that could be wrong is not trusted.

### A figure opens where it is totalled — 2026-12-26

Decision: a figure that stands for something opens the place that totals that same figure, not a list of things related to it. Where no page totals it, it stays plain.

Reason: Spending leaves out money filed under savings, so a Cash flow "Out" that opened Spending would show a different total from the one pressed. Cash flow's In and Out open their own tables for that reason. Cash has no page of its own, its accounts are listed under it; money with no budget is other names each month, so there is no one thing to open; a month ahead's total has no page yet. These stay plain rather than open something that does not add up to them. Memberships already open in place.

### A typed ISA figure is a starting point, not a replacement — 2026-12-26

Decision: what the owner types as "paid into all your ISAs" is kept with its day. Payments after that day are added to it, and it lapses when the tax year ends.

Reason: a figure that simply replaced the count would be right for one day and too low after the next payment, with nothing to say so. This is how a followed savings balance already works. Payments on the typed day are taken to be in the figure, since it is read from the provider that day. One still on its way that day counts when the ISA shows it arriving, because the provider's total did not have it; if it did, the figure reads high rather than low, which cannot lead to paying in too much.

### The saving from paying extra is the extra's own — 2027-01-01

Decision: the months and interest saved by paying extra are measured against the same order of debts with nothing extra, not against minimum payments alone.

Reason: against minimums alone, the effect of the order chosen would be counted as the effect of the extra.

### A PCP's final payment is still charged interest — 2027-01-01

Decision: a PCP's final payment stays out of the plan, but interest on the balance is still charged until its deal ends, and counted.

Reason: the deal runs to its end date, and the lender charges interest on the balance until then.

### Cash flow's totals choose its chart — 2027-01-01

Decision: In, Out and Kept sit on the chart as one card, and pressing one draws it. They no longer jump to the tables, which are below. Each chart shows one of the three.

Reason: the chart drew money in and money out together beside four tiles that repeated its totals, so the page asked two questions in one picture. The owner's references for how a dashboard should be structured all join the totals to the chart. The rule that a figure opens where it is totalled still holds: the chart adds up to the figure pressed.

### Finance asks the banks by itself after six hours — 2027-01-02

Decision: opening Finance, or coming back to it, starts one quiet sync when no bank has answered for over six hours. A sync this browser or the log says was tried in that time counts too, whether or not it worked. A failed nightly run does not count, so the first visit after it asks again.

Reason: TrueLayer says [many European banks allow four requests a day](https://docs.truelayer.com/docs/data-api-errors) for each person and kind of data, unless that person started the request. It names no limit for UK banks, and none for requests the person did start. [The `X-PSU-IP` header](https://docs.truelayer.com/docs/http-headers) says the person is there; `truelayer-sync` already sends it for a signed-in owner and not for the nightly run. Opening Finance is the owner being there, so these fall outside the four. Six hours would keep to about four a day even at a bank that counted them.

Counting only successes would ask a bank that always fails on every visit. Going by the oldest bank would do the same for one left behind, so the newest answer decides. Two windows opened in the same instant can both ask; the server's 15 minute wait then refuses, and the next chance is six hours later or the Sync button.

### Subscriptions get a page, and a guess has to earn its question — 2027-01-02

Decision: a subscription that was never saved is found four ways: it repeats, its price is a known plan's price at a shop that bills for many, a yearly payment is paid back by someone naming it, or a bill once turned down is still being paid. Shops, food, travel, card payments and money to a person are left out first. A yearly price also seen at another time of the year is not yearly. Each is asked about, and nothing counts in Bills or safe to spend until it is saved.

Reason: a store charges every subscription under its own name, so the name alone hides them. Looser rules also offer card repayments, and read a monthly payment as yearly. A page that asks wrong questions stops being read.

Decision: a new one is asked about early. One payment is enough for a service sold only as a subscription or for something paid once a year; for any other name, the same price twice a month apart.

Reason: waiting for three payments means it has cost three months. Two at one price, a month apart, is seldom chance once shops, food, travel and people are left out.

Decision: what a plan gives is a list in the code. What only the owner knows (which plan, a price change and its date, tickets, how full storage is) is typed, in one `plan` column on the bill.

Reason: no bank sends any of it. Apple offers no way to ask how full iCloud is, and Google's needs its own sign-in, so a typed reading works for both today.

Decision: a price change is kept with its date, and every sum asks for the price on a day. The new price becomes the bill's amount from the month after it starts, so what was paid that month still reads as it was.

Reason: typing the new price early made this month wrong, and waiting for the day meant the months ahead were wrong until then.

### Old subscriptions are found from the payments, and a store's guess is not counted — 2027-01-02

Decision: a subscription that ended is read from the payments each time, and nothing is saved for it unless the owner names it, stops it or takes it off. Only known plans and known brands that kept a rhythm count. Ones with the same job are added up together, so a switch reads as one line.

Reason: most old ones ended before the site existed, so nobody would have saved them. Without the brand rule, money sent to a person each month and a credit card paid off both read as subscriptions.

Decision: what a store such as Apple used to charge monthly is shown but left out of the total until it is named, unless it leads up to a subscription still paid.

Reason: a game's pass bought by hand each month has the same name, price and day as a subscription. Only the receipt tells them apart: a subscription says when it renews, a pass says In-App Purchase. Reading the owner's mail from the site was turned down for now: Google treats it as restricted access, and it would put receipts, which carry a home address, within reach of the site.

Decision: money in whose name says refund or waived never pairs with a purchase as a transfer.

Reason: a bank's waived fee matched an unrelated purchase of the same amount, which then dropped out of spending.
