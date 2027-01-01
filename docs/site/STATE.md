# Site state

Updated 2027-01-01 · `codex/loading-and-feature-audit` · HEAD `eee354bb` · [Site plan](PLAN.md) · [All apps](../README.md) · [Audit](../FEATURE_AUDIT.md) · [Roadmap](../ROADMAP.md)

## In progress
WAT-F3 rewatch log, INV-F6 kits, THO-F1 and THO-F2 pages and drafts, PRO-F1 case study. Approved by the owner 2027-01-01 to build; publishing, and the database change before it, each need a new yes. Lead on `claude/elegant-mccarthy-x2jil7`, started 21:15 UTC from `2fcb05e3`.
Order: 1. `migration` writes three migrations and the types, nothing applied. 2. Three `builder` worktrees: Watchlist; Inventory; Thoughts with Projects, which share one way for a record to have its own page. 3. `reviewer`, checks, docs, the owner's yes, then database, then site.
Decided: a rewatch is of a film, a series or one of its seasons, kept beside the first date, which stays on the title; read by the owner only. Kits are public like the items in them, with no prices. A thought with no publish date is a draft the database gives to nobody else. An address is made from the title once and never changes.
Step 1 is done in `a8a1ffaa`: tested on plain PostgreSQL 16, not on hosted. Step 2 is running since 23:10 UTC in local worktrees on `claude/q-rewatch`, `claude/q-kits` and `claude/q-pages`, not pushed.
Next: merge those three into this branch as they finish, then step 3. Nothing has been sent to the hosted database.

## Five features
Live: `main` at `a12a2d7c`, [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53185702114) passed. The passport (TRA-F26), everything named opens in Watchlist (WAT-F21), the pay graph (FIN-F47), full-screen photos (PHO-F1) and names that filter in the lists (SIT-F29). No database or server change. The reviewer (Opus) found seven points in the first four, then six in the lists and those fixes; all are fixed, the last six not reviewed again. Pressed in Chromium at phone size with invented rows, signed in. Not tried: a real iPhone (sharing a passport page, swiping photos, the edge swipe back), a screen reader.

## Search everything
SIT-F2 is live since 2027-01-01, `main` at `f2aa4700`; [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53171947866) passed. No database or server change. With it went a Travel fix: with a city open, Back changed the address and the page stayed. The review's seven points are fixed and were not reviewed again. Tried in Chromium at iPhone size with invented rows; not signed in, not on a real phone. Saved planner places are not searched.

## Episode ratings

WAT-F28 and DEV-F13 are live at `85c513f4` with the two Watchlist bug fixes. What is still to see is in [Watchlist](../watchlist/STATE.md).

## Database housekeeping
SIT-C10 is done on hosted, 2027-01-01: the 109 indexes in `public` and `supabase_migrations` were rebuilt and the recorded collation version refreshed to 2.40. Supabase's own indexes were checked and were in order. Warnings for this database stopped at 12:08 UTC; `template1` still logs one a minute, belongs to Supabase and is harmless. No separate backup was taken first.

## Voyager's Chart theme

Updated 2027-01-01 · pushed to `main` from `claude/voyagers-chart` at the owner's word. No database change.
Done here: one map theme over every page, one icon set, one chart style, lighter paper, and the dashboard structure on Finance's Today and Cash flow. It closes SIT-F14 and SIT-F21. Rules and the owner's ten references are in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#charts).
Seen only with invented data in Chrome. Not seen: real rows, a signed-in session, a real phone, Safari.
Joined with the January batch: its folded pages keep their structure and take this look. Its style guide is in DESIGN_SYSTEM.md. A branch started before this one may still import `lucide-react`, which is gone: use `src/components/ui/icons.tsx`.
The theme is live: [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53136237371) passed.
Glass menus and dialogs, no bars under the header or over the footer, and a theme dial that stops after one half-turn: joined with the search work and pushed to `main` at the owner's word, 2027-01-01. Blur speed on a real phone is not checked.
Every label under 12px is now 12px, mostly in Watchlist's opened titles, and a test keeps it so: pushed to `main` at the owner's word, 2027-01-01.
Next: the owner looks at the live site. The iPhone simulator check waits, at the owner's word.

## Hosted backfill follow-up
WAT-F27, NEW-F12 and DEV-F12 are committed in `140e38dd`. Hosted migration `20261231090000` is verified. `watchlist-cron-sync` v66 and `news-sync` v14 are active with JWT verification enabled.
The first overnight snapshot recorded all 16 measures and OMDb reservations matched logged calls before these worker updates. Streaming remains paused with no recorded calls since the pause.
The push to `main` including `140e38dd` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52935257115). The public bundle returned HTTP 200. Signed-in Dev matched hosted records for distinct work, quota status and title totals. Five scheduled News v14 runs included one partial refresh. The latest refreshed every source. Watchlist v66 ran on 2027-01-01. No manual sync or historical episode repairs. Forecasts and real phones remain unverified.

## Hosted backfills
DEV-F6, DEV-F8 and DEV-F11 have a [verified hosted migration and five active functions](../dev/STATE.md#hosted-backfills).
All 16 measures matched the signed-in desktop dashboard in the prior release.
The push to `main` containing `c6eb4bdb` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52854782557). The public bundle returned HTTP 200 and includes Backfills and polling.

## Hosted API guards
The prior release at `f1570213` included `26b948fe`. The [Pages build and deployment](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52746632552) passed.
Hosted migration `20261229193000` is applied with RLS enabled. That release activated `watchlist-cron-sync` v63 (now v66) and `tmdb-proxy` v36 with JWT settings preserved.
**Keep Streaming paused.** A read-only database check confirmed all three Watchlist jobs are active and Streaming has no budget row or claims. Verify the current UTC billing start, next reset and fresh subscription-wide usage. Get separate owner approval before [activation](../dev/API_BUDGETS.md#activation-after-approval), then reconcile provider readings.
The `main` push at `9524bcaa` passed [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52978497008). The public Dev bundle returned HTTP 200 with both caps. Hosted [migration `20261231140000`](../../supabase/migrations/20261231140000_streaming_quota.sql) is verified. Streaming allows 990 per billing month and OMDb 900 per UTC day.

## Finance queue

The [Pages release](https://github.com/DShyam3/DShyam3.github.io/actions/runs/52597108082) at `67575b43` included the Finance queue change. A signed-in Dev session confirmed it: Finance and TV returned HTTP 200, and all preloads completed with no errors or table writes. In this sample the ledger queued less, waited longer for headers and finished later overall. A live speedup remains unproven, and the earlier Finance spike is unexplained. TV bypasses the queue. WAT-F26 still needs a signed-in calendar test. The ledger gets the next free Finance slot; the six-read limit, foreground promotion, TV and writes are unchanged. The [snapshot comparison](../../performance/finance-snapshot-plans.md) and [replay](../../performance/finance-constrained-replay.md) found CPU-sensitive loading order and no multi-second stall. [Dev](../dev/STATE.md) separates queue time from API time; the [WAT-F26 benchmark](../../performance/dev-loading-baseline.md#corrected-browser-comparison) saw preloads reach headers before navigation on every successful calendar listing. A preload can still overlap the next retry.

## Checks
| Date | Scope | Result |
|---|---|---|
| 2027-01-01 | Episode ratings | Lint 0/0, both typechecks, build, 5,391 app tests and 278 Edge tests passed. Isolated PostgreSQL 17 upgrade, fresh schema and concurrent claims passed. Graphify and Floorplan refreshed. |
| 2027-01-01 | Episode audit | Mock Chrome passed five widths at both text sizes, including empty history and errors. Impeccable found 0 source issues, 3 advisories and the four existing signed-out findings. Ship-check scored 91/100, beta, 0 blockers. Semgrep skipped. |

## Still unverified

- Real iPhone Safari: keyboard, toolbar, drawers, shortcut, timer sound, screen wake, service worker and offline replay. iPad split view, larger text, 200% zoom and clipping beyond the automated layout check.
- Signed-in live saves, upload, shared link, RSS follow, recipe import, real HEIC, Dev jobs and cooldown, storage review and [backup on the phone](../dev/STATE.md). Restore and an empty database rebuild.
- This batch signed in or on a real phone. INV-F14 on a real shop link, and the recipe import, map and wall on real recipes.
- Owner runs of `truelayer-sync` and `watchlist-cron-sync` since the October probes. Finance "What if I spend", Income filing, and FIN-B5 with a real Trading 212 export.
- Service worker registration fails in some in-app browsers. Recovery from a failed page file was only tested locally.

## Known limits

- A stale Articles tab can replace a finish date. Unusual ingredient lines may scale wrongly, units can stay singular, and cup weights are approximate. HEIC type markers after the first 32 bytes may be refused.
- Hover can persist after touch, choice pills lack arrow-key handling, and the selected highlight motion exceeds 300 ms. Readiness notes also flagged large files and console lines in two sync functions.
