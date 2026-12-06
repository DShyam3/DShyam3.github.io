Updated 2026-12-06. Branch `main`. Head = `origin/main` = `0cb4bfc8` (API usage commit). Working tree holds uncommitted Supabase audit batch A (see below).

## In progress: Supabase audit batch A (uncommitted, local only)

- **Not shipped.** Nothing from batch A is on `origin/main` or on hosted. Built and verified on the local stack only.
- **Migration** `supabase/migrations/20261206200000_supabase_audit_batch_a.sql`: applied to the local stack only, not to hosted. Drops `finance_data`, `finance_defaults` (exported to gitignored `backups/`, md5-verified), `watchlist_collection_upcoming`, `tv_show_episodes_up_next_idx`; adds `tv_show_episodes_created_at_idx`.
- **Code (uncommitted):** Discover Coming soon reads the parts cache; `watchlist-cron-sync` no longer writes the upcoming table; finance ledger read is profile-only; news-sync writes only changed `ai_arena_scores` rows (`_shared/changed-rows.ts`, with tests).
- **Ship order (must be followed exactly):**
  1. Deploy `watchlist-cron-sync` and `news-sync`.
  2. Commit and push to `main`; wait for the Pages deploy.
  3. Only then `supabase db push --linked` (preview with `--dry-run` first). The migration drops `watchlist_collection_upcoming`, which the deployed cron and the live client still use.
- **Owner go-ahead needed** before steps 1-3.
- Decision: `REHAUL_HISTORY.md` "Supabase audit batch A: what was dropped, and which rewrites stay".

## Shipped on `origin/main`

- API usage history: `api_usage_daily` + `api_usage_by_day` + nightly rollup; every external call counted (`measuredFetch` in five functions, browser asset loads by hostname); /dev four new cards, 7d/30d from the daily view. Decision: `REHAUL_HISTORY.md` "API usage is rolled up, not deleted". Commit `0cb4bfc8`.
- Migrations pushed to hosted (`yvtiybyuifkiwyrnjebe`): `20261206190000_api_usage_daily`, `20261205223000_watchlist_no_season_zero_and_episode_groups`, `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- Deployed: `watchlist-cron-sync` v53, `news-sync` v6, `links-check` v6, `links-metadata` v4, `item-image` v5 (`verify_jwt` on, preflight 200); earlier `tmdb-proxy`, `travel-photo`.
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
| Browser, local stack | 2026-12-06 | ledger request is `profile_id=eq.…` only; Discover Coming soon shows a franchise film from the parts cache with one parts request. Local parts cache was 9 days old, so it was marked fresh first |

## Still open / unverified

- **Batch A:** nothing verified on hosted. Browser checks ran on the local stack only.
- **`watchlist_up_next` view** (`supabase/schemas/20_watchlist.sql` ~580): read by nothing in `src/`, `supabase/functions/` or `scripts/`, though its comment says both runtimes read it. Pre-existing. Drop or justify.
- **API usage:** first hosted cron run (03:30 UTC 2026-12-07) not yet observed; deployed functions only preflight-checked, their first counted calls not yet seen in `api_usage_events`; live /dev page not opened after Pages deploy; not checked on a real phone; 7d/30d totals cover whole London days.
- **Credit score reminder:** verified on the local stack only. Hosted `finance_credit_scores` `is_default` rows would remind a profile with no own scores about template dates. Owner call open: a bureau once logged reminds forever (no dismiss, no removal), so a lapsed service can only be silenced by deleting its history.
- **Unverified on real hardware / browser:** Library card-contained scrolling across portrait, landscape and short viewports; iOS Safari SW, back-swipe and focus; real network-offline edit replay against live Supabase; iPhone Universal Link handoff; Travel 8.F photo EXIF upload; rendered browser spot-check of the 4-hub nav and `Watch Tonight` card.
- **News:** speed figures are estimates; Anthropic has no RSS feed; about 12 open repos give HF 401; HF deadline path unexercised.

## Next (in order)

1. Ship batch A in the order above (owner go-ahead needed).
2. `watchlist_up_next` view: drop it, or justify it.
3. Batch Watchlist sync writes into one RPC per batch. `tv_show_episodes`: 123,570 updates on 14k rows, the biggest write churn left. Not in the plan yet; lives here until it has a home.
4. Dedupe repeated query keys for movies, tv_shows and favourites. Same status as 3.
5. Roadmap track after that: Health & Fitness (Part 4), Goals & Habits, Recipe JSON-LD import (8.I), or the Finance tax-year decision.

## Blockers

None known. Batch A waits on the owner's go-ahead, not on a fault.
