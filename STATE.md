Updated 2026-12-06. Branch `main`, head = `origin/main` (the API usage commit, on top of `c7916166`). Working tree clean after that commit.

## Live DB & Edge Functions (last push, 2026-12-06)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261206190000_api_usage_daily`, `20261205223000_watchlist_no_season_zero_and_episode_groups`, `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed 2026-12-06:** `watchlist-cron-sync` v53, `news-sync` v6, `links-check` v6, `links-metadata` v4, `item-image` v5 (all `verify_jwt` on, preflight 200). Earlier: `tmdb-proxy`, `travel-photo`.
- **Hosted backfill:** `api_usage_daily` 1,843 rows, 2026-11-20..2026-12-05, 107,288 requests = raw total before today. Cron `api-usage-rollup` scheduled `30 3 * * *`.

## Shipped on `origin/main`

- API usage history: `api_usage_daily` + `api_usage_by_day` + nightly rollup; every external call counted (`measuredFetch` in five functions, browser asset loads by hostname); /dev four new cards, 7d/30d from the daily view. Decision: `REHAUL_HISTORY.md` "API usage is rolled up, not deleted".
- Monthly credit score reminder (`credit_scores_due` in `src/lib/finance/alerts.ts`).
- News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).

## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-06 | 0 errors, 0 warnings (uncommitted tree) |
| `npm run typecheck` + `typecheck:functions` | 2026-12-06 | green; Deno `test:functions` 148 passed |
| Vitest full suite | 2026-12-06 | 3383/3384. `holidays.test.ts` 2,000-year range timed out under full-suite load; 180/180 alone; file untouched |
| `npm run build` | 2026-12-06 | green |
| `impeccable detect src/` | 2026-12-06 | 0 anti-patterns |
| `npm run ship-check` | 2026-12-06 | 90/100, 0 blockers, no findings in changed files |
| reviewer (Opus) | 2026-12-06 | findings fixed |
| Browser, local stack | 2026-12-06 | /dev 30d Overview reads `api_usage_by_day`; tile.openstreetmap.org and umami rows recorded |
| Pushed credit score reminder (`c7916166`) | 2026-12-06 | lint, build, impeccable green; `alerts.test.ts` 39/39 |

## Still open / unverified

- **API usage:** first hosted cron run (03:30 UTC 2026-12-07) not yet observed; deployed functions only preflight-checked, their first counted calls not yet seen in `api_usage_events`; live /dev page not opened after Pages deploy; not checked on a real phone; 7d/30d totals cover whole London days (up to a day past 168h/720h). Known, unchanged.
- **Credit score reminder:** verified on the local stack only. Hosted `finance_credit_scores` `is_default` rows would remind a profile with no own scores about template dates. Owner call open: a bureau once logged reminds forever (no dismiss, no removal), so a lapsed service can only be silenced by deleting its history.
- **Unverified on real hardware / browser:** Library card-contained scrolling across portrait, landscape and short viewports; iOS Safari SW, back-swipe and focus; real network-offline edit replay against live Supabase; iPhone Universal Link handoff; Travel 8.F photo EXIF upload; rendered browser spot-check of the 4-hub nav and `Watch Tonight` card.
- **News:** speed figures are estimates; Anthropic has no RSS feed; about 12 open repos give HF 401; HF deadline path unexercised.

## Next (in order)

1. Supabase audit batch A: `REHAUL_PLAN.md` "Supabase audit, 2026-12-06 — batch A". Tracking is shipped; owner said to proceed after tracking.
2. Batch Watchlist sync writes into one RPC per batch (today one row per HTTP call). Not in the plan yet; lives here until it has a home.
3. Dedupe repeated query keys for movies, tv_shows and favourites. Same status as 2.
4. Roadmap track after that: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), or the Finance tax-year decision.

## Blockers

None known.
