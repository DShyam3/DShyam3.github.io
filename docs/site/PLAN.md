# Site plan

What every app shares: the frame, the form behind the lists, search, sign-in, hosting and checks.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md). Priorities and sizes are explained in the
[index](../README.md#how-to-read-a-plan).

Code: `src/components/`, `src/collections/`, `src/apps/`, `src/hooks/`, `src/theme/`, `src/lib/`.

## What belongs here

Anything about the whole site, or that two apps share. An idea for one app goes in that app's plan.

| Area | How it is done today | Open items |
|---|---|---|
| Look and theme: colours, fonts, cards, light and dark | `DESIGN_SYSTEM.md`, `src/theme/README.md`, `src/theme/`, `src/index.css` | SIT-F14, SIT-F20, SIT-F21, SIT-C2, SIT-C9 |
| Layout and navigation: sidebar, header, ⌘K, phone and tablet | `src/components/layout/`, `src/apps/` | SIT-F3, SIT-F4, SIT-F8, SIT-F19, SIT-F27 |
| Movement and touch | `src/theme/motion.css`, `src/lib/motion/` | SIT-F18 |
| Lists and forms | `src/collections/` | SIT-F5 to SIT-F7, SIT-F12, SIT-F22, SIT-F25 |
| Search and links between apps | `src/collections/record-search.ts` | SIT-F2, SIT-F9, SIT-F13, SIT-F29 |
| Sign-in, privacy, safety | `SECURITY.md`, `security/` | SIT-F11, SIT-C6 |
| Tests and checks | *Checks before shipping* in `AGENTS.md`, `.github/workflows/`, `scripts/layout-check.mjs` | SIT-F15, SIT-F23, SIT-C5, and *Not checked* below |
| Housekeeping: scripts, README | `scripts/`, `README.md` | SIT-C3, SIT-C4, SIT-C8 |
| Speed, offline, backups, hosting | `performance/`, `src/lib/service-worker.ts`, *Hosting portability* below | SIT-F10, SIT-F16, SIT-F17, SIT-F24, SIT-F31 |

## Next, in order

1. **SIT-F27**, show less at once, and *How things join up*, app by app.
2. **SIT-F15**, stage 1, the iPhone checks. They find the next bugs.
3. **SIT-F2**, search that covers every app.

## Bugs

| ID | Pri | Size | What | Where |
|---|---|---|---|---|

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| SIT-F30 | P3 | M | **Put a backup back** from its file: choose the app, see what would change, then confirm. Until then it is done by hand | the backup on Dev, which is built; owner: whether it is wanted |
| SIT-F2 | P1 | M | Search in ⌘K across Watchlist, Travel, Finance (owner only) and Photos, and over notes, not only titles | more sources in `src/collections/record-search.ts` |
| SIT-F3 | P2 | S | Verify return to a requested page after sign-in, including direct protected links and the second factor. Fix only gaps. | Header, Command Dock and collection sign-in already pass the path, search and hash to `Auth.tsx`. Keep its local-path check. |
| SIT-F4 | P2 | M | Check which records still lack a stable address, starting with Beliefs. Add missing destinations when a real link needs them. | Public lists already use `recordAddress`. Check existing app routes before extending them. Honour access at the destination. Pair with SIT-F2 and SIT-F9. |
| SIT-F5 | P2 | M | Draft or private, per record | an access rule on each table; owner: which lists |
| SIT-F6 | P2 | S | Choose the order of a list | nothing |
| SIT-F7 | P2 | M | Copy a pasted picture into the site's own storage in every list, as Inventory and Links do, with the same choice to clear its background. Never for photos or recipes. One list of the records with a missing or dead picture; a dead one is marked on its card today | nothing |
| SIT-F8 | P2 | M | One countdown and one list of changes, shared | when a second app needs each: TRA-F6 is the first; Inventory's warranties count their own days in `warranty.ts` |
| SIT-F9 | P2 | L | **Links between records**, confirmed by hand: `entity_links`, taking the stricter privacy of its two sides. The owner wants the site to feel connected, 2026-12-26 | the pairs and their order are in *How things join up* below; the first real pair is a recipe and its cookbook, REC-F10 |
| SIT-F10 | P3 | S | "Last updated" when shown from the saved copy | nothing |
| SIT-F31 | P2 | M | **Give the open page first use of database reads.** Reuse queued Finance and library requests on navigation. Bound the requests a preload can start, including follow-up pages. Keep saves independent and cancel queued work at sign-out. | Check WAT-F26 with DEV-F9 first. If calendar failures recur, [test allowing work during retry waits](../../performance/dev-loading-baseline.md#corrected-browser-comparison) while protecting active attempts. Measure FIN-F54 separately. Keep public, offline and Data Saver rules. [Audit](../ROADMAP.md#first-comparison) |
| SIT-F11 | P2 | M | Sign in with a passkey: Face ID or Touch ID, no password | Supabase has it in beta since May 2026, so its calls may change. Keep the password until it is settled. Check that it counts as the second step (`aal2`); never loosen `is_admin()` for it |
| SIT-F12 | P3 | S | When a dead picture's page refuses to be read, find another | owner: a search provider and key |
| SIT-F14 | P2 | M | **Solid colours in place of washes and glass**, so the site looks less machine-made. Plain fills for pages, cards, tiles, navigation and dialogs. Kept: the shade behind words on a picture, and the map looks' colour chips, which show real map colours | change *Glassmorphism*, *Ambient gradients* and *Gradient metric cards* in `DESIGN_SYSTEM.md` first, because they ask for the opposite. Then `ambient-card` and `data-palette` (`src/theme/surfaces.css`), `gradient-metric-tile` (`motion.css:229`) and each `backdrop-blur`. One app first, for the owner to look at |
| SIT-F15 | P1 | L | **Every app tried on iPhone screens, start to finish**: see *Trying the site on iPhones* | stage 1 needs nothing; stage 2 needs a trial run |
| SIT-F16 | P2 | L | **Every app opens with no connection**, Finance and Beliefs too, showing what was last known and how old it is (SIT-F10). To look at only, at first | see *An app on the phone*. Finance is held in memory only today, as `docs/site/FEATURES.md` says; `SECURITY.md` should say what is kept once this is built |
| SIT-F17 | P3 | L | **A real iPhone app** around the same site: see *An app on the phone* | SIT-F16; an Apple developer account |
| SIT-F18 | P2 | M | **The dot sphere comes alive**: dots that flow into a marbled, liquid ball while something is working, and settle when done | `src/components/ui/thinking-sphere.tsx`. Still for reduced motion; stops off screen; no new library if a canvas will do |
| SIT-F19 | P3 | M | An opened card fits the screen, with the page behind held still. A long one is split into steps or tabs | check each at 320px and in the larger size; words never shrink to fit |
| SIT-F20 | P3 | S | Try the owner's font list on one page: Space Mono titles, Doto figures, Departure Mono tables, Space Grotesk for reading | owner looks first: `DESIGN_SYSTEM.md` keeps Doto and Space Mono on every page, and Thoughts waits for real essays before a reading face. Departure Mono comes in steps of 11px, so 22px is its smallest here |
| SIT-F21 | P3 | M | One set of dot-matrix icons, drawn for the site | after SIT-F14 |
| SIT-F22 | P3 | S | A date field starts on today where today is the likely answer | never a finish or watch date by itself |
| SIT-F25 | P3 | S | Upvotes on Links and Recipes | suggested: only the owner's, as a star. Votes from visitors would be the first public write, against *Not built on purpose* and the `is_admin()` rule |
| SIT-F26 | P2 | L | **A look of its own for each app**, one strong idea each on the shared base: see *A look for each app* | after the improvement review; the owner picks which, one app at a time |
| SIT-F27 | P1 | L | **Show less at once.** Every page brought to the rule *Show what is needed now* in `DESIGN_SYSTEM.md`, one app at a time: see *What to trim first* | the owner picks from the list; done together with that app's look, SIT-F26 |
| SIT-F33 | P2 | M | **Hierarchy, the 8-point grid and the type scale on what is already built**, one app at a time, to the rules added to `DESIGN_SYSTEM.md` on 2026-12-27. A test then stops new sizes off the scale, as the spacing test does for the 4px step | done with SIT-F27 for the same app. About 53 sizes in square brackets of 10 and 11px, and 44 of 20 and 30px, to look at |
| SIT-F32 | P3 | S | **A full-bleed hero, tried on one app**, with layered glass over it. Suggested: one trip in Travel, or an opened book | the owner sees it before a second app gets one |
| SIT-F29 | P2 | S | **What a card names, filters.** Author, genre, brand, category, skill and status in an opened record open that app's list with only those. Done once in `src/collections/` | the filters exist in the address already; a photo's place does not |
| SIT-F23 | P2 | S | **The pretend account, for every app.** A local copy of the database already has one, with an invented Finance profile (`npm run dev:test`, `supabase/README.md`). Add invented rows for the other apps | never on the live database. SIT-F15 uses it to add, change and delete |
| SIT-F24 | P3 | M | A nightly job that uses a model's free tier for small jobs, such as sorting links. Confirmed by the owner, 2026-12-26 | a key. A short list of allowed fields from public rows, with no person's name: free tiers may keep what they are sent. The site works the same without it |
| SIT-F13 | P3 | L | Search by meaning | last, and only if plain search measurably fails; see below |

## Cleanups

| ID | Size | What |
|---|---|---|
| SIT-C2 | S | `data-inspector="open"` rules in `src/theme/responsive.css` never match |
| SIT-C8 | S | About 50 unused imports and variables, most in Finance. `npx tsc -p tsconfig.app.json --noEmit --noUnusedLocals` lists them; turn that check on once it is clean |
| SIT-C3 | S | Four one-off generators nothing refers to: `backfill-books.mjs`, `build-city-map.mjs`, `generate-atlas-labels.mjs`, `generate-dot-map.py`. Owner: keep or delete |
| SIT-C4 | S | `README.md` lists 6 of the 11 server functions |
| SIT-C5 | S | Run `test:sql`, `check:layout` and the check that hosted matches the schema files in CI; all three are run by hand |
| SIT-C9 | M | Is there too much of our own? List each control built here beside what the browser or an installed part already gives, and drop what earns nothing |
| SIT-C10 | M | **The database's sorting rules were updated by a Postgres upgrade and its text indexes were not rebuilt**, so it logs a warning thousands of times a day. Rebuild them, then mark the new version as in use. A wrong order could hide a row from a search or let a duplicate in; none has been seen | owner approves: it holds up writes for a moment. After a backup |
| SIT-C6 | S | The function files load `supabase-js` 2.39.8, which matches a low-severity notice (GHSA-8r88-6cj9-9fh5). No function calls the part concerned; raise it at the next deploy of all eleven |

## Owner's own steps, outside the code

- Turn on two-factor sign-in at `/auth` ("Set up two-factor"). Until then the second step does not apply.
- Supabase's Postgres minor upgrade, from the dashboard. Not offered on 2026-12-21; look again from January
  2027, take a copy first, then link and rebuild the local stack (`supabase/README.md`).
- Delete the `VITE_TMDB_BASE_URL` secret in GitHub Actions; nothing reads it.
- On the laptop, run `npm run db:reset` in the local copy once. Its timetable calls the live site every hour and is refused; `supabase/seed.sql` now takes that timetable out.
- When to move to the fresh GitHub project.
- Whether to leave GitHub Pages for a managed host, below.

## A look for each app

For SIT-F26. The owner asked for looks to learn from, 2026-12-26. Type, colours and controls stay shared
([DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md)); each app gets one object of its own. Travel's, Books' and
Recipes' are the owner's choice. The rest are suggestions, not agreed.

| App | The one idea | Learn from |
|---|---|---|
| Books | A shelf of real spines (BOO-F10) | Stripe Press, Verso |
| Travel | A passport of stickers (TRA-F26) | Airported |
| Watchlist | A wall of posters, and a ticket stub for each film seen | Letterboxd, Mubi |
| Recipes | A map with a pin for each dish where it is from (REC-F9), and a wall of cookbooks (REC-F10) | the owner's ideas; Mela and printed cookbooks for the card |
| Inventory | A product catalogue: each thing cut out on plain ground with its specification | Teenage Engineering, Braun catalogues |
| Photos | A contact sheet, then one picture alone on the page | Glass, printed contact sheets |
| Finance | A paper statement: large quiet figures, ruled lines | Copilot Money, Mercury |
| News | A newspaper front page: one lead, columns, no cards | Techmeme, printed papers |
| Thoughts, Articles | A well-set page with notes in the margin | Maggie Appleton, Gwern |
| Inspiration, Links | A pinboard that fills the screen | Cosmos, Are.na |
| Beliefs | A commonplace book: one ruled page with notes in the margin. Built, 2026-12-26 | the owner's choice |
| Dev | A departure board of services | airport split-flap boards |
| About | A printed CV with a timeline: built 2026-12-26 for the Experience tab | Read.cv |

## What to trim first

For SIT-F27. Each app's plan has its own row saying what comes first and what waits. Suggested from its pages at phone
size with invented rows, 2026-12-26, so real pages may differ; not agreed yet. In this order, most crowded or most used first:

[WAT-F19](../watchlist/PLAN.md), [FIN-F52](../finance/PLAN.md), [NEW-F10](../news/PLAN.md), [DEV-F6](../dev/PLAN.md),
[THO-F13](../thoughts/PLAN.md), [BOO-F12](../books/PLAN.md), [REC-F11](../recipes/PLAN.md), [TRA-F28](../travel/PLAN.md),
[PHO-F7](../photos/PLAN.md), [PRO-F8](../projects/PLAN.md), [ART-F8](../articles/PLAN.md), [LIN-F10](../links/PLAN.md), [INS-F6](../inspiration/PLAN.md).

What every list app shares is done once, here: edit and delete move off each card into the opened card on a phone, a
long list starts short with "Show all" and the count, and an empty section is left out.

## How things join up

Reviewed 2026-12-26, because the owner wants the site to feel like one connected thing. Two halves: inside an app,
what is named opens (each app's *Everything named opens* row); between apps, the pairs below. Home already links to six
apps, Travel's packing list reads Inventory, and News reads the computers in it. News also saves a headline to Articles. Check existing links before adding a new one.

| Pair | What the owner gets | How it is matched | Row |
|---|---|---|---|
| Payment and Inventory item | What a thing cost, from the bank, and its receipt date for the warranty | Date, amount and shop, offered; the owner says yes | FIN-F18, INV-F11 |
| Trip and payments | What a trip cost, on the trip | The trip's dates, offered; the owner takes some out | FIN-F18 |
| Leave and trips | A day off shows the trip it is for, and a trip the leave it uses | Dates | with FIN-F18 |
| Streaming bill and Watchlist | What each service costs beside what was watched on it this month | Service name, confirmed once | SIT-F9 |
| Recipe and cookbook | Books opens a cookbook on its recipes; a recipe opens its book | Picked on the recipe | SIT-F9, REC-F10 |
| Photo and place | A city on the map shows its photos; a photo opens its place and trip | Place name and date, confirmed | SIT-F9 |
| Author and Inspiration | A person's books on their card | Same name | SIT-F9 |
| Essay, article, book and belief | What a belief or an essay rests on, and what a book led to | Picked | SIT-F9, BEL-F4 |
| Computer and AI models | The item in Inventory says which models it can run | Exists in News; show it on the item | SIT-F9 |
| Cinema payment and film | "Did you see this?" on the day, straight into the diary | Date and merchant, offered | SIT-F9 |

- **Offered, never assumed.** A match is a suggestion with Yes and No. A wrong link is worse than none.
- **The stricter side wins.** A link is seen only by who may read both ends. Payments, leave, prices and private
  beliefs never show on a page a visitor can read, not even that a link exists.
- **Both ends show it**, in the same small place on the opened record.

Every record in a public list app has an address already (`recordAddress` in `src/collections/record-address.ts`); one in Beliefs does not yet, as nothing links to it.

Pair each app's *Everything named opens* with its trim. The proposed first link is recipe to cookbook (SIT-F9). Review the rest with the [roadmap](../ROADMAP.md#work-to-combine-after-review).

## Decisions that bind

### The test

**Easy to view, easy to find things, lean.** A change earns its place only if it makes the project smaller or
makes something easier to find. Judged by finding, not by line count.

### One app, one folder

Each app is one folder in `src/features/`, named by its id in `src/apps/manifests.ts`, and one folder in
`docs/`. Shared code stays shared only while two apps use it. Four things are outside on purpose:

- `src/components/ui/`: the plain building blocks (button, dialog, checkbox, the card a pill opens into) stay
  there even when one app is the only user today, because `DESIGN_SYSTEM.md` offers them to every app.
- `src/lib/finance/`: pure sums, also used by Money Hub, and written to run on a server later (7.I).
- `supabase/functions/` and `supabase/schemas/`: the Supabase tools fix their place. Each app's plan names its own.
- `src/hooks/useResume.ts`: Home and Finance both read it.

Apps may read a list or a rule from another app (Home does); controls and styles two apps use go in
`src/components/shared/`.

### Trying the site on iPhones

`check:layout` opens every page at five widths in Chromium, with invented rows, and looks for covered buttons and
pages wider than the screen. It is not Safari, presses through no whole task, and does not run by itself.

1. **Safari's engine, every iPhone size.** Playwright's WebKit at 375, 390, 393, 402, 420, 430 and 440px, upright and
   on its side. In each app, one whole task: add something, find it, change it, delete it. Runs on GitHub for each
   branch.
2. **Apple's own simulator**, with real Safari: its toolbar, the keyboard over a form, the notch. It needs a Mac;
   GitHub lends one free to public repositories. Not proved: that Safari can be driven there. Try one page first.
3. **Speed.** Load time, slow presses and jerky scrolling against a limit for each page. Counted by the run: animations
   that never end, and drawing that goes on under an open menu or sheet. Both made the menu stutter over Travel on
   the owner's iPhone, 2026-12-27. A simulator runs at the Mac's speed, so a real iPhone has the last word: a short list to
   try by hand, app by app.

Invented rows only, because the repository's runs and their pictures are public. A run leaves pictures and a list. A
fault becomes a row in that app's plan, with an ID, only after someone has looked at it; the plans are the tickets.

### Each thing is stored once

Things owned are in Inventory, places and trips in Travel, films in Watchlist, books in Books. Other apps refer
to them and keep no copy. A new app earns a place when it has its own daily use, a view a card grid cannot
give, and a link to something already here.

### Hosting portability (7.I)

The site is on GitHub Pages and may move. Little is tied to it, and moving is mostly an upgrade:

| Thing | Where | On a host that sets headers |
|---|---|---|
| Content policy sent as `<meta>` | `inject-csp-meta` in `vite.config.ts` | a real header; `frame-ancestors` starts working |
| `frame-guard.ts` in place of `X-Frame-Options` | `src/main.tsx` | the header does it; keep the guard as well |
| `X-Content-Type-Options`, `Permissions-Policy` not set | `SECURITY.md` | both can be set |
| HSTS comes from `github.io` | `SECURITY.md` | ours to set |
| A file per public page, and `404.html` | `scripts/public-pages.mjs`, run by `postbuild` | a rewrite rule; only private addresses' 404 answer goes away |

What keeps that open: `src/lib/finance/` stays pure; anything facing a model or a document is written against
plain HTTP; storage goes through one module; no new `<meta>` header workarounds.

**If it moves**, all of these change together, or sign-in and bank linking break: `url` in
`src/config/site.json` and the preview pictures; Supabase Auth's site address and redirects; the `SITE_ORIGIN`
secret; TrueLayer's redirect; the content policy; the rewrite rule; a redirect from the old address. Cloudflare
Pages, Netlify and Vercel all build from a private project. Neither the site nor Supabase needs the other to move.

### Public by default, private in the database

A public page explains the owner to a stranger in under a minute; a private page saves the owner a decision.
Private means refused by the database's rules, never only hidden on the page.

### Derive before fetch (8.0)

Before adding a field to an outside call, check that the stored rows do not already answer it.

### The database after a change

After each migration run both Supabase advisors. Expected: security clean but for the accepted `is_admin`
notices and leaked-password protection, performance clean but for unused indexes.

### Search

In this order: words, then shared tags and links, then meaning. The first two work with no key. An index holds
an allowlist of fields, never whole rows. Finance is never sent for embedding, and Beliefs only to a model on
the owner's own device.

### Not built on purpose (8.J)

Friends, public lists, comments, follows and leaderboards: this site has one user. Two-way sync with SQLite:
The backup on Dev gives the copy without the conflicts. Google or Apple sign-in: it makes that account the key to Finance.
The owner raised both again on 2026-12-26. SIT-F16 answers the first and SIT-F11 the second.

### An app on the phone

1. **Now:** Add to Home Screen gives an icon and a full-screen window.
2. **SIT-F16:** it opens with no connection.
3. **SIT-F17:** a real app around the same site, iPhone first. Only this can read Apple Health and the photo library or
   put a widget on the Home Screen. It needs Apple's yearly fee and a Mac to build on. Start it when Health is wanted.

**Finance and Beliefs may be kept on the owner's device** (the owner, 2026-12-26), on the website and in the app, so
both open offline with the last known figures. Three things come with it:

- Kept only on a device the owner chooses, never by itself on any browser that signs in. Signing out removes it.
- The least that is useful: balances, bills and recent payments; never bank keys or stored documents.
- In the app, the copy is encrypted and opens with Face ID. A website cannot protect it as well, so there it leans on
  the phone's own lock.

**Changes made offline wait** (the owner: later). Watchlist's are sent later already. For the rest, decide first what
happens when two devices changed the same thing.

### Places to look for ideas

Named by the owner: chartosaur.com (graphs), designbookmark.com/motion (movement), Paper (`paper.design`, a drawing
board an agent can use), pixel-me.tokyo (a pixel portrait). A reference, never a rule: `DESIGN_SYSTEM.md` decides.

## Not checked

- Real devices: iPhone Safari's toolbar and keyboard, iPad split view, the larger size, 200% zoom.
- A signed-in upload and a saved link on the live site; a real HEIC. `file-signature.ts` reads 32 bytes and
  refuses a HEIC that names its type late; widen it only if a real file trips it.
- `truelayer-sync` and `watchlist-cron-sync` run by a signed-in owner since the October probes.
- Rebuilding an empty database from `supabase/schemas/`.
- Very short windows and high zoom. A page that scrolls as a whole there is not built; build it only if a measured failure needs it.
- For anyone copying the project: `README.md` and `SECURITY.md` name this project, and two applied migrations
  carry the owner's address, so a copy needs its own `admin_users` step.
