# Site state

Updated 2027-01-02 · [Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## Colour on every page
SIT-F34. Published to `main` on 2027-01-02; check the [Pages workflow](https://github.com/DShyam3/DShyam3.github.io/actions/workflows/deploy.yml) for the pushed commit. No database change. Each app has its own colour on its menu icon and empty pictures; coloured tiles and bars in Finance, Watchlist and Books; Today's card signs, the News lead story and Home's Lately row. The rule is in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md), *Colour on every page*.
`npm run ci` passes with the newest Bills change joined in. One review (Opus): no bugs, eleven smaller points fixed, the fixes not reviewed again. Seen in Chromium with invented rows by day and night, and at 320, 440 and 820px on some pages.
Not checked: `check:layout` (Playwright was not installed in that checkout), real rows, Safari, a real iPhone, the import and search cards that open over a page.

## Pre-push CI gate
Published to `main` on 2027-01-02: added `npm run ci` in `package.json`, switched both `.github/workflows/deploy.yml` and `.github/workflows/ci.yml` to run it as one shared source of truth, added `.githooks/pre-push` (requiring clean `HEAD` and passing `npm run ci` before any push to `main`, enabled via `prepare` when `core.hooksPath` is unset), and updated `AGENTS.md`. One review (Pro): findings fixed, the fixes verified by `npm run ci` and the live `pre-push` hook during push, not reviewed again. Note: older worktrees checked out before `.githooks/` existed do not run the relative hook until rebased/merged onto `main`.

## One scroll bar everywhere
Published to `main` on 2027-01-02: every box that scrolls has the same slim bar, drawn in `src/index.css`. Also in Watchlist's Today on a wide screen: long titles in Updates no longer overlap, and below 1100px of height the page scrolls as one. Lint, typecheck, 5,632 tests, the build and Impeccable pass. `check:layout`, run with the bars showing, passes on all 53 pages; `/finance/income/breakdown` timed out once at 1024px and passed on a second run.
Seen in Chrome with invented data. Not seen in Safari, Firefox, on a phone or with real rows.

## Bars in ticks
Published to `main` on 2027-01-02: no tick is cut in half, at the ends of a bar or where its parts meet. The owner pointed at the average day on A year in hours; the same was fixed on every bar. All 48 pages were opened and searched for it; cards and sheets that open over a page were not. The rule is in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md) and a test holds the joins.

## Small fixes the owner pointed at
Published to `main` on 2027-01-02: no picture on an empty Asset allocation card, 4× on the Travel replay, every Inventory item without "Show all", even space round the buttons under a list, and a turned book that stands on the shelf's line. Lint, typecheck, 5,629 tests and the build pass; `check:layout` passed on the five changed pages before three small review fixes, which were tried in Chrome alone. Not tried in Safari, on a phone or with real covers.
Open: 72 card headings are too small for Doto and show in Space Mono. The owner has not said whether to change them.

## Banks on opening, names that open, order of a list
FIN-F35, FIN-F46, TRA-F29 and SIT-F6, joined and published to `main` on 2027-01-02. Check the [Pages workflow](https://github.com/DShyam3/DShyam3.github.io/actions/workflows/deploy.yml) for the pushed commit. No database or server change. Details are in [Finance](../finance/STATE.md) and [Travel](../travel/STATE.md).
Joined: lint 0/0, both typechecks, 5,629 app and 279 Edge tests, the build and Impeccable pass. `check:layout` passes on every page at five widths and both text sizes; the pages that reloaded during the first, cold run passed on a second. A second review (Opus) of the whole found two small points, both fixed.
On a phone, Links and Inspiration now keep their category under Filters, beside the order. No real book has a rating and no real recipe a time yet, so "Highest rated" and "Quickest" do not show. Left: LIN-F3, links grouped by site.
Not checked: signed in on the live site, real rows, a real bank sync, a real iPhone, Safari.
Left: `CommandDock.tsx` closes the open record before a search result, which Travel no longer needs. Automatic bank syncs are listed as Manual.

## Taps through the loading screen, and Undo for favourites
Live since 2027-01-02, `main` at `37672673`: the loading screen catches every tap until it is gone. Reproduced, then checked in Chromium with and without Reduce Motion; not on a real iPhone.
Also live, `main` at `62bd2143`: Undo after removing a favourite. Tried with invented films.

## Live: FIN-F9, FIN-F10, NEW-F7, PHO-F4, part of REC-F12
Live since 2027-01-02, `main` at `c06adb22`; [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53268666864) passed. No database change.
Next: SIT-F32 on an opened recipe. SIT-F15, iPhone testing, is on hold until the owner brings it up.
Lint, typecheck, all tests, the build, Impeccable and `check:layout` on `/finance`, `/news`, `/photos`, `/recipes`, `/thoughts`, `/links` and `/travel` pass. Undo was proven on a local database and in Chromium with invented rows; the search's requests on hosted. `reviewer` read it once; its fixes were tested, not reviewed again.
Also here: smaller map pins, which the owner asked for, and 44px buttons in notices.
Not checked: signed in, a real iPhone, several real HEIC photos at once, a dropped connection during an Undo.
Known: a payment moved by more than two days is offered again if the same line is imported from a different file.

## Arrivals, map pins and camera details
Live since 2027-01-02, `main` at `c6ce43d6`; [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53236305946) passed: WAT-F6, the pins, grouping and country search of REC-F12, and PHO-F2. Shared links now show a picture, and name projects too. Hosted migration `20270102100000` was applied first and matches the file; asked as a visitor, the date taken is refused.
Lint 0/0, typecheck, build, 5,523 tests, Impeccable 0 and the SQL tests passed; layout passed on Recipes, Photos, Today, Travel and Watchlist at five widths. The reviewer (Opus) found two bugs and six smaller points; all are fixed and not reviewed again.
Not tried: a real phone's photo, a real iPhone, signed in on the live site, a real shared link. No recipe has a place and no photo has details yet, so neither shows with real rows.

## Today and shared links to pieces
Live since 2027-01-02, `main` at `4201c71a`; [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53222832231) passed: the private [Today](../today/FEATURES.md) page with a line on Home (IDE-1, ABO-F2), and a shared link to a piece of Thoughts that shows its own title (THO-F15). No database or server change. The reviewer (Opus) found seven points; all are fixed and not reviewed again. A second rewatch log was built here at the same time as the live one and dropped.
Opened live as a visitor: Home without the owner's line, `/today` and `/finance` sent Home, Thoughts and the Diary, without errors. Thoughts holds no published piece, so no real one has a page of its own yet.
Tried in Chromium with invented rows: signed in, as a visitor, with nothing to show, with lists that fail, and going between Today and Finance. Not tried: real rows, offline, a real iPhone, a screen reader, a real shared link.

## Live since 2027-01-01
- **Rewatches, kits and project pages** (WAT-F3, INV-F6, PRO-F1), `main` at `0540adcd`, [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53218701905) passed; hosted migrations `20270102090500`, `20270102091000` and `20270102092000`. The last seven review fixes were not reviewed again. Not tried signed in on the live site, nor with a real picture upload.
- **Thoughts pages and drafts, city visits from flights**, `main` at `a32576a9`; hosted migration `20270102090000`. See [Thoughts](../thoughts/STATE.md) and [Travel](../travel/STATE.md).
- **Passport, photos, filters and search** (TRA-F26, WAT-F21, FIN-F47, PHO-F1, SIT-F29, SIT-F2). Search was not tried signed in; saved planner places are not searched.
- **Episode ratings** (WAT-F28, DEV-F13). What is still to see is in [Watchlist](../watchlist/STATE.md).
- **Database housekeeping** (SIT-C10): indexes rebuilt and the collation version refreshed to 2.40. `template1` still logs a harmless warning; it belongs to Supabase.

## Voyager's Chart theme
Live: one map theme, icon set and chart style over every page, glass menus and dialogs, nothing under 12px. Rules and the owner's references are in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#charts). Use `src/components/ui/icons.tsx`; `lucide-react` is gone.
Seen only with invented data in Chrome. Blur speed on a real phone and Safari are not checked; the iPhone simulator check waits, at the owner's word.

## Hosted backfill follow-up
WAT-F27, NEW-F12 and DEV-F12 are live from `140e38dd` with hosted migration `20261231090000`. Signed-in Dev matched the hosted records. Forecasts are unverified, and no historical episode was repaired. Versions and checks are in [Dev](../dev/STATE.md#hosted-backfills).

## Hosted API guards
Live with hosted migrations `20261229193000` and `20261231140000`: Streaming allows 990 per billing month and OMDb 900 per UTC day.
**Keep Streaming paused.** It has no budget row or claims. Verify the current UTC billing start, next reset and fresh subscription-wide usage. Get separate owner approval before [activation](../dev/API_BUDGETS.md#activation-after-approval), then reconcile provider readings.

## Finance queue
Live at `67575b43`: the ledger gets the next free Finance slot; the six-read limit, foreground promotion, TV and writes are unchanged. One signed-in sample queued less but finished later, so a speedup is unproven and the earlier Finance spike is unexplained. WAT-F26 still needs a signed-in calendar test. See the [snapshot comparison](../../performance/finance-snapshot-plans.md), the [replay](../../performance/finance-constrained-replay.md) and the [benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison).

## Checks, 2027-01-02
Joined with `main` at `38489ae0`: lint 0/0, app typecheck, build and 5,509 app tests passed. Impeccable found 0 anti-patterns. Ship-check scored 90/100, beta, 0 blockers. Layout passed on all 53 pages at five widths, and on Today and Finance in the larger text. No edge function changed, so their typecheck and tests were not run.

## Still unverified

- Real iPhone Safari: keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. iPad split view, larger text, 200% zoom and clipping beyond the automated layout check.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild.
- This batch signed in or on a real phone. INV-F14 on a real shop link, and the recipe import, map and wall on real recipes.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance "What if I spend", Income filing, and FIN-B5 with a real Trading 212 export.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale wrongly, units can stay singular, and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling, and the selected highlight motion exceeds 300 ms. Readiness notes also flagged large files and console lines in two sync functions.
