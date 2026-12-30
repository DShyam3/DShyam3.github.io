# What we can reuse across the site

28 December 2026 · Snapshot of `main` at `0d6c76e1` plus the four proposals below.
[Recommended order](ROADMAP.md) · [All feature lists and plans](README.md#the-apps)

**The site already prepares other apps while the owner browses.** The first question is whether opening a page mid-load makes requests compete. The biggest opportunity outside loading is to give two apps a view of the same record. A payment linked to a purchase is one piece of work for Finance and Inventory.

## Scope and confidence

I compared all 16 apps and the shared site with their feature lists, active plans and available handoffs. I checked the implementation and relevant test cases for the overlaps below. This is a code and document review. A feature listed as built has evidence in this checkout. Current production behaviour, real saves, device performance and hosted migrations were not tested here.

The 18 active plans, including Ideas, contained 252 numbered rows. Adding four P2 proposals gives **256 rows** across 211 feature entries, 37 cleanups, one verification item and seven groups of ideas. Of those, 16 are P1, 118 P2, 85 P3 and 37 cleanups have sizes only. Some entries bundle multiple actions. This count measures plan coverage, not the number of new features to build.

Proposals belong in each app's plan. Features documents describe existing behaviour. The [coverage table](#plan-coverage) assigns each row to one primary group for this snapshot. The individual plans remain authoritative as work lands. Since this snapshot, DEV-F9 has been implemented locally and moved to [Dev features](dev/FEATURES.md). See the [baseline](../performance/dev-loading-baseline.md) for the results.

## Already built and worth keeping

The first link in each row opens the implemented feature list. The last link opens the remaining work.

| Area | Evidence and existing behaviour | What is left or can be shared |
|---|---|---|
| [Site](site/FEATURES.md) | [Owner warmup](../src/hooks/useSiteWarmup.ts) already includes Finance, Travel, Inventory, Watchlist, other lists and selected pictures. [Record addresses](../src/collections/record-address.ts) and [sign-in return paths](../src/pages/Auth.tsx) exist. | [SIT-F31, F3, F4](site/PLAN.md) measure request competition, test direct links through sign-in and fill actual gaps such as Beliefs. |
| [Dev](dev/FEATURES.md) | [Loading and saves](../src/features/dev/LoadingPanel.tsx), service history, scheduled jobs, storage review, backup and folded sections exist. | [DEV-F6, F8, F9](dev/PLAN.md) extend the headline, show real job progress and explain individual delays. Each uses different evidence. |
| [Finance](finance/FEATURES.md) | [Ledger snapshot](../src/features/finance/transaction-snapshot.ts), cache, pay and bill dates, budgets and [carry tests](../src/lib/finance/budget-carry.test.ts) exist. Both surplus and overspend cross year ends. | [FIN-F12, F54](finance/PLAN.md) limit the budget work to a one-month transfer and compare grouping four reference lists. Keep bank sync independent. |
| [Watchlist](watchlist/FEATURES.md) | [Library query](../src/features/watchlist/library-query.ts) and [packed TV read](../src/features/watchlist/tv-library.ts) exist. Discover combines taste, weekly trends and new releases with 90-day skips. [Show more](../src/features/watchlist/useDiscovery.ts) reuses spare matches. | [WAT-F26, F5, F3](watchlist/PLAN.md) time the current path first. A pinned title can already be read. Setting it and keeping multiple watch dates are separate gaps. |
| [Travel](travel/FEATURES.md) | Maps, trips, flights, packing from Inventory and a [journal archive](../src/features/travel/TravelBackupDialog.tsx) exist. The archive excludes saved places, packing lists and local photo locations. | [TRA-F2, F3](travel/PLAN.md) confirm suggested nights and extend archive coverage for places and packing. Keep device-only location data local. |
| [Inventory](inventory/FEATURES.md) | Search spans categories. Items already have private prices, [warranty dates](../src/features/inventory/warranty.ts) and [cost per use](../src/features/inventory/cost-per-use.ts). | [INV-F6, F11, F12, F14](inventory/PLAN.md) build kits on item IDs, link purchases once and reuse existing URL metadata. Wardrobe can use the same items. |
| [Recipes](recipes/FEATURES.md) | [Import](../src/features/recipes/recipe-import.ts), scaling, cooking steps, shopping lists, measures and [cook history](../src/features/recipes/MadeIt.tsx) exist. | [REC-F8–F10](recipes/PLAN.md) add explicit origin before the Travel map. Start the cookbook view from the Books shelf. Keep original ingredient lines. |
| [Books](books/FEATURES.md) | [Shelf](../src/features/books/BooksShelf.tsx), reading status, ratings, takeaways and cover copies exist. | [BOO-C3, C4, F14](books/PLAN.md) reconcile Home's current book, check list cover sources and fill only missing metadata. |
| [Articles](articles/FEATURES.md) | Reading states, stars, shared URLs and [metadata](../src/features/articles/article-metadata.ts) exist. News can save into this list. | [ART-F3, F4, F6](articles/PLAN.md) reuse private page text with Links for word counts. Highlights and takeaways still belong to Articles. |
| [Links](links/FEATURES.md) | [Metadata lookup](../src/features/links/link-metadata.ts), pictures and link health already serve saved URLs. | [LIN-F6, F7, F8](links/PLAN.md) share extraction with Articles and Inventory. Review duplicates before importing bookmarks. |
| [News](news/FEATURES.md) | [Save to Articles](../src/features/news/SaveHeadline.tsx) and local hardware comparisons exist. [Hourly sync](../supabase/functions/news-sync/index.ts) skips duplicate headline URLs and unchanged arena rows. | [NEW-C4, F8](news/PLAN.md) target catalogue writes to `ai_models`. Keep last successful refresh distinct from a price or rank change. |
| [Photos](photos/FEATURES.md) | Gallery, preview, 2048px display copy and private [camera and date](../src/features/photos/camera-details.ts) exist. | [PHO-F1, F2, F6](photos/PLAN.md) use the display copy for full screen. Lens and exposure fields remain. Link to a trip only with approval. |
| [About](about/FEATURES.md) | CV, [Lately](../src/features/about/LatelyRow.tsx) and fact cards already read across apps using public information. | [ABO-F2](about/PLAN.md) can use the same next-trip dates as Travel and Today. Keep upcoming private activity out of public cards. |
| [Beliefs](beliefs/FEATURES.md) | [Public entries](../src/features/beliefs/PublicBeliefs.tsx) are individually selected. Earlier versions remain private. | [BEL-F4, C2](beliefs/PLAN.md) link evidence with checks on both records. Check which entries a visitor can count. |
| [Inspiration](inspiration/FEATURES.md) | [People](../src/features/inspiration/inspirations.tsx) already have portraits, categories, search and notes. | [INS-F5, F1, F4](inspiration/PLAN.md) keep People and add a distinct Board. Reuse links for authors and their work. |
| [Projects](projects/FEATURES.md) | [Project cards](../src/features/projects/projects.tsx) include status, skills, links, pictures and search. | [PRO-F1, F4](projects/PLAN.md) add full case studies and filter by existing skills. Review picture handling alongside Photos. |
| [Thoughts](thoughts/FEATURES.md) | Pieces and interactive pages including [Money Hub](../src/features/thoughts/MoneyHub.tsx) and Year in hours exist. | [THO-F1–F3](thoughts/PLAN.md) give essays addresses, private drafts and safe rich text together. Keep public calculators independent of private Finance records. |

## What changed in the plans

- **Added** SIT-F31 for prioritising reads, DEV-F9 for timings, FIN-F54 for the reference lists and WAT-F26 for TV delays. The [comparison](ROADMAP.md#first-comparison) tests their value separately.
- **Narrowed** SIT-F3, SIT-F4, FIN-F12 and NEW-C4 to the remaining work shown above. These stay open. The other partial items, including DEV-F6, PHO-F2 and WAT-F5, already describe the gap.
- **Kept separate** server job progress and browser loading, a downloadable backup and a tested restore, a calendar feed and a list of dates, and navigation to a record and permission to read it.

## In the tree, deployment unverified

The last [site handoff](site/STATE.md) recorded Recipes “Made it”, Inventory “Used today” and gone items, Finance's week-ahead reminders, debt rate end and Trading 212 fee handling, and the message close button as awaiting release. They are present at the reviewed revision. Verify the deployed build and migrations `20261227230000_recipe_cooks` and `20261227231000_inventory_uses_and_gone` before scheduling any deployment or treating a missing field as a new bug. Inventory depends on the latter.

The [Watchlist handoff](watchlist/STATE.md) also records WAT-B12 and WAT-F23 as locally checked. Verify short grids and two presses of Show more after switching from Series to Films. Deployment and signed-in checks are unconfirmed.

FIN-B5 still needs an authorised check against a real export. Synthetic cases cannot settle it. Other open checks include signed-in saves and uploads, real iPhone Safari and HEIC, Dev jobs and backup, offline replay and restoring an empty database. Keep real files and figures out of the repository.

## Plan coverage

Each ID appears once in this table. A row shows where to review related work together. Several changes in the same row may still need separate releases.

| Review together | Primary IDs | How to avoid duplicate work |
|---|---|---|
| Browser loading and saves | DEV-F9 SIT-F31 FIN-F54 WAT-F26 | Establish a baseline once. Test each change independently. |
| Dev health and jobs | DEV-F6 DEV-F8 DEV-F7 WAT-C4 | Use the existing job rows and service destinations. Verify concurrency before enabling overlapping runs. |
| Page simplification | SIT-F26 SIT-F27 FIN-F52 FIN-C4 WAT-F19 ART-F8 INS-F6 LIN-F10 NEW-F10 PHO-F7 PRO-F8 REC-F11 THO-F13 TRA-F28 | Review the primary action in each app. Pair each change with its phone check. |
| Device and component checks | SIT-F15 SIT-F19 SIT-F23 SIT-C2 SIT-C9 FIN-F23 | Share invented data and layout checks. A public Finance demo needs its own isolation. |
| Visual direction | SIT-F14 SIT-F18 SIT-F20 SIT-F21 ABO-F5 ABO-F7 | Review one sample first. Keep Home's portrait and tiles optional. |
| Find and open records | SIT-F2 SIT-F3 SIT-F4 SIT-F29 NEW-F7 NEW-F11 PHO-F4 PRO-F4 TRA-F29 WAT-F21 | Reuse addresses and filters. Check private results, Back and direct entry. Multiple uploads remain Photos work. |
| Access and publishing | SIT-F5 SIT-F11 BEL-C2 THO-F1 THO-F2 THO-F3 | Test guest, owner and draft visibility. Keep authentication changes separate from editing. |
| Record links | SIT-F9 REC-F7 REC-F10 BEL-F4 FIN-F18 INV-F11 INS-F4 PHO-F5 PHO-F6 TRA-F14 THO-F6 | Try a cookbook first. Require permission on both ends of every link. |
| Calendar and dates | SIT-F8 SIT-F22 ABO-F2 TRA-F6 TRA-F11 TRA-F25 WAT-F5 WAT-F10 IDE-1 IDE-7 IDE-4 | Read dates once per app. Preserve local days and private calendars. Decide if Today covers Life Admin. |
| Recovery and offline use | TRA-F3 SIT-F30 SIT-F10 SIT-F16 SIT-F17 | Prove a round trip with invented data. Decide what may persist before private offline access. |
| Files and previews | SIT-F7 SIT-F12 BOO-C4 PHO-F1 PHO-F2 PHO-F3 TRA-F9 TRA-F10 TRA-F13 TRA-F16 | Reuse display sizes and file checks. Verify references before deletion. Keep local originals distinct. |
| URL capture and reading | INV-F14 LIN-F6 LIN-F7 LIN-F8 ART-F3 ART-F4 ART-F6 THO-F4 THO-F5 THO-F12 BOO-F6 | Share safe fetch and word counts. Preserve private text, attribution and source-specific notes. |
| Collections and ordering | SIT-F6 SIT-F25 LIN-F2 LIN-F3 LIN-F4 LIN-F5 LIN-F9 LIN-C1 INV-F5 | Reuse manual order and filters. Keep owner preferences separate from public votes. |
| Recipes and place | REC-F6 REC-F8 REC-F9 | Optional tags are independent. The map consumes explicit origins. |
| Boards and projects | INS-F5 INS-F1 INS-F2 INS-F3 PRO-F1 PRO-F2 PRO-F3 PRO-F5 PRO-F6 PRO-F7 | Reuse galleries and links where useful. A project viewer has separate file needs. |
| Books and imports | BOO-F4 BOO-F14 BOO-F5 BOO-F7 BOO-F9 BOO-F8 BOO-F11 BOO-C2 BOO-C3 | Agree on identity and reading state before adding new sources or annual counts. |
| Kits and sport | INV-F6 INV-F7 INV-F10 INV-F12 INV-F15 INV-F13 TRA-F8 TRA-F24 IDE-2 IDE-3 | Keep one item per piece of kit. Only a workout's route belongs on the map. |
| Travel dates and counts | TRA-F2 TRA-F18 TRA-F19 TRA-F21 TRA-F23 TRA-F27 TRA-F7 TRA-F12 | Share confirmed stays. Preserve uncertain dates and unconfirmed photo suggestions. |
| Travel journals and import | TRA-F20 TRA-F26 TRA-F4 TRA-F5 TRA-F15 TRA-F17 TRA-C5 | Check re-import and undo together. Stickers and favourite places have no effect on country counts. |
| Watch history | WAT-F3 WAT-F4 WAT-F8 WAT-F9 WAT-F11 WAT-F16 WAT-F17 WAT-F13 WAT-C2 | Preserve the first watch, extra watches and unknown dates through import and export. |
| Discover ranking and reasons | WAT-F24 WAT-F25 | Reuse the trend feeds and film and series scores to explain a match. Keep the current exclusions. |
| Watchlist sources and lists | WAT-F6 WAT-F7 WAT-F15 WAT-F18 WAT-F12 | Use existing service data first. Check source availability before new integrations. |
| News catalogue and feeds | NEW-F2 NEW-F3 NEW-F4 NEW-F5 NEW-F6 NEW-F8 NEW-F9 NEW-C3 NEW-C4 | Reuse stored scores. Separate changed values, price history and feed freshness. |
| Finance files and sources | FIN-B5 FIN-F8 FIN-F31 FIN-F35 FIN-F36 FIN-F46 FIN-F38 INV-F9 | Use private files and explicit review. A page preload must never trigger a bank refresh. |
| Payments and reconciliation | FIN-F9 FIN-F10 FIN-F19 FIN-F20 FIN-F29 FIN-F30 FIN-F39 FIN-F42 FIN-F43 | Keep payment identity across undo, splits and matching. Review the other parts of F20 separately. |
| Budgets and cash flow | FIN-F11 FIN-F12 FIN-F16 FIN-F32 FIN-F33 FIN-F34 FIN-F37 | Reuse totals and dates. Keep reminders independent from budget transfers. |
| Planning and goals | FIN-F5 FIN-F15 FIN-F17 FIN-F27 FIN-F28 FIN-F25 FIN-F40 FIN-F44 IDE-5 | Keep debt comparisons and personal goals distinct. Reuse recorded payments and milestones. |
| Prices and products | FIN-F6 FIN-F24 FIN-F51 | Preserve dated values and source. Decide product scope before a public catalogue. |
| Pay, tax and pensions | FIN-F13 FIN-F14 FIN-F21 FIN-F22 FIN-F47 FIN-F48 FIN-F49 FIN-F41 FIN-C6 FIN-C7 FIN-C8 | Reuse year-specific rules and tests. Keep comparisons separate from payslip facts. |
| Public calculators | THO-F7 THO-F8 THO-F9 THO-F10 THO-F11 THO-F14 THO-C1 THO-C2 THO-C3 | Share deterministic calculations where applicable. Earth through time is an independent project. |
| Optional models | SIT-F13 SIT-F24 FIN-C5 | Check ordinary search first. No core action or amount depends on a key. |
| Maintenance and checks | SIT-C8 SIT-C3 SIT-C4 SIT-C5 SIT-C6 BOO-C1 FIN-C1 FIN-C2 FIN-C3 INV-C1 INV-C3 INV-C4 TRA-C1 TRA-C2 TRA-C3 TRA-C4 WAT-C3 | Attach local cleanups to their owner. Verify data use before any column removal. Schedule CI and dependency work separately. |
| Other app ideas | IDE-6 | Keep the smaller candidates together until an existing app cannot answer the need. |

## Decisions and work outside the numbered rows

- [Finance](finance/PLAN.md#owner-decides) still needs choices on shared defaults, tax-rate maintenance, Today navigation, split names and any public product catalogue. Keep calculations deterministic. Its assistant needs an Edge function and a key, semantic search needs evidence and an embedding source, and tax news needs a source. Documents and other people's names stay out of models.
- [Watchlist](watchlist/PLAN.md#owner-decides) leaves favourites storage and undated episodes open. [Dev](dev/PLAN.md#bugs) records possible overlap between a partial sync and a full Watchlist sync. Check it before changing either button.
- [Site](site/PLAN.md) retains the owner's account, hosting, PostgreSQL upgrade and key decisions. The optional nightly model job only sees permitted public fields. Keep private prices, public belief selection and original recipe lines intact.
- The declined monthly estimate (FIN-F45) and map zoom change (TRA-F22) stay declined. Historical proposals are excluded. [Ideas](ideas/PLAN.md) are candidates. Today and Calendar could be two views over the same dates, and Wardrobe can start from Inventory. Neither choice requires creating an app now.
