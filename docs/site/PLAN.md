# Site plan

Blueprint: [SITE_PLAN.md](../../SITE_PLAN.md). Decisions that bind: [REHAUL_PLAN.md](../../REHAUL_PLAN.md) Part 1.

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
| Real devices | iPhone Safari toolbar and keyboard, iPad split view, Larger mode, 200% zoom. The pin rule re-measures on resize through `ResizeObserver`, which a hidden preview pane pauses, so only the on-load measurement is verified |
| Extreme-height fallback | A document-flow shell for very short windows or high zoom is not built. Build it only if a measured failure needs it |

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

- README clone URL and admin email, SECURITY.md project ref. Applied
  migrations `20260904130000` and `20260911090000` carry the owner email; a
  fork needs its own `admin_users` seed step documented instead.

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
