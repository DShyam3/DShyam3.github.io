# Site history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

## Part 1 — Supabase audit

### Security findings

**S-1 — Storage write policies are open to any authenticated user. LIVE.** — *RESOLVED, migration `20260904110337`*

Verified against the running database. Current policies on `storage.objects`:

```
"Authenticated users can upload photos"     INSERT  TO authenticated  WITH CHECK (bucket_id = 'photos')
"Authenticated users can update photos"     UPDATE  TO authenticated
"Authenticated users can delete photos"     DELETE  TO authenticated
"Authenticated users can upload documents"  INSERT  TO authenticated
"Authenticated users can update documents"  UPDATE  TO authenticated
"Authenticated users can delete documents"  DELETE  TO authenticated
"Authenticated Uploads"                     INSERT  TO public  WITH CHECK (bucket_id = 'site-assets' AND auth.role() = 'authenticated')
```

None of these check `is_admin()`. Email signup is enabled on the project, so anyone who registers an account can upload to `site-assets` and can upload, overwrite, or delete objects in `photos` and `documents`. All three buckets are public-read, which makes this defacement, CV/photo deletion, and free file hosting on the project origin.

`supabase/20260904_secure_storage_object_policies.sql` already contains the correct fix. It is untracked in git and **has not been applied** — the live policies above are the pre-fix ones. Currently there is exactly 1 row in `auth.users`, so there is no evidence of exploitation.

Action: apply the migration, commit it, and separately disable public signup (see S-6).

**S-2 — `is_admin()` hardcodes the admin email.** — *RESOLVED as documentation. The duplication is accepted and now written down accurately in `README.md` (it previously claimed the function reads `VITE_ADMIN_EMAIL`, which it does not). Moving the email into a config table remains an option, not a plan.*

```sql
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$ SELECT auth.jwt() ->> 'email' = 'd.shyam1256@gmail.com'; $$
```

The frontend gates admin UI on `VITE_ADMIN_EMAIL`. These are two independent sources of truth that must be kept in sync by hand. README currently states the function "check[s] the caller's JWT email against `VITE_ADMIN_EMAIL`" — it does not; the value is baked into the function body.

Not a vulnerability today (both values agree). It is a footgun: changing the env var silently gives you a UI that shows admin controls whose writes the database will reject. Either accept the duplication and document it accurately, or move the admin email into a single-row config table the function reads.

The `SET search_path` on this one is correct.

**S-3 — Trigger functions have mutable `search_path`.** — *RESOLVED, migration `20260904110337`*

`public.update_episodes_watched_status` and `public.update_season_watched_status` have no `search_path` pinned. Both are `SECURITY INVOKER` so the impact is limited, but the linter flags them and the fix is one line each. Already included at the bottom of the pending `20260904_*` migration.

**S-4 — `is_admin()` is callable over RPC by `anon` and `authenticated`.** — *RESOLVED as documentation, see the accepted-lints table in `SECURITY.md`.*

Flagged by the linter as `anon_security_definer_function_executable`. This is expected and required — RLS policy expressions are evaluated with the querying role's privileges, so revoking `EXECUTE` from `authenticated` would break every policy on the project. The function returns only a boolean about the caller and leaks nothing.

Action: no change. Document as an accepted lint so it stops looking like an open item.

**S-5 — Leaked password protection disabled; insufficient MFA options.**

Both dashboard settings. With a single admin account, enabling HaveIBeenPwned checking and adding TOTP is cheap and meaningfully raises the bar on the one account that owns everything.

**S-6 — Public signup is enabled on a single-user project.**

There is one intended user. Every other person who can reach the project can create an account, and that account is what S-1 escalates through. Disable email signup in the dashboard (Authentication → Sign In / Providers → disable "Allow new users to sign up"). This is the structural fix; S-1's policy tightening is the defence in depth.

**S-7 — Postgres has outstanding security patches.**

Running `supabase-postgres-15.8.1.030`. Schedule an upgrade window.

**S-8 — `sync_log` is publicly readable.** — *RESOLVED, migration `20260904111858`*

```
"Allow public read access to sync_log"  SELECT  TO public  USING (true)
```

Exposes watchlist sync internals (timestamps, counts, likely error strings) to anonymous visitors. Nothing on the public site renders it. Restrict to `is_admin()`.

**S-9 — `site-assets` bucket has no size limit and no MIME allowlist.** — *RESOLVED, migration `20260904111920`*

`photos` and `documents` both have a 50 MB limit and a MIME allowlist. `site-assets` has `file_size_limit = null` and `allowed_mime_types = null`. Once S-1 lands only the admin can write to it, so this is low severity, but match the other two buckets for consistency.

### Performance findings

**P-1 — 16 tables have overlapping permissive SELECT policies.** — *RESOLVED, migration `20260904111745`*

Every content table carries both:

```
"Public Read Access"  SELECT  TO public         USING (true)
"Admin Write Access"  ALL     TO authenticated  USING (is_admin())
```

`FOR ALL` includes `SELECT`, and the `public` role includes `authenticated`, so for a signed-in user Postgres evaluates both policies on every read. Affected: `articles`, `beliefs`, `books`, `creators`, `inspirations`, `inventory_items`, `links`, `movies`, `photos`, `recipes`, `site_content`, `tv_show_episodes`, `tv_show_seasons`, `tv_shows`, `visited_countries`, `weekly_schedule`.

Fix: split `Admin Write Access` into explicit `INSERT` / `UPDATE` / `DELETE` policies and drop the `ALL`. The SELECT overlap disappears and admin write behaviour is unchanged. Do this as one migration across all 17 tables.

**P-2 — Four foreign keys have no covering index.** — *RESOLVED, migration `20260904111849`*

- `finance_budget_items.category_id`
- `finance_goal_contributions.goal_id`
- `finance_transactions.account_id`
- `weekly_schedule.movie_id`

**P-3 — Duplicate index on `tv_show_episodes`.** — *RESOLVED, migration `20260904111849`*

`episodes_unique_match` and `unique_episode_per_season` are both `UNIQUE (season_id, episode_number)`. Drop one. This is the largest table on the project (7,640 rows, 3.2 MB) so the write cost is real.

Both turned out to be UNIQUE *constraints*, not bare indexes, so the drop had to
go through `ALTER TABLE ... DROP CONSTRAINT`. Safe because both sync paths
upsert with `onConflict: 'season_id,episode_number'` — the column-list form, not
a constraint name — so the surviving constraint satisfies them.

**P-4 — No index on `created_at`, but every read orders by it.**

`useSupabaseTable` defaults to `.order('created_at', { ascending: false })` for every table. No table has an index on `created_at`. Harmless at current row counts (most content tables are under 200 rows); it becomes a real sort cost on `tv_show_episodes` and `finance_transactions` as they grow. Add the index only where the column is actually the sort key in production.

**P-5 — `select('*')` everywhere, no column projection.** — *Watchlist resolved (Phase 5). Collections: the mechanism now exists -- `CollectionConfig.columns` passes a PostgREST select list through `useCollection` -- but measured against production no collection currently needs it. The largest, `inventory_items`, is 79 kB across 143 rows, and its two biggest columns (`image`, `link`) are both rendered on the card. Finance is Phase 7.*

120 `.from(` call sites. The worst two:

- `WatchlistContext` fetches `tv_shows` with `*, tv_show_seasons (*, tv_show_episodes (*))` — the entire 7,640-row episode tree, on every mount of the Watchlist page, to render a grid of posters.
- `Finance.tsx:2079-2095` fires 17 parallel `select('*')` calls on mount, one per finance table.

Fix: project only the columns the view needs; fetch the episode tree lazily when a show's detail dialog opens.

**P-6 — No pagination anywhere.** — *Closed. Deliberately not built while the largest collection was 143 rows / 79 kB, the watchlist's heaviest query was 894 ms cold, and a server-side limit with no "load more" would silently hide items. Revisited 2026-10-06 when finance_transactions passed 3,770 rows: pagination built for the ledger only in `src/integrations/supabase/select-all-pages.ts`. Loads pages ordered by (date, id) with count 'exact'; read is retried once on failure, returns failure never truncation. Other tables stay single reads.*

Outcome: FinanceDataContext.tsx transaction load now uses `select-all-pages.ts`. Since 2026-10-07 the watchlist's library-sized reads do too; see 7.P2 for which reads and why the rest stay single. Other finance reads (transfers, net worth, investment activities, merchant logos) are under 300 rows; revisit if they near 1,000.

**P-7 — `useSupabaseTable` has a silent fallback that re-runs the query.** — *RESOLVED. The fallback is gone; sort columns are declared per collection, so a bad one now fails loudly.*

On a sort error (`42703` / any message containing "column") it retries the whole query without ordering. That is a second round trip triggered by a schema mismatch that should be a build-time error instead. Once collections are config-driven, the sort column is known per collection and the fallback can go.

### Schema hygiene

**H-1 — Migration files are not where the CLI expects them.**

Local `.sql` files sit flat in `supabase/`, not `supabase/migrations/`. `supabase db push` does not manage them. The consequences are visible in the applied history:

| Applied version | Applied name | Local file |
|---|---|---|
| 20260817221404 | secure_content_tables_rls | `20260724_secure_content_tables_rls.sql` |
| 20260817221412 | secure_finance_tables_rls | `20260724_secure_finance_tables_rls.sql` |
| 20260817221725 | revoke_anon_select_truelayer_connection | *(no local file)* |
| — | — | `20260716_finance_relational_schema.sql` *(not in history)* |
| — | — | `20260718_add_truelayer_table.sql` *(not in history)* |
| — | — | `20260725_schedule_watchlist_sync.sql` *(not in history)* |
| — | — | `20260904_secure_storage_object_policies.sql` *(not in history)* |

Timestamps don't match, one applied migration has no file, and four files have no applied record. Migrations have been run ad hoc through the dashboard/MCP rather than through the CLI.

Fix: create `supabase/migrations/`, move the files there with correct timestamps, and reconcile with `supabase migration repair` so the history and the repo agree. From then on, `supabase db push` only.

*Partially addressed.* `supabase/migrations/` now exists and holds the five
Phase 0/1 migrations, each named with the exact version the server recorded. The
legacy flat files are still in `supabase/` and still drifted — `supabase/README.md`
documents which ones were never applied and warns against running them. Full
reconciliation happens as part of the Phase 1.5 baseline.

**H-2 — Legacy blob tables still live.**

`finance_data` (11 rows, key/value blob) and `finance_defaults` predate the relational finance schema. `20260817_secure_legacy_finance_blob_tables_rls.sql` secured them rather than removing them. Verify nothing reads them, then drop.

**H-3 — `creators` table is orphaned.**

Table exists (16 kB, ~0 rows) and the entire `src/components/creators/` folder (6 files, 411 lines) has zero importers. Drop both.

**H-4 — `config.toml` contains only `project_id`.** — *RESOLVED. Local stack config now mirrors production: Postgres 15, signup off, 50 MiB storage cap, `max_rows`.*

No local dev stack config, no auth settings, no seed. If local development is ever wanted, this needs filling in. Low priority.

**H-5 — `inventory_items.description` is unused.** — *RESOLVED by the Phase 4 collection work: the field is collected by the add/edit form and rendered in the detail panel, including as a spec table.*

Null in 141 of 143 rows (59/59 tech-edc, 56/56 wardrobe, 11/11 hygiene, 5/5
sports-gear, 10/12 homelab). Added by migration
`20260716182702_add_description_to_inventory_items` and effectively never
populated. Either the add-dialog never collects it or the field isn't wanted.
Decide before it gets carried into the new collection config — it is a free
deletion if unwanted.

**S-10 — `anon` holds write privileges on every table, including all 19 finance tables.** — *PARTIALLY RESOLVED, migration `20260905160000` (content, watchlist and travel tables only; the 19 finance tables are left for Phase 7)*

Surfaced by the schema dump. Table-level grants (separate from RLS) are:

| Tables | `anon` privileges |
|---|---|
| all 19 `finance_*` | DELETE, INSERT, REFERENCES, TRIGGER, TRUNCATE, UPDATE |
| content + watchlist + travel | the above **plus SELECT** |
| `sync_log`, `visited_cities` | SELECT, REFERENCES, TRIGGER, TRUNCATE, UPDATE |

These are Supabase's defaults for the `public` schema, not something that was
set deliberately. SELECT was revoked on the finance tables at some point; the
write privileges were left.

**Not currently exploitable.** RLS is enabled on all 39 tables and gates
INSERT/UPDATE/DELETE to `is_admin()`, so an anonymous write matches zero rows.
PostgREST also exposes no verb that maps to TRUNCATE.

**Why it still matters:** TRUNCATE is *not* filtered by RLS — Postgres applies
row-level security to SELECT/INSERT/UPDATE/DELETE only. So the grant is a
latent privilege whose only barrier is that no API surface reaches it. Belt and
braces would be `REVOKE ALL ON <finance tables> FROM anon`, so that an RLS
mistake on a finance table cannot become data loss. Low severity, worth a
migration.

**H-7 — The `books` table has two categories meaning the same thing.**

Live data: `completed` (4), `future` (1), `wishlist` (1). `future` and
`wishlist` are plainly the same idea introduced twice.

This only became visible during the Books conversion, because four files had
four different ideas of what the categories were:

| Source | Categories |
|---|---|
| live data | `completed`, `future`, `wishlist` |
| `types/books.ts` | `favourite`, `future` |
| `useBooks` nav | `reading`, `completed`, `wishlist` |
| both dialogs | `favourite`, `future` |

So the "Reading" tab matched nothing, and the single `future` book was
unreachable from any tab except All. `BookCard` also badged every non-favourite
book "To Read", so completed books were mislabelled in the detail dialog.

`collections/books.tsx` now declares the three that exist, which fixes the
visibility and the badge. Merging `future` and `wishlist` is a data migration
plus a naming decision, so it is left for you: pick the survivor, and it is a
one-line `UPDATE` plus a one-line config change.

**H-8 — The Recipes category nav filtered on the wrong column.**

`useRecipes` offered "Personal" and "Reference" tabs and filtered
`category === 'personal' | 'reference'`. But personal-vs-reference is the
separate `is_personal` boolean; `category` holds meal types. Live data is
`main` (2), `breakfast` (2), `desserts` (1), and `is_personal` is true for all
five. So both tabs matched nothing and only "All" worked. The add dialog
compounded it by hardcoding `category: 'main'` whatever was chosen.

`collections/recipes.tsx` facets on the three real meal types, and
`is_personal` drives the card subtitle and detail badge instead of pretending
to be a category. Fixed.

**H-6 — README advertises a `kitchen` inventory category that doesn't exist.** — *RESOLVED: the category exists in `src/collections/inventory.tsx` (empty, but real).*

Live categories are `tech-edc`, `wardrobe`, `homelab`, `hygiene`, `sports-gear`.
Either stale copy or an intended category never added.

---

## Part 2 — Frontend audit

### Duplication, measured

**D-1 — Seven near-identical collection hooks.**

`useBooks`, `useLinks`, `useArticles`, `useRecipes`, `useInspirations`, `usePhotos`, `useBeliefs`. Diffed the first four: identical 50-line structure, only the noun changes.

```
useSupabaseTable<T>(table)
  + useState activeCategory
  + useState searchQuery
  + useMemo filter
  + categories array
  + getCategoryCount
```

~350 lines that should be ~60 plus config.

**D-2 — Parallel component families.**

`books/`, `links/`, `creators/` each ship Card / Grid / CategoryNav / Header / AddDialog / EditDialog. `BookGrid` vs `LinkGrid` differ only in type name, empty-state copy, and grid column classes. `BookCategoryNav` vs `LinkCategoryNav` differ only in type name and whether a `SearchBar` slot exists.

**D-3 — The generic system exists and lost.**

`components/shared/` holds `ItemCard` (247), `ItemGrid` (147), `AddItemDialog` (291), `EditItemDialog` (274) — 959 lines of generic machinery consumed by exactly one page (Inventory). `layout/CategoryNav` (58): also only Inventory. Adoption: 1 of 13 pages.

**D-4 — The detail dialog, by contrast, succeeded.**

`components/cards/CardDetailDialog.tsx` (202 lines) plus its `DetailSection` export is used by BookCard, LinkCard, ItemCard, SeasonEpisodeList, Recipes, Articles, Inspiration. Its prop shape is already the right abstraction:

```
title, subtitle, imageUrl, link, badge   -- shared chrome
onDelete, onSchedule, isScheduled        -- shared actions
children                                 -- the varying body
```

This is the proof the model works. The card *face* is the part that never got the same treatment.

**D-5 — Dead code.**

Zero importers: all of `src/components/creators/` (411 lines), `layout/NavLink.tsx`, `books/BooksHeader.tsx`, `links/LinksHeader.tsx`. Roughly 450 lines.

**D-6 — Oversized files.**

| File | Lines |
|---|---|
| `pages/Finance.tsx` | 12,237 (134 `useState`, ~90 top-level declarations) |
| `pages/Watchlist.tsx` | 1,520 (21 `useState`) |
| `contexts/WatchlistContext.tsx` | 1,445 |
| `components/watchlist/WatchlistDetailDialog.tsx` | 570 |

Finance is 76% of all page code. Watchlist page + context is 2,965 lines for one feature.

### Target architecture

Four layers, dependencies only pointing downward:

```
pages/          route composition only. thin.
collections/    one config per domain. the "what".
components/     cards/, collection/, dot-matrix/, layout/, ui/
features/       things that genuinely aren't a collection: watchlist, travel, finance
lib/            pure functions. no React, no network.
integrations/   supabase, tmdb, truelayer. nothing else knows these exist.
```

Rules:

1. Pages wire; they do not compute.
2. Pure logic never imports React. If a tax calculation needs `useState`, it is in the wrong place.
3. One way to do a thing. One list system, not a generic one plus five bespoke ones.
4. Nothing over ~400 lines without a stated reason.
5. Adding a new section = one config file + one migration. No new components.

### The card system

Composition with slots, not class inheritance. React function components can't inherit `useState`, and single-parent inheritance would force absurd combinations (`PosterScheduleSeasonCard`). Slots give the same reuse with better composition.

Mapping the OOP intuition onto what actually works:

| OOP concept | Implementation |
|---|---|
| base class `Card` | `<EntityCard>` — fixed chrome |
| `BlogCard extends Card` | `<EntityCard variant="text">{<Paragraphs/>}</EntityCard>` |
| override a method | pass a different slot / render prop |
| abstract method | required field on `CollectionConfig<T>` — TS enforces it |
| polymorphism | config registry keyed by collection name |

Two primitives plus one config type:

```
EntityCard          face. variant: poster | tile | text | compact
                    slots: media, title, subtitle, meta, actions, onOpen
CardDetailDialog    already exists. body is a slot.

CollectionConfig<T> table, categories, searchFields, sortColumn,
                    cardVariant, renderCardMeta, renderDetail
```

Each domain becomes a config file rather than a component family:

```
collections/books.ts       ~40 lines
collections/links.ts       ~30 lines
collections/articles.ts    ~35 lines
collections/watchlist.ts   ~80 lines (richest, still just config)
```

Detail-body variation, expressed as config rather than subclasses:

| Collection | Card face | Detail body |
|---|---|---|
| Links | tile | none |
| Inventory | tile | spec list |
| Books | poster | blurb + progress |
| Articles | text | paragraphs |
| Recipes | text | ingredients + method |
| Photos | poster | full image |
| Watchlist | poster | seasons + episodes + schedule |

### The filter layer

Watchlist's 21 `useState` include seven that are pure filter state: `selectedCategory`, `searchQuery`, `hideCompleted`, `selectedPlatform`, `selectedGenre`, `selectedStatus`, `sortOrder`. That is the same concept as Books' `activeCategory` + `searchQuery`, just with more facets.

One hook covers the whole site:

```
useCollection<T>(config)
  -> items (filtered), all, filters, setFilter, counts,
     add, update, remove, loading
```

Books uses one facet, Watchlist uses six. Same hook. This retires D-1 *and* a third of Watchlist's local state.

### Watchlist decomposition

| Concern | Now | Target |
|---|---|---|
| Filters (7 state vars) | inline in page | `useCollection` — shared |
| TMDB search + add flow | inline in page | `features/watchlist/AddFromTMDB.tsx` |
| Sync loop | `WatchlistContext` (1,445 lines) | `features/watchlist/sync.ts` — pure functions the context calls |
| Schedule view | `ScheduleItem` + `WeeklySchedule` (417) | unchanged, already fine |

`WatchlistContext.syncWatchlist` is hand-mirrored in `supabase/functions/watchlist-cron-sync/index.ts`. The duplication is deliberate and documented (no shared module between Deno and the browser bundle). Extracting the shared logic into dependency-free pure functions — taking data in, returning intended writes out — would let both sides call the same shape even if the file is physically copied, keeping them in lockstep by structure instead of by comment.

### Finance containment

Finance is a separate rehaul. For now, contain rather than move or delete:

**Chosen approach:** move `pages/Finance.tsx` → `features/finance/FinancePage.tsx`, keep it lazy-routed, and enforce a boundary — nothing outside `features/finance/` may import from it, and it may import only from `lib/`, `ui/`, and `integrations/`.

Rejected alternatives:

- *Branch without Finance.* Cleaner headspace, but Finance imports `Header`, `Footer`, `DotMatrixText`, `useAuth`, and `use-toast`, all of which the rehaul touches. Every one becomes a merge conflict on the way back.
- *Delete from the branch.* Only sensible if Finance is to be rewritten from scratch afterwards.

Work still happens on a branch (`refactor/core-structure`); Finance simply isn't deleted on it.

---

## Part 3 — Phased plan

### Phase 0 — Ship what's already written — **DONE**

1. ~~Apply `20260904_secure_storage_object_policies.sql`~~ — applied as
   `20260904110337`. Verified: all seven storage write policies now check
   `is_admin()`; the three public-read policies are untouched; both trigger
   functions have `search_path = public, pg_temp`.
2. **Disable public signup in the dashboard (S-6)** — *still outstanding, needs
   the dashboard.*
3. ~~Commit the untracked security work~~ — commit `5229fa9d` on
   `feature/finance-page`: CSP plugin, referrer meta, frame guard,
   `SECURITY.md`, storage migration.

Note: this landed on `feature/finance-page`, which is 21 commits ahead of
`main`. If that branch isn't merging soon, cherry-pick `5229fa9d` onto `main`
so the hardening ships independently of the finance work.

### Phase 1 — Supabase quick wins — **DONE**

1. ~~Split `FOR ALL` admin policies~~ — `20260904111745`, 16 tables (not 17;
   the finance tables have no public-read policy so they never overlapped).
   Verified exactly one policy per (table, command).
2. ~~Add the four missing FK indexes~~ — `20260904111849`.
3. ~~Drop the duplicate `tv_show_episodes` index~~ — `20260904111849`, as a
   constraint drop.
4. ~~Restrict `sync_log` SELECT to `is_admin()`~~ — `20260904111858`. Checked
   first that every consumer sits behind an `isAdmin` gate
   (`Watchlist.tsx:549`, `:643`).
5. ~~Size limit and MIME allowlist on `site-assets`~~ — `20260904111920`,
   allowlist derived from what the bucket actually holds.
6. ~~Move migrations into `supabase/migrations/`~~ — partial; see H-1. Full
   reconciliation moves to Phase 1.5.
7. **Enable leaked-password protection and TOTP MFA (S-5)** — *outstanding,
   dashboard.*
8. **Schedule the Postgres upgrade (S-7)** — *outstanding, dashboard.*

**Advisor state after Phase 1:** `multiple_permissive_policies`,
`unindexed_foreign_keys`, `duplicate_index` and `function_search_path_mutable`
all cleared. Remaining: the two accepted `is_admin` RPC lints (S-4), the three
dashboard items above, and four `unused_index` INFO lints for the FK indexes
just created — expected, they clear once queries hit them.

### Phase 1.5 — Declarative schemas — **DONE**

1. ~~Start Docker~~ — done; CLI linked to the project.
2. ~~Dump and split into per-collection files~~ — 17 files in
   `supabase/schemas/`. Verified lossless: 491 statements in the production
   dump, 491 in the files, identical as sets.
3. ~~Baseline migration~~ — `20260904130000_baseline.sql`. Contains the public
   schema dump, plus storage buckets/policies and the pg_cron job (neither is
   covered by a `public` dump), plus an explicit REVOKE section.
4. ~~Reconcile history~~ — baseline marked applied, the 20 superseded versions
   marked reverted. `migration list` now shows one entry, local and remote.
   `db push --dry-run` reports up to date.
5. ~~Delete legacy flat files~~ — removed; they remain in git history.
6. ~~Verify~~ — `db diff --linked` reports **no schema changes**. The repo can
   now rebuild the database from empty.

**Two things the process surfaced that the audit had wrong:**

- `20260725_schedule_watchlist_sync.sql` *was* applied — the cron job
  `watchlist-daily-sync` runs at 06:00 daily. It was applied without being
  recorded in migration history, not skipped. H-1's list of "never applied"
  files overstated the case for this one.
- `pg_dump` emits `GRANT` but never `REVOKE`, so the first baseline attempt
  diffed against production with 30 stray revokes. Section 4 of the baseline
  restores them explicitly. Worth remembering: any future privilege revocation
  will not round-trip through the differ either.

Workflow from here: edit the schema file, `db diff -f <name>`, **read** the
generated migration, `db push`. The differ does not handle RLS policy renames
or DML, and this schema is mostly RLS — treat generated migrations as drafts.

### Phase 2 — Delete dead code

Branch `refactor/core-structure`. Remove `src/components/creators/`, `layout/NavLink.tsx`, `books/BooksHeader.tsx`, `links/LinksHeader.tsx`. Drop the `creators` table (H-3). Verify `finance_data` / `finance_defaults` are unread and drop them (H-2).

Zero behaviour change. ~450 frontend lines, 2 tables.

### Phase 3 — Build the system, convert one page

1. Write `CollectionConfig<T>` type.
2. Write `useCollection<T>(config)`.
3. Write `EntityCard` with the four face variants.
4. Write `CollectionPage` (header + filter bar + grid + add button).
5. Convert **Links only** — smallest page, 60 lines, two components.

This is the decision point. If the slot API feels awkward on Links, it is far cheaper to find out at 200 lines than at 1,200. Do not proceed to Phase 4 until Links is converted and looks identical to today.

### Phase 4 — Convert the rest — **DONE**

All eight collections are one file in `src/collections/`, and all eight pages
are six lines. Card variants settled at five — `tile`, `poster`, `square`,
`feature`, `text` — shared rather than one per page.

Config grew five options along the way, each earned by a real page and each
reusable: `externalSearch` (Books/Google Books, and the watchlist's TMDB flow
later), `file` fields with `uploadFile` (Photos), `groupBy` (Inventory's
wardrobe sections), `sortOptions` with `hiddenWhen`, `summary`, plus
`facets[].includeAll` / `defaultValue` and `adminOnly`.

Three broken category navs found and fixed on the way — Books (H-7), Recipes
(H-8) and Links' dead search box — all the same root cause: the category list
living in three or four places at once.

### Phase 5 — Watchlist — **DONE**

1. ~~Adopt `useCollection` for the filter layer~~ — **not done, deliberately.**
   `useCollection` reads through `useSupabaseTable`; the watchlist's data comes
   from its own context with sync, episode tracking and favourites attached.
   Forcing it through would have bent the collection model to fit one page.
   The filters stay in the page.
2. ~~Extract the TMDB add flow~~ — one `TmdbSearchDialog` now serves both the
   watchlist and favourites add flows, which were ~340 lines of duplicated
   markup differing only in the click handler and the row's status badges.
3. ~~Extract sync into pure functions~~ — `sync-logic.ts` holds the decisions
   (`getPlatform`, `buildCommonUpdates` / `buildMovieUpdates` /
   `buildShowUpdates`). `getPlatform` had been duplicated verbatim in the Deno
   cron function; both sides now point at each other.
4. ~~Make the episode tree lazy~~ — the mount query drops from all ~7,600
   episode rows in full (474 kB) to three columns (67 kB), with
   `loadShowEpisodes(showId)` fetching the rest when a dialog opens.
5. ~~Split `WatchlistDetailDialog`~~ — `WatchlistDetailParts` holds the
   fragments its mobile and desktop layouts had been copy-pasting.

Plus the `features/` co-location covering watchlist, travel and finance.

**H-9 — the series-status pill ignored TMDB's spelling of "Canceled".** Both
layouts matched `'Cancelled'` only, so the 21 shows TMDB marks `Canceled`
rendered the pill with no background colour. Fixed in `WatchlistDetailParts`.

Watchlist page + context: 3,047 → 2,799 lines, with the dialogs, sync
decisions and shared fragments now in named modules rather than inline.

### Phase 6 — Finance containment — **DONE**

Moved to `features/finance/` as part of the Phase 5 co-location. Boundary
only; no internal changes. Phase 7 remains untouched.

#### 7.E-pre00 What the ship-check says, and the one finding that is wrong

`npm run ship-check` after the phase: **99/100, security 100/100, zero
blockers.**

Its one HIGH is a false positive worth writing down so it is not re-diagnosed
every time. It reports "potential N+1 queries" in `FinanceDataContext.tsx`,
matching on a `.map(` near an `await supabase`. Every one of those is the
opposite of an N+1 — a single batched upsert whose *argument* is built by
mapping the list:

```ts
await supabase.from('finance_transactions').upsert(txList.map(t => ({ ... })));
```

One query for the whole list, not one per row. Checked directly: no awaited
query sits inside a loop body in `FinanceDataContext.tsx`, `useTrueLayer.ts` or
`truelayer-sync`.

Its MEDIUM about oversized files still names `FinancePage.tsx`, now 2,400 lines
rather than 12,335. The remaining bulk is dialogs, which move to their surfaces
if that number ever needs to come down further.


#### 7.E-pre0 Perceived speed is not the same as speed

Measured on a clean mount, the eighteen queries all start within 16 ms of each
other and the whole batch is done in 261 ms. (A dev measurement of 1,321 ms was
two StrictMode mounts and the gap between them.) The floor is one round trip to
eu-west-2, median 133 ms, so the theoretical best is around 150 ms: collapsing
eighteen queries into one RPC would save roughly 110 ms.

That is not what the page felt like, and 110 ms is not why. Removing the
localStorage cache in 7.3b meant state starts at its defaults, and nothing gated
rendering on the fetch — so every figure painted **£0.00** for the length of the
mount and then snapped to the real value. A hero reading £0.00 and jumping to
the real total reads as the page being *wrong* before it is slow, which costs far
more than the 110 ms an RPC would buy back.

So the fix is a first-load flag rather than a faster query. `loadingDb` cannot
serve: it is false before the fetch starts as well as after it ends. `hasLoaded`
is false until the first fetch returns, and the heroes render skeletons sized to
the figures they replace, so nothing shifts when the numbers arrive.

The RPC is still available if the round trip ever matters. It does not yet.


### Schema organisation

#### One schema file per collection (yes)

Books, links, articles and inventory are **already separate tables**. The
question was only about file grouping. Files are free, and grouping them defeats
"easy to find things", so the declarative layout is one file per collection:

```
supabase/schemas/
  00_extensions.sql
  01_auth_helpers.sql      is_admin()
  10_books.sql
  11_links.sql
  12_articles.sql
  13_recipes.sql
  14_inspirations.sql
  15_photos.sql
  16_beliefs.sql
  17_inventory.sql
  18_site_content.sql
  20_watchlist.sql         movies + shows + seasons + episodes + schedule
  30_travel.sql            visited_countries + visited_cities
  40_finance.sql           the 23 finance_* tables
```

Watchlist, travel and finance stay grouped because those tables are one graph
joined by real foreign keys — splitting them across files buys nothing and
creates ordering problems. Numeric prefixes handle dependency order (schema
files run lexicographically); `[db.migrations] schema_paths` in `config.toml`
can pin a custom order if that stops being enough.

This mirrors `collections/books.ts`, `collections/links.ts` on the frontend:
same domain, same filename, both layers.

Two things stay as hand-written migrations because they don't round-trip through
the differ: `storage.objects` policies and the pg_cron schedule.

#### Splitting inventory into per-category tables (no)

Considered splitting `inventory_items` into `wardrobe`, `kitchen`, `tech` etc.
The data says no:

| Category | Rows | Subcats | Null brand | Null price | Null link |
|---|---|---|---|---|---|
| tech-edc | 59 | 0 | 0 | 0 | 0 |
| wardrobe | 56 | 17 | 0 | 0 | 0 |
| homelab | 12 | 2 | 0 | 0 | 0 |
| hygiene | 11 | 0 | 0 | 0 | 0 |
| sports-gear | 5 | 0 | 0 | 0 | 0 |

Every category uses every column, with zero nulls in `brand`, `price` and
`link`. Five tables would have identical columns.

**The rule: split when the _shape_ differs, not when a _value_ differs.**
Wardrobe and homelab are different values of `category`, not different shapes.

Splitting would cost: 20 RLS policies instead of 4; five TypeScript types, five
configs and five hooks — reintroducing in the database exactly the duplication
being deleted from the frontend; a migration plus policies plus config to add a
category instead of one INSERT; a five-way UNION for "search all inventory"; and
it breaks `useCollection` / `CollectionConfig`, which assume one table per
collection with category as a facet. At 142 rows there is no performance
argument either way.

It would be right if wardrobe needed `size`/`fabric`/`fit` and homelab needed
`wattage`/`rack_units`/`ports` with nothing shared. Then separate tables, or a
`JSONB attributes` column. Neither applies.

The existing `category` → `subcategory` hierarchy is already the right shape and
generalises: `CollectionConfig` should support an optional second facet level.
Books and Links won't use it; Inventory and Watchlist will.

---



---

### Public UK edition — a public version leaves no personal data in the code (2026-09-24)

**Owner decision 2026-09-24: a public version would be UK-only; everything
specific to one person was removed from code.** The codebase now holds no
credentials, no personal bank details, no employer names in hard-coded lists,
no hand-kept provider names, and no analytics configuration. All of these shift
to either environment variables (VITE_ADMIN_EMAIL required for deploy), a single
site configuration file (`src/config/site.json`), or server-side allowlists in
Supabase secrets.

The reasons bind the implementation:

- **No hard-coded personal data, so a public fork reads as generic from day one.**
  A different owner changes only config files, not code. Employer logos come from
  their own experience/education rows; bank colours from TrueLayer (the provider
  already chosen). Default budget categories are UK-wide (Energy, Council Tax,
  etc.), not this owner's subscriptions. Payslip parser recognises 60+ line types
  instead of 3, and derives neither employer pension nor employer NI as the
  employee's. Analytics only appears when an id is set; the privacy notice says
  "None." otherwise.

- **Edge functions stay portable through centralised CORS and OAuth configuration.**
  SITE_ORIGIN as a Supabase function secret means a fork can move the live site
  later without editing code. TrueLayer OAuth and function CORS read it at
  request time via `supabase/functions/_shared/site-origins.ts` (13 Deno tests).
  Without SITE_ORIGIN set, production origins get no Access-Control-Allow-Origin
  (fail closed, never null).

- **Site identity lives in one file.** `src/config/site.json` holds name, title,
  tagline, role, description, location, URL, socials, CV filename and about
  fallbacks. Header, footer, opening sequence, home page, privacy notice,
  index.html meta tags (via a Vite plugin), OG-image and logo-fetch scripts all
  read it. A fork changes one file, not twenty.

**The parser never derives "other deductions" — 2026-09-24.** Payslip parsing
tried and reverted in the same session: gross − net − named deductions "confirmed"
by a stated Total Deductions. The reviewer showed the check reduces to gross −
net == total, which is true on almost any payslip, so an unlabelled student loan
("SLC Repayment") or pension ("LGPS") became "other" and the payslip then
reconciled, removing the only warning. An unreconciled payslip that asks a person
is the better failure. The parser now reads bare "NI", "Ees/EE NI", "Stud Loan",
"SL Plan N", "Total Pay", "Net Payable", and correctly distinguishes employer
NI in all its forms; it does not invent deductions (92 parser tests).


**Watching plans belong in News; display size is a reading preference — 2026-09-23.**

Your Week now places today's and planned days beside watchlist news, with a full
calendar available on expansion. This replaces the separate Schedule view and
keeps planning near the titles that prompt it. News and Library share poster
anatomy and scheduling controls instead of maintaining parallel card layouts.

Standard/Larger replaces TV mode. Resolution cannot establish viewing distance,
and the preference now changes reading size while keeping native keyboard
behavior; the custom spatial-navigation layer is removed. The fixed slim frame
and compact Library controls supersede the earlier scrolling-toolbar decision.

### Footer optical spacing (2026-09-24)

The owner requested spacing that accounts for unequal side-label widths.
London and the clock therefore sit in the remaining flex space between the
copyright label and credit, giving equal blank gaps on either side rather
than centring on the page midpoint in an equal-column grid. The credit uses
two separate text spans, stacked at 768–1023px and in one row from 1024px;
the phone credit remains hidden.

### Layout containment — the middle card (2026-09-25)

**One vertical scroller per route, the middle card.** Nested vertical scroll is
allowed only for deliberate sibling panes (Travel's list, the Transactions
details, Updates at 1280px+, the holiday tracker at 1024px+) and temporary
overlays. Why: capped lists inside a scrolling page gave two scroll positions,
and heights guessed from `100vh - 22rem` broke whenever the chrome changed.

**Frame from 768px, frameless below.** Why: a frame on a phone doubles the
gutter.

**Toolbars live inside the card.** They pin only from 768px and at ≤25% of the
card's height; AppShell measures this with ResizeObserver and publishes
`data-toolbar-pin`, `--toolbar-h` and `--frame-h`. Why: CSS cannot read how
controls wrap. Inspiration's filters wrap to 291px (34% of the card) at 768×1024,
and a self-scrolling toolbar hides filters.

**Travel is a "workspace" only at ≥1024px wide and ≥600px tall.** Why: the shell
switched off scrolling from 768px while Travel stacked through 1023px, so content
was unreachable. Measured at 900×1000: main was 858px, content 1985px, overflow
hidden. The height floor stops a short laptop window pinning a map with no room
left for the list.

**Payday folded into the Tax & Income summary; the gross package stays in the
compensation card.** The figure is described as modelled, not as money received.

**LAYOUT_CONTAINMENT_PLAN.md folded into REHAUL_PLAN.md and deleted.** Why: the
project keeps six documents with one job each.

### Card corners — unified on `rounded-lg` — 2026-09-30

**Every card and content container uses `rounded-lg` (14px), following the
`--radius` token.**

The corner radius is set by Tailwind's size classes. `rounded-lg` follows the
site's `--radius` token at 14px, while `rounded-xl` was Tailwind's fixed 12px.
The xl corners were actually smaller. Unifying on lg eliminates the choice and
keeps all surfaces consistent. Affects 143 locations across the codebase.

### Public direction — self-host template — 2026-09-30

**The site stays single-user. The demo profile does not expose finance data to
anonymous readers. Hosted multi-user is not pursued.**

A public multi-user hosted version would require per-owner RLS policies on every
finance table and profile-scoped document isolation. A self-host template
requires none of that — the single-user RLS stays as-is (`is_admin()` on every
table). Keeping the demo profile private (`no` on anon finance reads) settles
both the "Public demo profile" decision and the "Hosted multi-user vs
self-host" decision. If multi-user is revisited later, it becomes a question
about adding an auth dimension, not about this site.

### Deploy record — 2026-10-07 and 2026-10-08

Deployed 2026-10-07: `056afb97`, `e9a72a7a`, `531561f0`, `48e70a23`, with migrations
`20261006090000` and `20261006220926`. Live: finance loading recovery, recurring
review, payslip reconciliation, ledger and watchlist pagination, the three-part
nightly sync. The 7 Oct incident was a client-side network stall in Chrome: edge
logs show the profile request never reached Supabase.

Deployed 2026-10-08: `c081b08a` and `55269ec5` on `0d04bd24`, Pages run
37739685661. Live DB: migration `20261008090000_finance_recurring_paid_period.sql`
(nullable `paid_for_due_date`, no backfill, anon grants 0). All 11 live bills lack
`last_paid_date`, so no early credit was lost. `watchlist-cron-sync` is v13.

### Compact collection controls — 2026-10-20

Collections use the Watchlist Library’s compact toolbar pattern: the primary
category remains visible as a dropdown, while secondary facets open from
Filters. This closes the tall wrapping-toolbar decision without hiding options
in a horizontally scrolling strip. The existing measured pin rule still lets
the band scroll away when it would consume too much of the card frame.
The earlier local browser check on 2026-10-13 measured Inspiration’s toolbar at
142px at 768×1024, replacing the four-row, 291px layout recorded in the plan.
The isolated release merged through PR #2 on 2026-10-20 (code `fe83fe54`,
merge `799d8358`). Both CI runs pass;
[Pages run 39380259371](https://github.com/DShyam3/DShyam3.github.io/actions/runs/39380259371)
succeeded. The live Inventory page shows the compact toolbar and 13 EDC items
with brands and no wishlist item. Live authenticated writes remain unverified.

### Admin check once per statement — every RLS policy wraps `is_admin()` — 2026-10-24

**Every policy that asks `public.is_admin()` asks it as `(SELECT public.is_admin())`. The test in `src/integrations/supabase/rls-admin-check.test.ts` fails when one does not.**

`is_admin()` is `LANGUAGE sql STABLE SECURITY DEFINER` with a pinned `search_path`, so Postgres cannot inline it. Written bare in a policy, it is called once for every row the policy tests. Wrapped in a scalar subquery, it becomes an InitPlan: at most once per statement, with every row reusing the result. The answer is the same either way, which is why a bare call slips back in unnoticed; the only symptom is a large read getting slower. The test replays the migrations to get the text each policy holds last, and checks `schemas/` on its own, because the `storage.objects` policies exist only in migrations.

Measured locally, not on hosted: a 5,000-row authenticated read of finance transactions went from a median of 1,051 ms to 276 ms (`performance/README.md`). The control drifted by up to about 20% between runs.

The trade-off that was feared did not reproduce. The worry was that a wrapped call would be paid by a statement that touches no rows, or by a per-row trigger that fires for one row. The InitPlan is lazy: when no row reaches the policy it never runs (EXPLAIN ANALYZE shows "never executed"), and when one row does, it runs once per clause, as the bare form did. The wrapped form never makes more calls than the bare one.

The migrations refuse to run unless every targeted policy reads exactly as the scan expected, because `ALTER POLICY` replaces the whole expression and would otherwise silently overwrite a policy edited since. After the rewrite they check again: no policy may still call the function bare, and the public schema must hold exactly 145 wrapped clauses (`20261024120000`). The storage migration (`20261024130000`) applies the same two checks to the 14 `storage.objects` policies.

Reached hosted on 2026-10-24 through the Supabase `execute_sql` tool, not the CLI. The container had no CLI credentials, and `apply_migration` would have stamped its own version. The statements were the committed files, byte for byte (md5 checked inside the same transaction), and `supabase_migrations.schema_migrations` records them at the repo versions. Afterwards hosted had 93 admin-gated public policies and 14 storage policies, all wrapped, none bare. In rolled-back simulations, anon and a non-admin read none of the 46 finance documents and cannot upload; a non-admin reads none of 3,862 transactions; an admin reads all of both. Commits `7eb053d` (migrations, schemas, test, docs) and `41ee3ff` (hosted record) are on `claude/friendly-feynman-phs5om`, pushed and not merged; Pages still deploys `55c2341`.

### Table grants are least-privilege by default — 2026-10-24

**`authenticated` holds SELECT, INSERT, UPDATE and DELETE on public tables, never TRUNCATE, REFERENCES or TRIGGER.** Supabase's default privileges had given every table `postgres` created ALL to `authenticated`, and 50 public tables kept it. TRUNCATE is the one that matters: Postgres applies row-level security to the four data verbs but not to TRUNCATE, so the grant is the only guard against an RLS mistake becoming data loss. REFERENCES and TRIGGER matter only for DDL. Nothing in the app needs the three as `authenticated`: edge functions connect as service_role, and the local PostgREST checks pass on the four verbs alone.

**The two TrueLayer tables get no grant at all, not even the four verbs.** `finance_truelayer_connection` stores the bank's access and refresh tokens in plain columns, and `finance_truelayer_oauth_states` holds the OAuth state. Every query on either is in `truelayer-sync`, on the service_role client; `src/` has no runtime query on either, and no view, invoker-rights function or realtime publication reads them. So the `authenticated` grant enabled one thing: an admin JWT reading bank tokens through PostgREST. The grant is removed rather than narrowed. Their RLS policies stay, inert, because with no grant they are never reached. Deleting a profile still cascades into both, since referential actions run as the table owner. The owner approved this on 2026-10-24.

**The default changes too, not only the 50 tables.** Narrowing the existing tables alone would let the next table inherit ALL again. New `postgres`-owned tables now start from an allowlist: `authenticated` gets the four data verbs and `anon` gets nothing. A public-read table grants `anon` `SELECT` in its own schema file, so the default need not hand it out to every table, and a table that forgets the grant is unreadable to anon rather than readable. The same default is how `finance_merchant_logos` got anon TRUNCATE. Only the `postgres` defaults change, because `supabase_admin`'s cannot be altered from `postgres` on hosted.

**The defaults are an allowlist rather than a denylist, on purpose.** A REVOKE of TRUNCATE, REFERENCES and TRIGGER from the image's ALL would leave whatever Postgres adds to ALL later. Postgres 17 added MAINTAIN, which covers VACUUM, ANALYZE and LOCK TABLE, so a denylist would hand that to `authenticated` on every new table after an upgrade. The 50 existing tables take the same shape: REVOKE ALL, then the four verbs (or nothing).

**The post-check reads catalog ACLs and fails closed.** `information_schema` shows only grants to roles the current user holds, so the check reads `relacl`, `has_table_privilege`, `has_any_column_privilege` and `pg_default_acl`. It rolls back the whole migration if a listed table's `authenticated` ACL is not exactly the four verbs, or not empty for the two TrueLayer tables (checked as effective privilege, so a grant through PUBLIC or a role membership counts). It also rolls back if any table in `public` still gives `authenticated` or `anon` TRUNCATE, REFERENCES or TRIGGER, or if the default privileges go beyond the allowlist: a global row (which a per-schema REVOKE cannot narrow), a PUBLIC entry, anything for `anon`, or anything for `authenticated` beyond the four verbs.

**The schema files carry the same grants.** A build from `supabase/schemas/` alone gives `anon` and `authenticated` the same effective privileges as the migrated database on every public relation that builds. That build still stops on nine statements (the schemas-cannot-rebuild item in REHAUL_PLAN.md), so the comparison covers what does build.

Status: applied to hosted on 2026-10-24 with `supabase db push` from `claude/compassionate-faraday-6b9xwn` (commit `a9d0d9f`), after a dry run that listed exactly `20261024140000` and `20261024150000`. Both are recorded in `supabase_migrations.schema_migrations`, and hosted now ends at `20261024150000`. Verified read-only afterwards: the catalog, and anon and admin access simulated in SQL. A live HTTP check was not run. `20261024140000` takes `anon`'s privileges and the public read policy off `finance_merchant_logos`. `20261024150000` narrows `authenticated` everywhere and fails closed unless 140000 has run first.

### Unused dependencies are removed when an advisory lands — 2026-10-24

**A vulnerable package that nothing imports is removed, not upgraded.** GHSA-mrhx-c7xc-m3w5 reported `zod@3.25.76` on 2026-10-24, fixed in 4.6.6, which is a major version. The options were an exposure analysis plus a validated migration, or removal. A search of `src/`, `supabase/`, `scripts/` and `performance/` found no import of `zod`, `react-hook-form` or `@hookform/resolvers`, so all three came out (`2cdb02f8`). With no caller there was nothing to analyse for exposure and nothing to migrate.

**Search for imports before scoping an advisory.** If nothing imports the package, removal closes it without a migration. If something does, the exposure analysis and the upgrade are scoped against that caller. `npm audit` (zero vulnerabilities, 2026-10-24) is the check on the removal; no scanner had been re-run on it when this was recorded.

### A stored date is a calendar day, not an instant — 2026-10-24

**A stored `YYYY-MM-DD` is a calendar day. It is read from its own parts (`calendarParts` in `src/lib/finance/dates.ts`), an instant is read at its local day (`localCalendarDay`), and a bare date string is never passed to `new Date` and then read with local getters.**

`new Date('2026-08-28')` is UTC midnight, so a local getter names the day before anywhere west of UTC. Comparing that instant with a local midnight misfired the other way, in London during BST and east of UTC. What it broke, all fixed in `6e146826` and `b02eb1d5`: leave booked a day early, 6 April in the wrong tax year, a student-loan write-off a year early, leave counted toward the wrong year, a release dated 1 January given the previous year in three places (one of them persisted as `release_year`), and a debt rate period starting on the 1st applied a month late in London.

Three rules follow. An impossible day such as `2026-02-30` is unknown, not rolled into March. Holiday ranges step by epoch day, so a clock change inside one does not move its end; a free-text range is clamped to its month's end, and a segment that starts past it is dropped. "Today" in the alerts is the device's local day.

The owner asked whether the site should simply run on UK time. In London the old code was already right, apart from the BST rate-period bug. The fix keeps that behaviour and stops a stored day shifting on a device set to another zone: a date reads the same day everywhere, and "today" is the day the viewer is in.

Verified by the suite under UTC, Europe/London, America/Los_Angeles and Pacific/Auckland (1,325 tests; Los Angeles had 21 failures before the fix). Not checked on a live non-UK device.

### Stored links and uploads are checked in the browser — 2026-10-25

**The server keeps the administrator gate and the bucket's MIME allowlist. What a link is, and what a file is, is decided in the browser.** A saved URL becomes an `href` only if it parses as an absolute http, https or mailto address (`safeHref`, `src/lib/safe-url.ts`). An upload is sniffed from its first 32 bytes against the kinds its uploader accepts (`src/lib/file-signature.ts`) and sent as a Blob typed from those bytes.

The alternative was a CHECK constraint on the link columns and a signature check in an Edge Function. Both are stronger, and neither was added. The only writer of either is the administrator, and every write is behind `is_admin()`, so a server check would guard against the one party the policy already trusts. That holds while there is one writer. A second admin, or a function that writes a link for a user, is the point to move the checks server-side.

A Blob is how the stored type gets set. supabase-js sends a Blob as a form part typed by the Blob and ignores `contentType` for it. Sending the original File would store the type the browser guessed from the name, so a PNG named `.jpg` was stored as `image/jpeg`. Verified on the local stack: it is now stored as `image/png`, and a PDF typed `text/plain` is stored as `application/pdf`.

SVG is refused from the two public buckets that do not need it (`20261024170000`). An SVG is a document, and a browser that opens its public URL runs its script. The allowlist does not reach existing objects, so three SVGs in `site-assets` still serve. Deleting them is the owner's call, recorded in REHAUL_PLAN.md. Not checked on the live site signed in.

### Admin sign-in: two-factor enforced once enrolled, leaked-password protection accepted off — 2026-10-25

Two decisions, both made by the owner on 2026-10-25.

**Two-factor is enforced by `is_admin()` only once the administrator has a verified TOTP factor, not unconditionally.** An unconditional aal2 rule would have locked the owner out on the day it landed: no factor, so no code, so no admin. Tying the rule to a verified factor leaves the account behaving as before until enrolment, and enrolment is the step that switches the rule on. The trade-off is that deleting the factor row returns the account to password-only sign-in. That needs dashboard or SQL access, which is the owner's own path, and it is the recovery path.

**A stolen password cannot strip the factor.** Once a verified factor exists, GoTrue refuses to unenrol or add a factor from an `aal1` session. This was checked on the local stack, not on hosted. Without that refusal the conditional rule would be only as strong as the password.

**Leaked-password protection stays off.** The HaveIBeenPwned check is offered on the Pro plan and above only, and the organisation is on Free. The owner accepts the risk and stays on Free. The reasoning: the account is the single administrator, every write is gated by `admin_users` through `is_admin()`, and public signup is to be turned off. The lint is recorded as accepted in SECURITY.md.

Status: `20261025200000_drop_pgjwt` and `20261025200100_is_admin_requires_aal2_when_enrolled` are applied to hosted with `supabase db push`; the dry run listed exactly those two. pgjwt went in the same change because nothing called it and it blocked the Postgres 17 upgrade. The code (`ab0b759e`) was pushed straight to `main` and deployed to Pages (`60f807b5`, run 40235011253) the same day; nothing changes for the owner until they enrol. Later that day, from the dashboard: signup turned off, TOTP confirmed enabled, "Limit duration of AAL1 sessions" turned on, Postgres upgraded 15.8.1.030 → 17.11.0.003.

### Cleaned card images: our own copies, a browser cut-out with no model, and gates that keep a doubtful shot whole — 2026-11-27

Four decisions, each with its reason:

1. **Copies sit in our own public bucket (`item-images`), not hotlinked from the shop or the link's site.** A hotlink breaks when the source moves, and a shop's white studio background shows as a white square on the dark theme. One move fixes both. The space is negligible: 153 copies measured 3.5 MB locally (average 23 KB, largest 113 KB). Visitors only read copies; the owner's browser writes them, indexed by `public.image_cache`.

2. **The background is removed by a deterministic flood fill from the image border, with colour-to-alpha for soft shadows, not by a model, and it runs in the owner's browser.** A model may not compute, and a cut-out's result is a figure the owner must be able to trust and reproduce. The browser is the place to decode: 78 of 144 sources are WebP and 21 are AVIF, which browsers decode and a small edge-function CPU budget does not reliably handle (one local request hit it). This is the same stance as extraction running in the browser: the file is handled where the owner already is.

3. **A cut-out is refused, and the shot is kept whole, when the evidence is doubtful.** The gates were set on the real inventory images. Keep whole when the "shadow" covers more than 5% of the frame (an AirPods case measured 32%; real shadows stay under 0.5%). Keep whole when more than 60% of the edge against the backdrop is soft: a black sandal on a pale sweep measured 0.48, and a chair on grey with a white floor box 0.71, so 0.6 sits between a clean edge and a soft one. Keep whole when an enclosed backdrop-coloured patch is 3% or more of the frame (Heroclip's opening measured 3.9%; a white label on a cream tube 1.3%). Enclosed holes are never removed: nothing tells a carabiner's opening from the white stripes on a sandal, so a whole shot on a plate is the safe answer. Busy or coloured photographs are left as they are.

4. **A replacement picture comes from the item's own page, not an image-search API.** Every inventory item has a product link, so the page is the source already in hand. A search API needs an account and a key, which is the owner's call. The function identifies itself honestly as `DShyamImageCache/1.0`. Shops that refuse non-browser requests cannot be read: Superdrug answered 403, Apple 503 and Lululemon 403 in local tests. Those pictures stay broken and show the existing "Image no longer loads" owner message; the image-search fallback is listed in `REHAUL_PLAN.md` under 8.E.

Closure: shipped 2026-11-27. The hosted migration (`image_cache`) is applied, with the advisors showing nothing new, and `item-image` is deployed with JWT verification on (an anonymous call gets 401). The code is on `main`. No copy exists on the hosted bucket until the owner next opens Inventory or Links signed in; that first pass was verified only on the local stack. What is still open, including the owner's check of the few whole-on-plate shots, is in `STATE.md`; orphaned copies and the image-search fallback are in `REHAUL_PLAN.md`.

### Pruning unused image copies: in the owner's browser, under a lock, two days after last use, and cards that fall back to the original — 2026-11-27

1. **The prune runs in the owner's browser, once a day, not as a scheduled database job.** What a card shows is worked out in the browser: a link with no icon shows a favicon address built from its URL, so SQL cannot list every source in use. A stored file can also be deleted only through the Storage API, never by SQL, so a database job could drop index rows but would leave their files.

2. **The prune and every store share one lock.** It uses Web Locks, so it covers every tab of the site. Without it, a copy written while a prune ran could lose its file under a row that names it. That loss would be permanent, because a row with a current copy is never redone. Work holding the lock fails after a minute: storage requests have no deadline of their own, and one left hanging must not stall copying in every tab.

3. **A copy goes two days after it was last in use, not two days after it was made.** The owner's browser records when it first sees each source unused, at its prunes. A file is kept until two days after its row moved to a newer copy. A file of a source still in use is never deleted while that source has no row.

4. **Any copy that fails to load gives way to its original on every card that shows it.** That covers what the grace cannot: use the owner's browser never saw, because each browser keeps its own record and only notices at a prune; and a visitor's saved index naming a deleted file. So a deleted copy costs a visitor the original picture, never a blank tile. Separately, a row whose file is missing is dropped at the next prune, however many there are, so the worker copies it again. The bucket listing is the owner's own reading: only the owner can list it or delete from it.

5. **Unused rows are not pruned when a reading is in doubt.** That means a collection read that fails or comes back empty (each is read whole, past the 1,000-row cap), an empty index beside stored files, or more than half the index unused.

Closure: committed and pushed 2026-11-27, not on Pages while GitHub's billing lock stops deploys. Verified on the local stack with data backdated: the first run took the index from 158 rows to 156 and the bucket from 729 files to 152. A simulated picture change, marked unused three days earlier, pruned exactly that row and file, and the worker copied it again once restored. With a copy's file removed, its card showed the original, the next prune dropped the row, and the next load re-made the copy. No row was left naming a missing file. The reviewer's second pass found three risks; all three are fixed. Those fixes were not reviewed again.

### New sequences and functions grant anon nothing — 2026-11-27

**New sequences and functions in `public` grant `anon` nothing, and `PUBLIC` loses its default EXECUTE on new functions.** Postgres's default privileges had given `anon` rights on sequences and functions that `postgres` creates in `public`. The fix is `supabase/migrations/20261127182933_anon_default_privileges.sql`, with the same defaults in `supabase/schemas/90_privileges.sql` for a fresh build.

**The PUBLIC revoke is global, not per schema.** `ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`. A per-schema revoke cannot remove a grant Postgres makes to PUBLIC globally, and without this `anon` kept EXECUTE through PUBLIC. The accepted cost: a function `postgres` creates outside `public` and `storage` is callable by no other role, service_role included, until it is granted. The repo creates none today.

**Existing function ACLs are untouched.** `is_admin` stays callable by anon because a public-read policy calls it. The four trigger functions still granted to PUBLIC (`set_watched_at`, `update_episodes_watched_status`, `update_season_watched_status`, `finance_keep_row_scope`) need no EXECUTE to fire.

**`schemas/90` runs last, so its defaults never reach objects declared in 00 to 40.** A function or sequence declared there needs its own REVOKE. The file ends with `REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon"`, which covers the seven existing sequences; anon writes no table, so it needs none.

**`authenticated` keeps its ALL on new sequences and functions.** That is wider than the table allowlist of the 2026-10-24 entry. It was not narrowed here.

**The hosted route went through `execute_sql`, not `db push`.** `supabase db push --dry-run` refused with DbPushMissingLocalError: hosted records seven versions the repo lacks, stamped by earlier `apply_migration` calls under their own versions (REHAUL_PLAN.md, Database follow-ups). One DO block checked the file text's md5 (`f7eaa0cab861686d6c16133a04e75bae`, 4,300 bytes) before running it, ran it without its BEGIN and COMMIT lines, and recorded it in `supabase_migrations.schema_migrations` at version `20261127182933`, with the file text as its statement. History repair was not done; it needs the owner's approval.

Status: applied to hosted at `20261127182933` via `execute_sql`, md5-checked and recorded. Verified on hosted (PG17): the `public` sequence and function defaults grant `anon` nothing, no public sequence grants `anon`, `is_admin` is executable by anon, and signed-out REST reads of `movies`, `tv_shows`, `visited_countries`, `visited_cities`, `watchlist_ratings` and `watchlist_events` return 200. Local stack: applied by hand and not recorded in its `schema_migrations`. Files uncommitted at time of writing. Not done: a schemas-only build on blank Postgres, and a check that this CLI's `db diff` compares sequence and function privileges.

### The site-wide 4px spacing grid is complete; bordered chips are sized, not padded — 2026-11-29

Why: The grid had been applied surface by surface, with a ratchet baseline that could only go down. Finance (492 values in 43 files) was the last large holdout, so the rule was not yet true of the whole site.

Decision: The grid covers all of `src`. `src/theme/spacing-grid.test.ts` keeps the ratchet, with one named exception: the `.record-inspector` rule in `src/theme/responsive.css`. Bordered chips take a fixed height, `text-xs leading-5` (22px) or `min-h-5` (20px), not odd vertical padding. Size goes before leading, because tailwind-merge drops a `leading-*` that comes before a later `text-*`. Optical icon nudges (`mt-0.5`) become line-height wrappers, not rounded margins.

Closure: Finance is on the grid, pushed to `main` with this entry on 2026-11-29; the Pages deploy had not been seen at the time of writing. The 17 finance routes at 1280px show no off-grid computed spacing except Recharts' own tooltip and legend padding; none overflows at 375px. Not verified: finance with the owner's data, payslip, credit report and investment rows, real touch devices.

### Hosted migration history repaired to the repo's versions — 2026-11-29

Why: Seven migrations had reached hosted through the MCP `apply_migration` tool, which records its own timestamp rather than the file's, so hosted listed versions the repo lacked and `supabase db push` refused with DbPushMissingLocalError. Every later schema change had to go by hand through `execute_sql`.

Decision: The repo's versions are the record. Before repairing, each stamped row's stored SQL was compared with its repo file: all seven ran the same statements, differing only in comments, a `BEGIN`/`COMMIT` wrapper, and one `ADD COLUMN IF NOT EXISTS` (`tmdb_status`), and each migration's objects were confirmed on hosted. Hosted migrations now go through `supabase db push --linked` (the CLI's login role needs no database password), or `execute_sql` at the file's own version, never `apply_migration`; the rule is in `AGENTS.md` under *Checks before shipping*.

Closure: 2026-11-29, `supabase migration repair --linked` marked 20261121131756, 20261125210715, 20261125211027, 20261125224635, 20261125224656, 20261126123059 and 20261127111643 reverted and 20261121130500, 20261125210500, 20261125210855, 20261125213300, 20261125214206, 20261126100000 and 20261126230000 applied. Only `supabase_migrations.schema_migrations` changed; no schema or data. Afterwards `supabase db push --dry-run --linked` reported "Remote database is up to date" with all 122 versions matched. The separate follow-up, `schemas/` not rebuilding the database from empty, is still open in REHAUL_PLAN.md.

### Text is never dimmed with opacity; `muted-foreground` is the quietest text — 2026-12-01

Why: A live contrast scan flagged muted text below 4.5:1 on the light theme. Measured, the `--muted-foreground` token passed on every neutral surface in both themes (light 5.22:1, dark 4.82:1 at worst); every failure was text diluted by an opacity modifier, a faded card, or a chart tick at half opacity, so darkening the token would have treated the wrong cause.

Decision: No opacity on text: quieter text changes token to `muted-foreground`; a dimmed item dims its artwork and says its state in words; text on a filled token uses that token's `-foreground`. Dark `--destructive` was the one token under the floor at full strength and moved from 58% to 66% lightness, hue unchanged. The rule and the measured ratios live in `DESIGN_SYSTEM.md` *Text contrast floor*.

Closure: Lands with the commit carrying this entry, on branch `claude/ecstatic-meninsky-95b058`; whether it reached `main` and Pages is for `STATE.md` to say. Verified on the local stack only (seed user, forced themes). Still below the floor and listed in `DESIGN_SYSTEM.md`: chart colours used as text on Tax & income, Budget's white count badges, and tokens on their own `/20` tints.

### Supabase audit batch A: what was dropped, and which rewrites stay — 2026-12-06

Why: The audit found dead tables, an unused index, and an `OR is_default` in the ledger read that stopped the profile index from being used. news-sync also rewrote about 1,025 unchanged leaderboard rows every two hours (11,618 updates on hosted). Other unchanged-row rewrites looked like waste too, but some are what the app reads, so each was checked before it was touched.

Decision:

1. **Dead objects are dropped, exported first.** `finance_data` and `finance_defaults` go; both were exported to gitignored `backups/` and matched hosted by md5 (11 and 12 rows). `watchlist_collection_upcoming` goes: Discover's Coming soon reads the parts cache the collection walk already loads (`fetchCachedCollections`, `watchlist_collection_parts`), under the same 48-hour freshness rule, so one query fewer.
2. **The ledger read is profile-only.** The table holds 0 template ledger rows, so `OR is_default` bought nothing and blocked the index. The dead default-transaction fallback is removed.
3. **Indexes follow the queries.** `tv_show_episodes(created_at)` is added for the recent-episodes query in `useWatchlistNews`. `tv_show_episodes_up_next_idx` is dropped: 0 scans, 424 kB.
4. **news-sync writes only changed leaderboard rows,** and prunes departed models by name. The comparison lives in `supabase/functions/_shared/changed-rows.ts`, with tests.
5. **Four rewrites stay, by decision.** `ai_models` keeps stamping every row, because the News page's "Synced X ago" reads `max(updated_at)` and no other run record exists. `watchlist_collection_parts` keeps rewriting `synced_at` nightly (95% HOT updates, 731 rows), because the client's 48-hour freshness and newest-sync rules depend on it. `link_checks.checked_at` must be written on every run, since it is the rotation key (least recently checked first; 7 rows). `uk_bank_holidays` is quarterly (280 rows, 0 updates so far), not worth code.

Closure: Shipped 2026-12-06 in that order: watchlist-cron-sync and news-sync deployed, `d0da0cc6` pushed and its Pages deploy succeeded, then the migration pushed to hosted. A hand-run news-sync read all four boards (1,025 rows) and wrote none. The unused `watchlist_up_next` view is not decided here; it stays in `REHAUL_PLAN.md`.

### Background loading and private file review — 2026-12-12

A visit to Watchlist often leads to Finance, Travel or Inventory. The signed-in
owner can prepare those pages during idle time. Public visitors trigger
preparation by pointing to or focusing a destination. The existing Finance
session owns the ledger so an early click shares the same load and sign-out
drops the private rows. Only replaceable Discover pages compete for the
recommendation cache limit, preserving offline Watchlist data.

A missing reference can mean an interrupted restore or a retained backup.
Dev lists older unmatched documents and photos for review after seven days.
A scan alone never authorises deletion.

### Test-only library code is deleted, not kept for later — 2026-12-13

Decision: the tax curves, `ukChildBenefitBand`, `ukMarginalRate`, the personal-budget mapper, and the unused leave and payslip helpers are deleted with their tests. What the app does not call is not kept. The Calculator reads thresholds through one engine helper, `ukIncomeAtAdjustedNet`, rather than a third copy of the search.

Reason: a function only the tests call proves nothing about the app, and it drifts from the code that does the work. The threshold search had been copied, and the Calculator now reads it from one place. `ukMarginalRates` (plural) stays as the engine's margin function. `ukMarginalRate` survives only as a local helper inside the engine test file.

Boundary: `src/lib/finance/uk-tax-core.ts` and `uk-tax-curves.ts`, and `src/features/finance/next/income/calculator-model.ts`. `formatUkDate` stays because the holiday planner calls it.

Closure: committed on `main`, 2026-12-13 (`feat(finance): edit booked leave, Calculator watch notes, drop dead tax code`).

### A stalled page file is asked for again on a spare connection — 2026-12-20

Why: on the live site, five `/assets/` files froze together for 18 s, then loaded at once on the app's retry. The app could only retry after the browser gave up.

Decision: the service worker asks once more for a file that has no answer once nothing has arrived for 3 s, without credentials. Chrome keeps such requests on a connection of their own, and the manifest link uses `crossorigin="use-credentials"` so that connection is not already open.

Reason: in headless Chrome over HTTP/2 with every open connection frozen, the old worker took from 10 s to over 60 s, and an ordinary second request also took 10 s or more, because it joined the frozen connection. With the spare connection unopened the files arrived at 3 s. With it already open, the retry froze too.

Rejected: a plain 3 s limit per file. On a slow but working link it fetched nearly every file twice (470 KB became 838 to 955 KB) and the slowest case finished later. Other files still arriving is what tells slow from dead.

Rejected: retrying the import in the page. A second `import()` of the same address joins the first one's pending request, and a changed address would load a second copy of the module.

Boundary: it needs the worker to be running, and only Chrome was measured.

### No connection is used for longer than 17 seconds — 2026-12-20

Why: the cause of the stalled files turned up. From the owner's network, every IPv6 connection to GitHub Pages stops answering 19 to 20 s after it opened, even when used every second, and nothing says so. Plain Python sockets show it too, so it is not Chrome. IPv4 to GitHub, and IPv6 to Cloudflare and Wikipedia, were fine. Chrome tests a connection only on a request sent 10 s or more after its last answer, and drops it 10 s later. Under steady use it kept a dead connection for 97 to 177 s. The 3 s retry alone was weaker than first reported: with both connections dead, a file still took 10 s.

Decision: the service worker uses a connection for its first 17 s, then the other one. Once the old one is 20.5 s old and 10.5 s quiet, the worker asks for a page's headers over it, which makes Chrome find out and drop it, ready for its next turn. The browser's own request timings say when a connection really opened. A connection that answers at that age is fine, so other networks pay about one small request for every 20 s of loading. The browser's check for a new worker uses its 10-minute copy (`updateViaCache: 'all'`), because asking the server opened a connection the worker did not know about.

Reason: an earlier version, live for a few hours in `521154ff`, took the cause for rest and checked 20 s into a pause. Files after a pause were fast, but some page loads, and clicks after them, still waited 3 s.

Rejected: keeping a connection open with regular requests. It dies of age, so that cannot work.

Rejected: a shorter wait than 3 s before asking again. It would fetch files twice on a slow link.

Boundary: two page loads within about 20 s, or new files without a break for more than 35 s, can leave both connections too old for a few seconds. Only Chrome on one network was measured.

### One CSV reader, strict only where it was — 2026-12-21

Decision: Travel, Finance and Letterboxd imports read CSV through one function, `src/lib/csv.ts`. A `strict` flag refuses a stray or unclosed quote. Travel itineraries and recorded tracks set it; Finance and Letterboxd do not.

Reason: three copies of the same reader disagreed about broken quoting. A lenient reader carries a stray quote across lines, which in a recorded track would store a shorter route with no error.

Rejected: strict for Finance too. A bank file with quote marks inside a description imports today and would be refused.

Boundary: the readers in `supabase/functions/news-sync` and `scripts/build-airport-countries.mjs` run outside the site and keep their own.

### The local stack follows hosted, and is rebuilt rather than patched — 2026-12-21

Decision: the local stack was wiped and rebuilt from `migrations/` and `seed.sql` on Postgres 17, on the versions hosted runs (Postgres, API, sign-in, storage). From now on a stack that falls behind is rebuilt, not given migrations by hand. The Supabase CLI moved from v2 to v3.

Reason: the old stack was still on 15 two months after hosted moved to 17, and hand-applied migrations had left two SQL tests needing workarounds. All seven now pass as written.

What was learned: the version comes from `supabase/.temp`, written by `supabase link`, and beats `major_version`. The first rebuild came up on 15 again for that reason. In v3, `db push` without `--remote` goes to the local stack, and `db diff` no longer reads `schemas/`.

One applied migration was edited for replay only: the guard in `20261024140000` ignores `MAINTAIN`, a privilege Postgres 17 adds, which stopped a from-empty build. Hosted is unaffected.

### Node 24 for build and tests — 2026-12-21

Decision: both workflows, the Node types and the `engines` field moved from 22 to 24. TypeScript's `lib` moved from ES2020 to ES2022, because the older Node types had been supplying `Array.prototype.at` unnoticed; the code already used it.

Rejected: Node 26, which is also in long-term support. 24 was the planned step and is supported until April 2028.

### The schema files' versions of two functions win — 2026-12-21

Decision: `capture_finance_snapshots` and `import_watch_history` take the bodies `supabase/schemas/` held, in migration `20261221205705`, rather than the schema files taking the database's.

Reason: both were the intended behaviour. The import's guards shipped in `20261118190243` and were lost when `20261125210500` replaced the whole function to add `rated_at`; nothing tested them, so nothing noticed. The snapshot had been written to count priced holdings, matching the net worth the app works out, but never shipped. Each now has a SQL test that fails on the old body; those tests and the drift check are run by hand, not in CI.

### The card look is a shape, not a theme — 2026-12-23

Decision (owner): Finance keeps the site's own colours and fonts. The card look changes corners and shadows only. "I just wanted the look of the widgets to change not the colour and theme."

This takes back the grey page, white cards, black pills and system font recorded on 2026-12-22. `src/theme/cards.css` now holds no colour and no font.

### One look and one set of spaces for the whole site — 2026-12-23

Decision: the per-section switch is gone, and the corner brackets and double frames went with it. Card padding is 16px, then 24px on wider screens, everywhere, and tests hold it.

Reason: a size limit written in rem had silently removed every `max-[699px]` rule, so the test now requires px.

### Remembering where you were — 2026-12-25

Decision: which question, page, scroll and view you were on is kept in this browser (`remember.ts`, `last-address.ts`), not in a cookie and not in the database. It is forgotten after a day and on signing out. Only named view choices are kept, from a list: a new one is dropped until it is added, so typed words, names and amounts cannot slip in. A question is kept as a short mark.

Reason: a cookie is sent with every request, and the browser needs no server to know its own last page.

### Stored files go with their record, after the save — 2026-12-26

Decision: a file is deleted in the owner's browser right after the save that stops using it, and only after every list has been asked that no record still names it. A failed delete leaves the file for Dev's review rather than failing the save.

Reason: a file no record names is only storage that costs money. The review finds those, so a failed delete must never undo a save the owner has already made.

Boundary: a file uploaded by a form that closes without saving goes the same way. Only the signed-in owner's browser deletes, because the storage rules allow nothing else.

### A theme choice is shared between tabs until the next 7 o'clock — 2026-12-26

Decision: a theme chosen from the toggle or ⌘K is shared by every tab until the next 7am or 7pm, and then the time of day decides again.

Reason: a tab cannot tell whether another tab is still open, so it cannot keep its own choice without undoing the other tab's. Sharing the choice removes the undo, and the 7 o'clock limit stops a stored choice from overriding the time of day for good.

### Signing out leaves what has no other copy — 2026-12-26

Decision: signing out removes the owner's remembered Finance views, page-visit counts and saved streaming services from the browser, and keeps the leave planner's choices and Watchlist marks and answers not yet sent.

Reason: unsent marks are the owner's work that has not reached the database, so clearing them would lose it. The rest are local settings and counts, not work waiting to be sent.

### An open record is part of the address, and the page draws it — 2026-12-26

Decision: `?open=<id>` names the open record in every public list app, and the page opens it once, whatever its cards show.

Reason: links between apps need somewhere to land. A card that opened itself could only do so when it was on the wall, so a link to a filtered or later record needed a search for its title first. An id is used, never a title, because an address stays in the browser's history.

### One backup for the whole site, saved on the device — 2026-12-27

Decision: one button on Dev copies every table and stored file into a zip on the device. It asks the database what exists and checks each part against that count. What is left out is a named list with its reason.

Reason: the owner wanted one button, not one for each app. A list of what to copy would miss the next app; a list of what to leave out copies it unasked. That is the opposite of the rule for what reaches a model, because here the danger is a gap, and the file goes only to the owner. Bank keys stay out, as a file on a phone is no place for them. The zip is written here, in about 60 lines, rather than with a new package.

### One theme for the whole site: Voyager's Chart — 2027-01-01

Decision: every app shares one look taken from the Travel atlas: coffee paper and ink by day, the same chart by candlelight at night, gold for rules, wax red for the action. Fills are solid, charts share one stylesheet, and every icon comes from one Pixelarticons module that ESLint enforces. Section colours stay as the line along a collection card's top edge.

Reason: the owner found fonts, labels, charts and icons out of step, and called the glowing colours "just AI slop". Drawing our own dot-matrix icons was the other plan. A maintained pixel set gives the same look without each new icon having to be drawn.

Boundary: the card shape the owner chose in December stands: big corners, soft shadow, no frame. An earlier draft gave cards a double gold frame, and it was dropped for that reason. Maps, book spines and brand logos keep their own colours.

### Glass for what floats, paper for what stays — 2027-01-01

Decision: every menu, dialog, sheet, message and tip is frosted glass from one class. Cards, lists and the page stay solid paper.

Reason: the owner compared both on real pages, by day and by night, and chose glass everywhere. How clear it is comes from a sum, not taste: small text must read over the worst page there could be. At night the page behind is darkened as well, or pale text would fail over a bright map.

Boundary: no glass on glass, and plain paper for anyone who asks their device for less transparency or more contrast.

### One search finds everything but Finance and Beliefs — 2027-01-01

Each app turns its own rows into plain entries, and one function matches and groups them. Results sit under their app and share the limit evenly, since a common word filled the whole list from one list.

Finance only takes the words across, outside the address, so the browser's history never keeps them. The search opens anywhere, often with someone beside you, so no payee or amount shows in it, and Finance's own search already finds shops, bills, accounts and debts. Beliefs stays out, as before, and Inventory keeps to name and brand because an old description may hold a price.

Cast and directors count only when Watchlist has already loaded them: reading every cast list for a few letters typed elsewhere costs more than it gives. Synopses are left out as they match almost anything.

### Rebuild the indexes, then refresh the recorded collation version — 2027-01-01

The server's text-sorting library had moved on from the one the database was made with. Refreshing the recorded version alone would have hidden the warning over indexes that might be out of order, so the 109 indexes in `public` and `supabase_migrations` were rebuilt first (SIT-C10), then the version set to 2.40. Supabase's own indexes were checked and were in order. `template1` still logs one harmless warning a minute and belongs to Supabase.

### Ask the site was built, never released, and set aside — 2027-01-02

The owner closed the branch of the October 2026 chat assistant (plan 7.6). [What it did](FEATURES.md#proposed--ask-the-site) is kept as a proposal. The choices worth keeping if it is built again:

- **One chat for the whole site**, not one inside Finance, as the questions worth asking cross apps: "What is in my PC?", "What comes out this year?", "How much did I make last month?"
- **Read-only tools, run in the browser** as tested functions over rows already read. Each returned an allowlisted projection, so the model chose and phrased but never computed, and a mistake stayed a wrong sentence rather than a lost row.
- **The Edge Function only held the key.** It checked the sign-in and `is_admin()`, rebuilt and capped the request, allowed 40 model calls in ten minutes and refused when it could not count, and returned general errors. A provider was a server-side row named by id, never by address; redirects were refused.
- **History was only ever added to.** The date and the open page travelled with each question, as a model's thinking is tied to an unchanged start. A full history began a new conversation instead of being trimmed.
- **Finance answered only on its own page**, which handed over what it had already worked out. Lifting that needs a read-only Finance loader, not a second copy of the page's data.

Never settled: it was not tried against a real provider, so the newest request fields were unproven. Goal and spending-category names were sent, and a goal can hold somebody's name, which the never-sent list forbids. The Finance tools, their runner and the provider translation are still in the tree (`src/lib/finance/tools.ts`, `llm.ts`). The chat panel, the Inventory and Watchlist tools and the function are not.
