# Thoughts history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### Money Hub — private scenarios with explicit manual costs — 2026-11-04

The owner chose private placement within Finance. The initial comparison lives
under Income and uses isolated screen state rather than personal finance rows;
leaving the screen or switching profiles clears the inputs. This bounds a
comparison experiment without introducing persistence or changing saved records.

The first slice uses manual costs and the existing deterministic England tax
engine for a fixed 2026/27 full-year employee case. Blank costs remain unknown,
so an incomplete basket cannot produce an apparently complete surplus. Manual
costs are an implementation boundary, not an owner-approved data-source strategy:
licensing, sourced presets, maintenance and wider tax-year coverage remain open.

Closure: `src/lib/finance/money-hub.ts` and
`src/features/finance/surfaces/MoneyHubSurface.tsx`, with Income navigation.
Status: committed on `main` 2026-11-05 with the global rework below, not deployed.

### Money Hub — coverage is data, exchange rates are a dated snapshot — 2026-11-05

The owner said Money Hub "was not meant to be just UK based". The four decisions
below closed that change. The 2026-11-04 entry above is left as it was written;
where this entry differs from it, this one applies.

**The decision:** coverage is data. Each jurisdiction is a row in
`money-hub-catalogue.ts` carrying its tax period, local-charges label, healthcare
note, official links and whether pay is calculated. A jurisdiction is calculated
only when a calculator in `money-hub-payroll.ts` covers it, with its own tests.
England was the first calculated jurisdiction, not the product boundary, so
Scotland, Wales, Northern Ireland, Germany and the Netherlands sit beside it as
rows and calculators, not as UK exceptions. Every other city takes a user-supplied
net figure.

**The decision:** exchange rates are one dated snapshot against a chosen anchor.
The user enters rates quoted per one unit of an anchor currency (GBP by default),
all from one date. Any pair converts through the anchor, so a comparison needs one
rate per currency it touches. Nothing is live or defaulted: a missing rate or date
leaves conversions unknown and shows an alert. The display currency is presentation
only. It does not change the rates or the arithmetic.

**The decision:** a calculator declines what it does not model, and the page falls
back to the user's net figure. Germany declines at or below €2,000 a month
(Minijob and Midijob), and both calculators leave out the items FEATURES names as
not modelled. A confident net figure for an unmodelled case is the failure this
prevents, because a wrong number reads exactly like a right one.

**The decision:** the German figure is an annual assessment, not monthly
withholding. It estimates the year's income-tax assessment under §32a EStG and
shows it per month. Payslip withholding (Lohnsteuer) is not modelled, so a monthly
payslip can differ from this figure.

An intermediate step, never committed, had Berlin, Munich and Amsterdam take
user-supplied net only, solved equivalent gross only for English destinations and
compared only EUR and GBP. Germany and the Netherlands now calculate pay (with a
switch to the user's own net), solving covers the UK, Germany and the Netherlands,
and any of the catalogue's currencies can be compared.

Closure: `src/lib/finance/money-hub.ts`, `money-hub-catalogue.ts`, `money-hub-fx.ts`,
`money-hub-payroll.ts`, `de-tax-calculator.ts` and `nl-tax-calculator.ts` (each with
a paired test), and `src/features/finance/surfaces/MoneyHubSurface.tsx`.
`money-hub-international.ts` and its test were superseded and moved out of the tree.
Status: committed on `main` 2026-11-05, not deployed. Checked: German figures
against the BMF calculator (Einkommensteuer exactly, Lohnsteuer within the expected
withholding gap) and Dutch figures against ten rows of the Belastingdienst 2026 white
monthly wage tax table, both held as reference tests; two `reviewer` passes, with
their findings applied. Not verified: dark theme, keyboard and screen reader, and
signed-in production. Three authority links (ftb.ca.gov, ato.gov.au, ird.gov.hk)
could not be fetched by automation.

### Money Hub moves to Thoughts as a public page with no personal data — 2026-12-12

Decision: Money Hub is a public page at `/thoughts/money-hub`, pinned on Thoughts. It reads no finance, auth or Supabase data, and its inputs are not saved.

Reason: the owner's ruling was "Thoughts, public, no personal data". A public calculator must not read the owner's finances. The "Copy my Tax & Income & Budget" button, which filled the comparison from the active profile, was dropped rather than kept behind sign-in, and the hidden-figures handling that went with it went too.

Boundary: `src/features/thoughts/MoneyHub.tsx` imports the pure `src/lib/finance/money-hub*` modules and the two tax calculators, and nothing that reads rows. Optional scenario persistence stays open; it needs a schema and privacy decision first.

Closure: on the tree, uncommitted, 2026-12-12; not pushed.

### Drafts are hidden by the database, and a piece is never HTML — 2027-01-01

Decision: a piece with no date is a draft. The access rule on `thoughts` decides who reads it, by the day in the UK. The page only labels it. A piece's text is turned into page elements from a short list of marks, and HTML in it is shown as text.

Reason: a draft hidden only by the page would still be sent to every visitor's browser. The day is the UK's because the database's own clock setting can be changed by the caller. Showing stored HTML would need a cleaning library and a promise that it is never wrong; building elements needs neither.

Boundary: Thoughts is no longer among the lists saved in the browser, since the owner's copy holds drafts. The visit counter skips what the owner opens there, since an address is made of its title. Pictures stay in the public store.

### A shared piece's preview is made at release, not when it is published — 2027-01-02

A chat app reads the page without running it, and GitHub Pages can only hand over files, so each piece needs a file of its own with its words in it (THO-F15). The build asks the database as a visitor, which keeps drafts out. The cost is that a new, renamed or withdrawn piece waits for the next release. If the database does not answer, the release goes on without the files and says so. A function that answers each address was not built: it would put every shared link on another domain.
