# Site state
Updated 2026-12-26. Branch `claude/fix-site-bugs`. Not merged, not live. What is left is in [PLAN.md](PLAN.md); the index of every app is [docs/README.md](../README.md).

## Last closed: the twelve site bugs, SIT-B1 to SIT-B12
- Code: all twelve are fixed on `claude/fix-site-bugs` and their rows are gone from `PLAN.md`. Nothing is on `main` and nothing is live.
- Done: a changed form asks before it closes; deleting a record or replacing its picture deletes the uploaded file and its smaller copy; the owner check retries; the theme holds across tabs and from ⌘K; the sidebar stays shown; sign-out clears the owner's local settings; storage blocked opens and keeps nothing; keyboard sign-in; shared-list fixes; the site map and one file per public page (`scripts/public-pages.mjs`, run by `postbuild`).
- Also fixed: SIT-B13, found by the Inventory chat: a reload within about 1.5 s of a save showed the old list for up to 10 minutes.
- A photo's `display/` copy, which `claude/fix-photos-bugs` adds, is deleted with it too. On 2026-12-26 this branch merged without conflicts with each of the other eight `claude/fix-*-bugs` branches, tried one at a time.
- DEV-F5 went with SIT-B2 and is removed from `docs/dev/PLAN.md`.
- Live check, read only, 2026-12-26: the photos folder holds 1 file, in use, 0 leftovers.

## Still open, same as what closed
- **Migration not applied to hosted.** `supabase/migrations/20261226190000_public_buckets_admin_listing.sql` was written and run on a scratch Postgres 16 only.
- **Not merged, not live.** Nothing from this branch reaches GitHub Pages or the hosted database until it is merged and published.
- **GitHub Pages, not checked:** that it answers the new page files as found, including `/watchlist` and `/thoughts`, which are both a file and a folder. Only visible after publishing.
- **Not checked:** real iPhone and Safari; a signed-in upload and delete on the live site.
- check:layout: 235 page views at each display size, 0 faults.
- Review: the reviewer (Opus) found four points (leave planner choices lost at sign-out, an import cycle, a migration comment, a sign-in label). All are fixed; the fixes were not reviewed again.
- graphify and floorplan not run (not installed here); typecheck:functions ran only in CI.

## Next
1. Published together with the other apps' fixes: apply the migration to hosted first (dry run, then push), then merge to `main`.
2. Then check the page files on GitHub Pages, including `/watchlist` and `/thoughts`.
3. SIT-F1 (in `PLAN.md`).

## Not checked (carried forward)
- Real devices: iPhone Safari's toolbar and keyboard, iPad split view, the larger size, 200% zoom. `check:layout` does not see clipped words or one figure printed over another.
- A signed-in upload and a saved link on the live site; a real HEIC. `file-signature.ts` reads 32 bytes and refuses a HEIC that names its type late.
- `truelayer-sync` and `watchlist-cron-sync` run by a signed-in owner since the October probes.
- Rebuilding an empty database from `supabase/schemas/`.
- "What if I spend" pressed live; Income filing on real payments.
- The nightly logo job (05:20 UTC) had not been seen to run on 2026-12-25.
- Service worker on iOS Safari and replaying offline edits: untested.

## Still open, carried forward
- At 1440px the page's side gutter measures about 20px because it scales with the window. On Home at 1440x1000 the fact cards need a small scroll. Both left alone.
- `ship-check` 93 of 100 on 2026-12-25, no blockers: files over 300 lines, console lines in two sync functions. `npm audit`: 4 moderate, one build-time cause in Tailwind 3.4, no fix published.
- Review points left alone: hover looks stay after a tap, arrow keys do nothing in the choice pills, the highlight's spring is slower than 300ms (the owner's preset).
- Older worktrees still say `major_version = 15` for the local database.
- A 3 s wait can still be hit on two loads within 20 s. The 2026-12-17 News table write is unexplained.
- Service worker fails to register in in-app browsers. The second try for a failed page file is tested, not seen live.
- Over 1,000 lines on purpose: `FinanceDataContext.tsx`, `DotMatrixGlobe.tsx` (one drawing routine), `holiday-planner.ts` (one search).

## Checks
| Check | Date | Result |
|---|---|---|
| The twelve site bugs (SIT-B1 to SIT-B12), on `claude/fix-site-bugs` | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,844 tests; build; Impeccable 0 issues (3 advisories); a scripted browser run (Chromium, invented rows) of the form, owner check, blocked storage, two-tab theme, sidebar, keyboard sign-in and sign-out; migration run on a scratch Postgres 16; check:layout on 235 page views at each display size, 0 faults; reviewer (Opus) found four points, fixed, not reviewed again; CI green; graphify and floorplan not run (not installed here); typecheck:functions ran only in CI |
| Every app in its own folder (earlier close) | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,798 tests, then 4,841 with `main` (to `3067918`) merged in; build; Impeccable 0 issues (3 advisories); the built stylesheet holds the same 2,012 rules as before, with the theme in the same order; computed styles compared before and after on Home, Travel, News, Watchlist and Money Hub, 0 differences; `check:layout` on 235 page views at each display size, 0 failures; reviewer (Opus) found one changed style order and some lost open items, all fixed, the fixes not reviewed again; graphify, floorplan, ship-check and typecheck:functions not run (not installed there; no function was changed) |
