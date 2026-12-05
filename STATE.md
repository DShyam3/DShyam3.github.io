Updated 2026-12-05. Branch `main` (local, ahead of `origin/main` by Watchlist Step 1 merge `89a0b39b` + Step 2 4-hub nav, Tonight backlog picker, Season 0 cleanup, TMDB episode-group support, and season-complete button fix; not yet pushed).

## Live DB & Edge Functions (2026-12-05)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261205223000_watchlist_no_season_zero_and_episode_groups` (deleted 37 legacy Season 0 / 534 untitled episodes, added `CHECK (season_number >= 1)` on `tv_show_seasons`, added `tv_shows.tmdb_episode_group_id`), `20261205180000_watchlist_watch_links`, `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed:** `tmdb-proxy` (allows `tv/{id}/episode_groups` and `tv/episode_group/{id}`), `watchlist-cron-sync` (auto-detects & locks TMDB "Seasons" episode groups, moves existing episode rows in place, and only claims cooldown on shard 0 so manual 3-shard syncs never hit 546 CPU limit), `news-sync` (`a054839f`), `travel-photo`.
- **DB hygiene:** Deleted 2 duplicate movie rows (`2941` The Matrix, `2922` Oppenheimer); 7/8 merged anime shows (Bungo Stray Dogs, Dan Da Dan, Frieren, Hell's Paradise, Jujutsu Kaisen, Shangri-La Frontier, Solo Leveling) are already split in live DB.

## Landed locally on `main` (not yet pushed)

- **Watchlist Step 1 (`4b8d3e99`, merged via `89a0b39b`):** steady detail views, offline shell & Service Worker, 30-day IndexedDB cache + ratings persistence, idempotent offline edit queue (`offline-edits.ts`), and shareable title & Library shelf/filter URLs (`useTitleInAddress.ts`).
- **Watchlist 4-hub nav & Tonight backlog picker:** 4 hubs (`Today · Library · Discover · Diary`), `LibrarySubNav`, unified `Diary · Year in Review · Stats`, deterministic `tonight-picker.ts` + `TonightSection.tsx`.
- **TV Seasons hygiene, sharded manual sync & UI fixes:**
  - `WatchlistDetailDialog.tsx` falls back to `useWatchlist().toggleSeasonWatched` for admins so "Mark S1 complete" / "Season complete" appears in every entry point (`Today`, `Franchises`, `Discover`, `YourWeek`, `Schedule`, `Library`).
  - `supabase/functions/_shared/episode-groups.ts` (+ 5 Deno tests) shared by `watchlist-cron-sync` and `WatchlistContext.tsx` so new and synced shows split multi-season TMDB S1 merges automatically and stay locked on `tv_shows.tmdb_episode_group_id`.
  - `WatchlistContext.tsx` manual Sync now runs 3 shards sequentially (matching pg_cron) so full manual syncs don't hit 546 CPU Time exceeded; `CollectionCard.tsx` strip keys include index to prevent duplicate-key React warnings.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + Deno `episode-groups.test.ts` (5/5) + `SeasonEpisodeList.test.ts` (4/4) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (local) | 2026-12-05 | All green: lint 0/0, typecheck & Deno check clean, build green, 0 anti-patterns |

## Still open / unverified

- **Not yet pushed to `origin/main`:** Watchlist Step 1 merge + 4-hub nav, Tonight picker, episode-groups client support, and season-complete button fix are local on `main` pending commit/push.
- **Pending next sync / manual resync:** *Kaiju No. 8* (the 1 remaining merged single-season anime show) will split on the next Sync or tonight's nightly `watchlist-cron-sync` run.
- **Deferred from Step 1 review (`REHAUL_PLAN.md`):** bind `offline-edits.ts` queue to user id with 30-day age limit; share one detail-field mapping between `title-details-query.ts` and `WatchlistContext.tsx`.
- **Unverified on real hardware:** iOS Safari SW/back-swipe/focus, real network-offline edit replay against live Supabase, iPhone Universal Link handoff, Travel 8.F photo EXIF upload, and rendered browser spot-check of the new 4-hub nav + `Watch Tonight` card layout.
- **News (`a054839f`):** speed figures are estimates; Anthropic has no RSS feed; ~12 open repos give HF 401; HF deadline path unexercised.

## Next

1. Commit & push `main` (once approved) so Step 1 + 4-hub nav + `Watch Tonight` + season fixes go live on Pages.
2. Next in `REHAUL_PLAN.md` "Watchlist as one place": **Title details filled in** (discarded OMDb/TMDB fields), **Announced, not dated**, and **Diary heatmap + episode spoiler guard**.

## Blockers

None.
