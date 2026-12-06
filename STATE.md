Updated 2026-12-06. Branch `main`. Head = `origin/main` (batch A docs commit, on top of `d0da0cc6`). Working tree clean after that commit.

## Shipped on `origin/main`

- Supabase audit batch A (`d0da0cc6`): legacy `finance_data`/`finance_defaults` dropped (exported to gitignored `backups/`, md5-verified); `watchlist_collection_upcoming` dropped, Coming soon reads the parts cache; ledger read profile-only; `tv_show_episodes_up_next_idx` swapped for `tv_show_episodes_created_at_idx`; news-sync writes only changed leaderboard rows. Decision: `REHAUL_HISTORY.md` "Supabase audit batch A: what was dropped, and which rewrites stay".
- API usage history: `api_usage_daily` + `api_usage_by_day` + nightly rollup; every external call counted (`measuredFetch` in five functions, browser asset loads by hostname); /dev four new cards, 7d/30d from the daily view. Decision: `REHAUL_HISTORY.md` "API usage is rolled up, not deleted". Commit `0cb4bfc8`.
- Migrations pushed to hosted (`yvtiybyuifkiwyrnjebe`): `20261206200000_supabase_audit_batch_a` (after the `d0da0cc6` Pages deploy succeeded), `20261206190000_api_usage_daily`, `20261205223000_watchlist_no_season_zero_and_episode_groups`, `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- Deployed: `watchlist-cron-sync` and `news-sync` again for batch A (preflight 200); `links-check` v6, `links-metadata` v4, `item-image` v5 (`verify_jwt` on, preflight 200); earlier `tmdb-proxy`, `travel-photo`.
- Monthly credit score reminder (`credit_scores_due` in `src/lib/finance/alerts.ts`).
- News multi-benchmark leaderboards; Library card-contained scrolling; Watchlist as one place (`45e51e55`).

## Last checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-06 | 0 errors, 0 warnings (batch A tree) |
| `npm run typecheck` + `typecheck:functions` | 2026-12-06 | green |
| `npm run test:functions` (Deno) | 2026-12-06 | 153 passed |
| Vitest watchlist + finance | 2026-12-06 | 977 passed |
| `rls-admin-check` + default-privileges tests | 2026-12-06 | pass |
| `npm run build` | 2026-12-06 | green |
| `impeccable detect src/` | 2026-12-06 | 0 anti-patterns |
| `npm run ship-check` | 2026-12-06 | 90/100, 0 blockers |
| reviewer (Opus) | 2026-12-06 | all findings fixed |
| Hosted, after push | 2026-12-06 | three tables and old index gone, new index present. news-sync run by hand: 1st run LMArena returned 500s/timeout upstream (logs); 2nd run all four boards 1,025 rows read, 0 written, 0 removed, `ai_arena_scores` updates unchanged at 11,618 |
| Browser, local stack | 2026-12-06 | ledger request is `profile_id=eq.…` only; Discover Coming soon shows a franchise film from the parts cache with one parts request. Local parts cache was 9 days old, so it was marked fresh first |

## Still open / unverified

- **Batch A:** live Discover Coming soon and the live finance ledger not opened in a browser after the Pages deploy (verified on the local stack only). Name-based arena prune not yet exercised with a real departure (0 removed so far). Next nightly watchlist-cron-sync run without the upcoming table not yet observed.
- **`watchlist_up_next` view** (`supabase/schemas/20_watchlist.sql` ~580): read by nothing in `src/`, `supabase/functions/` or `scripts/`, though its comment says both runtimes read it. Pre-existing. Drop or justify.
- **API usage:** first hosted cron run (03:30 UTC 2026-12-07) not yet observed; deployed functions only preflight-checked, their first counted calls not yet seen in `api_usage_events`; live /dev page not opened after Pages deploy; not checked on a real phone; 7d/30d totals cover whole London days.
- **Credit score reminder:** verified on the local stack only. Hosted `finance_credit_scores` `is_default` rows would remind a profile with no own scores about template dates. Owner call open: a bureau once logged reminds forever (no dismiss, no removal), so a lapsed service can only be silenced by deleting its history.
- **Unverified on real hardware / browser:** Library card-contained scrolling across portrait, landscape and short viewports; iOS Safari SW, back-swipe and focus; real network-offline edit replay against live Supabase; iPhone Universal Link handoff; Travel 8.F photo EXIF upload; rendered browser spot-check of the 4-hub nav and `Watch Tonight` card.
- **News:** speed figures are estimates; Anthropic has no RSS feed; about 12 open repos give HF 401; HF deadline path unexercised.

## Next (in order)

1. `watchlist_up_next` view: drop it, or justify it.
2. Batch Watchlist sync writes into one RPC per batch. `tv_show_episodes`: 123,570 updates on 14k rows, the biggest write churn left. Not in the plan yet; lives here until it has a home.
3. Dedupe repeated query keys for movies, tv_shows and favourites. Same status as 2.
4. Roadmap track after that: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), or the Finance tax-year decision.

## Blockers

None known.
