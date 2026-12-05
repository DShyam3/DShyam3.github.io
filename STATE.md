Updated 2026-12-05. Branch `main` pushed to `origin/main` with Watchlist Step 1 (steady detail views, offline shell/queue, title & shelf URLs), 4-hub nav (`Today · Library · Discover · Diary`), `Watch Tonight` backlog picker, and enriched title details.

## Live DB & Edge Functions (2026-12-05)

- **Migrations pushed** (`yvtiybyuifkiwyrnjebe`): `20261205180000_watchlist_watch_links` (backfilled 1,687 Wikidata + 84 TMDB homepage + 89 Streaming Availability rows), `20261205143000_watchlist_subscriptions`, `20261205170000_news`.
- **Deployed:** `watchlist-cron-sync` (platforms, Wikidata + TMDB homepage + Streaming Availability deep links paced at 1 req/sec), `news-sync` (`a054839f`), `travel-photo`.

## Landed on `main` (2026-12-05, pushed)

- **Watchlist Step 1 (`4b8d3e99`, merged `89a0b39b`):** steady detail views, offline shell & Service Worker, 30-day IndexedDB cache + ratings persistence, idempotent offline edit queue (`offline-edits.ts`), and shareable title & Library shelf/filter URLs (`useTitleInAddress.ts`) with Back restoration.
- **4-hub nav & `Watch Tonight` (`27df0cd3`):** replaced 7 tabs with `Today · Library · Discover · Diary`, added `/watchlist/discover`, `LibrarySubNav` (`Active · Finished · Favourites · Franchises`), unified `Diary · Year in Review · Stats`, and added deterministic `Watch Tonight` backlog picker (`tonight-picker.ts`, `TonightSection.tsx`) with duration/subscription filters and 24h `Not tonight` snooze.
- **Enriched title details (`7a518e47`):** `detail-facts.ts` (+ tests), `tmdb-types.ts`, `useTMDB.ts`, `WatchlistDetailDialog.tsx`, `WatchlistDetailParts.tsx` (`TitleFactsStrip`), `SeasonEpisodeList.tsx`, and `library-query.ts` — UK BBFC age cert, tagline, IMDb/TMDB vote counts, origin/language, studio/network, film budget & box office, clickable writers/composers, UK rent/buy providers, collection link, expandable full cast with character names, and per-episode `watched_at` dates.
- **Taste-driven `Upcoming` (`5a0621b9` + follow-up):** renamed Discover's `Coming soon` to `Upcoming`, dropped the 180-day cap and cinema-only filter, queried TMDB with top positive / without avoided genres (`upcomingGenreParams`), and ranked by taste relevance first with a gentle soonness boost (`upcomingRelevanceScore`) and sooner-date tie-breaking.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + Vitest (`detail-facts`, `tonight-picker`, `spacing-grid`, `manifests`, 54 Watchlist files) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` | 2026-12-05 | All green: lint 0/0, typecheck clean, tests green, build green, 0 anti-patterns |

## Still open / unverified

- **Remaining in `REHAUL_PLAN.md` "Watchlist as one place":**
  1. **Announced, not dated** (undated / in-production titles from loved directors, actors, creators, and franchises).
  2. **Diary heatmap + episode spoiler guard** (year-at-a-glance watch heatmap + hide unwatched episode titles/scores).
  3. **Deferred from Step 1 review:** bind `offline-edits.ts` queue to user id with 30-day age limit; share one detail-field mapping between `title-details-query.ts` and `WatchlistContext.tsx`.
- **Unverified on real hardware:** iOS Safari SW/back-swipe/focus, live network-offline edit replay against Supabase, iPhone Universal Link handoff, Travel 8.F photo EXIF upload, and live Pages check of the 4-hub nav, `Watch Tonight`, and `TitleFactsStrip`.
- **News (`a054839f`):** speed figures are estimates; Anthropic has no RSS feed; ~12 open repos give HF 401; HF deadline path unexercised.

## Next

1. Build **Announced, not dated** (personalised undated radar for loved people & franchises) or **Diary heatmap + episode spoiler guard**.

## Blockers

None.
