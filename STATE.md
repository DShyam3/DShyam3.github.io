Updated 2026-12-05. Branch `main` pushed to `origin/main` with Watchlist streaming subscriptions & mobile Universal Link handoff, plus live migration `20261205143000_watchlist_subscriptions` and deployed `watchlist-cron-sync`, plus the News tab (`d3b3d557`, pushed; Pages run 47534950365 succeeded, CI Test step green). News review fixes `a054839f` pushed and `news-sync` redeployed.

## Live DB & Edge Functions (2026-12-05)

- **Migration `20261205180000_watchlist_watch_links` pushed & backfilled** (`yvtiybyuifkiwyrnjebe`): `watch_links jsonb` on `movies` and `tv_shows` + service-role `set_watch_links` RPC; Wikidata backfill populated direct deep links on **1,687** rows (1,332 movies, 355 shows).
- **Migration `20261205143000_watchlist_subscriptions` pushed** (`yvtiybyuifkiwyrnjebe`): owner-only `watchlist_subscriptions` table (wrapped `(SELECT public.is_admin())` RLS, no `anon` grants) + `platforms text[]` on `movies` and `tv_shows`.
- **`watchlist-cron-sync` deployed**: writes `platforms` and TMDB `homepage` `watch_links`, runs `fetchWatchLinks` in the nightly Wikidata pass (`P1874` Netflix, `P7595`/`P7596` Disney+, `P8055` Prime Video, `P9586`/`P9751` Apple TV+, `P827` BBC iPlayer, `P4110` Crunchyroll `G…` IDs, `P856` official URL), and queries Movie of the Night's Streaming Availability API (`STREAMING_AVAILABILITY_API_KEY`, capped at 10/shard = ≤30/day + 1 on single-title resync) for licensed titles missing a deep link.
- **Migration `20261205170000_news` pushed + `news-sync` deployed** (`yvtiybyuifkiwyrnjebe`): `news_sources` (9 AI feeds), `news_items`, `ai_models`, `ai_arena_scores`, public read / admin write; pg_cron `news-sync` at `15 */2 * * *`. First run 200: 9/9 feeds, 160 headlines, 340 models (154 open, 142 sized), 427 Arena rows.
- **`travel-photo` deployed**: strict JPEG allowlist (`DQT`, `DHT`, `SOF0`–`SOF2`, `DRI`, `SOS`).

## Landed (2026-12-05)

- **Hygiene & quick wins (pushed to `main`):** `npm run ship-check` verified at **90/100 with 0 blockers** (remaining app-code HIGHs are `react-router@7.18.3` and `ws@8.21.1`; other 4 HIGHs are in `.agents/skills/`); added missing composite keys (`finance_bank_accounts_id_profile_id_key`, `idx_finance_transactions_profile_id_id`) and `finance_tax_configs` effective-from indexes to `supabase/schemas/40_finance.sql`; fixed `BudgetSurface.tsx` `handleEditItem` to preserve `linkedAccountId` via `...item`.

- **Watchlist streaming subscriptions & Universal Links** (pushed to `main`):
  - `src/features/watchlist/subscriptions.ts` (+ `subscriptions.test.ts`), `useWatchlistSubscriptions.ts`, `ServicesPopover.tsx` (admin-only toolbar popover grouped into Subscriptions & Free UK TV).
  - `provider-links.ts` (+ `provider-links.test.ts`): switched Prime Video to `primevideo.com` for native app Universal Link handoff; added `Paramount+`, `NOW`, `Channel 4`, `Crunchyroll`.
  - `WatchlistCard.tsx` + `PlatformLogo.tsx` (`muted` prop): shows `Watch online` pill + dimmed provider logo for unsubscribed services (owner-only; visitors see normal platform badges).
  - `WatchlistDetailDialog.tsx`: hero eyebrow platform logo is directly clickable with `↗` (Universal Link handoff, 44px coarse-pointer hit area; `Watch online` + muted clickable provider logo when unsubscribed), removing the duplicate button row below the hero. Fixed *Percy Jackson and the Olympians* (`tv_shows.id=177`) back to `Disney+` (was flipped to `Netflix` by a 2026-10-07 TMDB sync).
  - `watchlist-shelves.ts`, `LibraryFiltersPopover.tsx`, `WatchlistPage.tsx`, `WatchlistFinished.tsx`: owner-only `My subscriptions` and `Watch online (incl. unsubscribed)` platform filters + multi-platform matching.
  - `src/integrations/supabase/types.ts` regenerated; `supabase/schemas/20_watchlist.sql` updated.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + `test:functions` (129) + Vitest Watchlist & RLS (51 files / 720 tests) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-05 | All green: lint 0/0, both typechecks clean, Deno & Vitest green, build green, 0 anti-patterns (3 advisories) |
| `ship-check` + `lint` + `typecheck` + `rls-admin-check.test.ts` (5/5) + `build` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-05 | `ship-check` 90/100 (0 blockers, up from 86/100); lint 0/0, typecheck clean, RLS 5/5, build green |

## Still open / not verified

- **News — open, unverified:** speed figures are estimates, not measured on real hardware; Anthropic has no RSS feed; ~12 open repos give Hugging Face 401 (no size/licence).
- **News review fixes** (`a054839f`, pushed; Pages run 47561321036 succeeded; `news-sync` deployed, hosted run 200 on 2026-12-05: 9/9 feeds, 332 models, 427 Arena rows, usage batched to 3 rows): RAM kits read only on RAM lines (LPDDR5X/GDDR6X/"3X" GPU names safe), RTX label only for known GeForce, RAM spill with unknown GPU bandwidth is Too slow when the RAM share caps it under 5 tok/s, disabled-source headlines dropped in the query (inner join before the limit) and deleted at sync start, 45 s Hugging Face budget, Arena deduped by name. Unexercised: the Hugging Face deadline path (only 4 lookups ran). Accepted: a run killed by the platform time limit loses that run's usage rows.

- **Watchlist subscriptions — live check:** once GitHub Pages finishes deploying, sign in as admin to toggle services in `Services` popover, confirm *Tulsa King* shows `Watch online` + muted `Paramount+`, trigger sync to backfill `platforms[]`, and verify `Open on Prime Video` / `Netflix` / `Apple TV+` / `Disney+` Universal Link app handoff on iPhone.
- **Previous Pages live checks:** verify footer scroll lock, rounded-card scrollbars, per-season synopsis/cast swap, Discover/franchise hero pop-ups, Franchise picker admin save, and Holiday Optimiser on `/finance`.
- **Travel 8.F remaining:** production signed-in photo upload EXIF check through `travel-photo`.
- **Real mobile device check:** iPhone/iPad (Travel map, pinch/touch, pull-cord touch drag, Safari at 200% zoom).

## Next

1. Confirm GitHub Pages deploy succeeds and spot-check Watchlist subscriptions + iPhone Universal Links live.
2. Pick next code track from `REHAUL_PLAN.md` (`supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None.
