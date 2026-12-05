Updated 2026-12-05. Branch `main` pushed to `origin/main` with Watchlist streaming subscriptions & mobile Universal Link handoff, plus live migration `20261205143000_watchlist_subscriptions` and deployed `watchlist-cron-sync`. Tree is clean.

## Live DB & Edge Functions (2026-12-05)

- **Migration `20261205143000_watchlist_subscriptions` pushed** (`yvtiybyuifkiwyrnjebe`): owner-only `watchlist_subscriptions` table (wrapped `(SELECT public.is_admin())` RLS, no `anon` grants) + `platforms text[]` on `movies` and `tv_shows`.
- **`watchlist-cron-sync` deployed**: writes `platforms` alongside `platform` on nightly/manual sync (`getPlatforms` in `sync-helpers.ts`).
- **`travel-photo` deployed**: strict JPEG allowlist (`DQT`, `DHT`, `SOF0`–`SOF2`, `DRI`, `SOS`).

## Landed (2026-12-05)

- **Watchlist streaming subscriptions & Universal Links** (pushed to `main`):
  - `src/features/watchlist/subscriptions.ts` (+ `subscriptions.test.ts`), `useWatchlistSubscriptions.ts`, `ServicesPopover.tsx` (admin-only toolbar popover grouped into Subscriptions & Free UK TV).
  - `provider-links.ts` (+ `provider-links.test.ts`): switched Prime Video to `primevideo.com` for native app Universal Link handoff; added `Paramount+`, `NOW`, `Channel 4`, `Crunchyroll`.
  - `WatchlistCard.tsx` + `PlatformLogo.tsx` (`muted` prop): shows `Watch online` pill + dimmed provider logo for unsubscribed services (owner-only; visitors see normal platform badges).
  - `WatchlistDetailDialog.tsx`: adds `Where to watch` Universal Link action row below the hero.
  - `watchlist-shelves.ts`, `LibraryFiltersPopover.tsx`, `WatchlistPage.tsx`, `WatchlistFinished.tsx`: owner-only `My subscriptions` and `Watch online (incl. unsubscribed)` platform filters + multi-platform matching.
  - `src/integrations/supabase/types.ts` regenerated; `supabase/schemas/20_watchlist.sql` updated.

## Last checks

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `typecheck:functions` + `test:functions` (129) + Vitest Watchlist & RLS (51 files / 720 tests) + `build` + `impeccable detect src/` + `graphify` + `floorplan` | `main` (pushed) | 2026-12-05 | All green: lint 0/0, both typechecks clean, Deno & Vitest green, build green, 0 anti-patterns (3 advisories) |

## Still open / not verified

- **Watchlist subscriptions — live check:** once GitHub Pages finishes deploying, sign in as admin to toggle services in `Services` popover, confirm *Tulsa King* shows `Watch online` + muted `Paramount+`, trigger sync to backfill `platforms[]`, and verify `Open on Prime Video` / `Netflix` / `Apple TV+` / `Disney+` Universal Link app handoff on iPhone.
- **Previous Pages live checks:** verify footer scroll lock, rounded-card scrollbars, per-season synopsis/cast swap, Discover/franchise hero pop-ups, Franchise picker admin save, and Holiday Optimiser on `/finance`.
- **Travel 8.F remaining:** production signed-in photo upload EXIF check through `travel-photo`.
- **Real mobile device check:** iPhone/iPad (Travel map, pinch/touch, pull-cord touch drag, Safari at 200% zoom).

## Next

1. Confirm GitHub Pages deploy succeeds and spot-check Watchlist subscriptions + iPhone Universal Links live.
2. Pick next code track from `REHAUL_PLAN.md` (`supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None.
