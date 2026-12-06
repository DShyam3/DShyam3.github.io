Updated 2026-12-06. Branch `main` pushed to `origin/main` (credit score reminder, on top of peer commit `7a49dd9a`, watchlist Recent Discover answers dialog).

## Live DB & Edge Functions (2026-12-06)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261205223000_watchlist_no_season_zero_and_episode_groups`, `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed:** `news-sync` (LMArena Text + Code/WebDev + Vision + Epoch AI ECI leaderboards), `tmdb-proxy` (episode_groups endpoints), `watchlist-cron-sync` (TMDB episode groups, shard-0 cooldown, per-episode OMDb fallback), `travel-photo`.

## Shipped on `origin/main`

- **Monthly credit score reminder:** `Needs Attention` on the Home dashboard lists bureaus with a score ever logged but none this month (`credit_scores_due` in `src/lib/finance/alerts.ts`, wired through `useFinanceAlerts.ts` and `AlertList.tsx`). Local test DB holds 3 `finance_credit_bureaus` and 3 `finance_credit_scores` test rows from browser verification (`supabase db reset` clears them).
- **News multi-benchmark leaderboards:** LMArena Text, Code/WebDev, Vision, and Epoch AI ECI in `NewsPage.tsx`, `ai-catalogue.ts`, `useNewsData.ts`, and `supabase/functions/news-sync/` (fixed off-grid `px-1.5` -> `px-2`).
- **Library card-contained scrolling:** Added `layout="contained"` to `AppShell.tsx` and `src/theme/responsive.css`; `WatchlistPage.tsx` keeps search and category controls fixed above a focusable `app-scroll` results region, with a keyboard-reachable "Show more" button.
- **Watchlist as one place (`45e51e55`):** Complete, including Diary heatmap, spoiler guard, announced undated titles, Season 0 DB guard, TMDB episode groups, 3-shard manual sync (`1/3`–`3/3`), and OMDb per-episode fallback.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + Vitest (News 26, SeasonEpisodeList 4, spacing-grid 2) + Deno (news-sync 10, episode-groups 5) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-06 | All green: lint 0/0, typecheck & Deno check clean, 47/47 targeted tests green, build green, 0 anti-patterns |
| `lint` 0/0 + `typecheck` + `typecheck:functions` + `build` + `impeccable detect src/` (3 pre-existing advisories, 0 anti-patterns) + Vitest `alerts.test.ts` 39/39 + `graphify update` + `floorplan` refresh/build | `main` (pushed) | 2026-12-06 | All green for credit score reminder |

## Still open / unverified

- **Credit score reminder:** verified on the local stack only; not on hosted DB/real ledger or a phone. Unverified: hosted `finance_credit_scores` `is_default` rows would make a profile with no own scores get reminded about template dates. Open owner call: a bureau once logged reminds forever (no dismiss, no bureau removal), so a lapsed service can only be silenced by deleting its history.
- **Unverified on real hardware / browser:** Library card-contained scrolling across portrait/landscape/short viewports, iOS Safari SW/back-swipe/focus, real network-offline edit replay against live Supabase, iPhone Universal Link handoff, Travel 8.F photo EXIF upload, and rendered browser spot-check of 4-hub nav + `Watch Tonight` card.
- **News:** speed figures are estimates; Anthropic has no RSS feed; ~12 open repos give HF 401; HF deadline path unexercised.

## Next

1. Pick the next roadmap track from `REHAUL_PLAN.md`: **Health & Fitness** (Part 4), **Goals & Habits**, **Recipe JSON-LD import** (Phase 8.I), or **Finance tax-year / `finance_tax_configs` decision**.

## Blockers

None.
