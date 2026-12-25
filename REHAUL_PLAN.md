# Rehaul Plan

What is left, and the decisions behind it.

Phases 0-6 are done. Phase 7 — the finance rehaul — has largely landed: every
condition in its own definition of done is met, and what remains is listed in
Part 2. Phase 8 — the collections feature layer, covering the five surfaces
Phase 7 did not touch — is opened in Part 3 and has not started.

| Read this | For |
|---|---|
| `STATE.md` | the index of app states. `docs/<app>/STATE.md` says where that app stands *right now* — branch, last green checks, the task in hand. Short and volatile; this file and the app's `PLAN.md` win wherever they disagree |
| `docs/<app>/PLAN.md` | what is left for one app: `finance`, `watchlist`, `travel`, `site` |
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

## Where the sections are now

Parts 2, 3 and 4 live in each app's plan, under the same numbers and headings.

| Section | File |
|---|---|
| Part 2 — What is left | [finance](docs/finance/PLAN.md), [watchlist](docs/watchlist/PLAN.md), [site](docs/site/PLAN.md) |
| Layout containment — what is left | [site](docs/site/PLAN.md); Finance rows in [finance](docs/finance/PLAN.md) |
| Finance redesign — what is left | [finance](docs/finance/PLAN.md) |
| Unblocked, and the only implementation items outstanding | [finance](docs/finance/PLAN.md) |
| Student loan — pending top-up and refund direction | [finance](docs/finance/PLAN.md) |
| Blocked on a model key — any provider (7.6, 7.9, 7.K) | [finance](docs/finance/PLAN.md) |
| Needs a decision, not a keyboard | [finance](docs/finance/PLAN.md) |
| Left-over from provider and save-safety work (2026-09-27) | [finance](docs/finance/PLAN.md) |
| Row-level save follow-ups (what is left) | [finance](docs/finance/PLAN.md) |
| Database follow-ups found in the 2026-10-24 schema repair | [site](docs/site/PLAN.md) |
| Security audits, 2026-10-24 and 2026-12-21 — what is left | [site](docs/site/PLAN.md) |
| Public version (UK-only) — what is left | [site](docs/site/PLAN.md); investment import and student loan defaults in [finance](docs/finance/PLAN.md) |
| Money hub — remaining scope | [finance](docs/finance/PLAN.md) |
| Income & tax — what the old page had that the new one lacks | [finance](docs/finance/PLAN.md) |
| Watchlist News and Library — what is left | [watchlist](docs/watchlist/PLAN.md) |
| Watchlist as one place — what is left | [watchlist](docs/watchlist/PLAN.md) |
| Discover as taste data — what is left | [watchlist](docs/watchlist/PLAN.md) |
| Watchlist Diary, Franchises, import and public ratings — what is left | [watchlist](docs/watchlist/PLAN.md) |
| Deferred by choice (7.2e, 7.12, 7.13, 7.14, 7.G adapters) | [finance](docs/finance/PLAN.md) |
| The order | [finance](docs/finance/PLAN.md) |
| Part 3 — Phase 8, the collections feature layer | [site](docs/site/PLAN.md); 8.B, 8.F, 8.H as below |
| 8.0 Derive before fetch | [site](docs/site/PLAN.md) |
| 8.B Two columns, and what must not be backfilled | [watchlist](docs/watchlist/PLAN.md) |
| 8.D Three primitives, still to build | [site](docs/site/PLAN.md) |
| 8.E Collections | [site](docs/site/PLAN.md) |
| 8.F Travel | [travel](docs/travel/PLAN.md) |
| 8.G Inventory and EDC | [site](docs/site/PLAN.md) |
| 8.H Finance — the gaps Phase 7 left | [finance](docs/finance/PLAN.md) |
| 8.I Still to build (the order) | [site](docs/site/PLAN.md) |
| 8.J Non-builds | [site](docs/site/PLAN.md); Trakt and Simkl in [watchlist](docs/watchlist/PLAN.md) |
| Part 4 — Personal tracking expansion | [site](docs/site/PLAN.md) |
| Suggested order, Health & Fitness, Goals & Habits, Today / This week, Other candidates | [site](docs/site/PLAN.md) |

---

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
