# State

Updated 2026-12-12. Branch `main`, pushing leave-policy + Income & tax redesign + concurrent Travel, Watchlist, and Dev work to `origin/main` after green lint, typecheck, and build.

## Sheet and dialog focus return (branch `claude/modest-greider-10120d`, committed, not pushed, not merged)
- Closing a sheet or dialog opened from state (no Trigger) returns focus to its opener: `useOpenerFocus` in `src/components/layout/useReturnFocus.ts`, used by `SheetContent` and `DialogContent`. A caller's `onCloseAutoFocus` calling `preventDefault` still wins; a Trigger-opened dialog is left to Radix; a sheet handing off to a dialog ("Other finance settings") passes its opener on and does not pull focus back. Vaul Drawer not changed.
- Browser-verified on localhost:8083 (keyboard and mouse): Book leave, Type one in, Edit setup, Import payslips, Edit setup → Other finance settings hand-off, footer Privacy (Trigger). Not verified: PayslipPanel → Edit hand-off and People sheets (no seed rows), iOS Safari.
- Sheets close at once (exit slide and overlay fade dropped, entrance kept), as `.glass-dialog` does, so Enter just after Escape no longer presses Save (verified: 0 presses, 1 on the old sheet). Hand-off openers now come from a map kept until each close handler runs.
- Open, after merge to main: delete the local `PlanPrefsSheet` `onCloseAutoFocus` in `src/features/finance/next/income/Leave.tsx` (main checkout only).
- Checks 2026-12-13, after the close-at-once change: lint 0/0, typecheck clean, build green, Vitest (components, hooks, income) 217 passed, impeccable 0 anti-patterns. No DOM test covers `useOpenerFocus` (Vitest is node-only); the browser runs are the check. The record inspector's desktop dialog (`WorkspaceInspector.tsx`) closes at once too: the old 150 ms fade held focus on BODY until it ended (over 2 s in a background page).

## Leave optimiser & policy (pushed)
- Leave policy and cross-year bridging: `leave_policy` on `finance_settings` (migration `20261212130000`, applied to hosted via `db push --linked`), planner and insights upgrades, buy-leave costing (`createBuyLeaveCostModel`), `suggestBetterNearbyDates` (±7-day shift tips in `BookLeaveSheet.tsx` with 1-click "Use dates" and on upcoming booked rows in `Leave.tsx`), `optimizeFor: 'best_value' | 'max_days'` toggle (defaulting to Best value so 3.3× beats 2.1× and 2030 cross-year `21 Dec–5 Jan` recommends `5 + 2 next yr → 16 off`, with clickable `Book instead` on `Or` alternatives), prev/next year boundary peek months on `LeaveCalendar.tsx` showing adjacent booked & planned holidays, and 4px spacing-grid fixes. Checks 2026-12-12: lint 0/0, typecheck 0, build green; leave + spacing suite 232 pass. Open: signed-in live check of Settings policy controls and Leave tab.

## This session: local, uncommitted (not shipped)
Finance → Income is switched locally to the Income & tax page at `/finance/income` (sub pages payslips, calculator, leave, people, breakdown). Figures stay masked when hidden. The old Tax & Pay page is at `/finance/income/old` ("Old page" link in the new header; banner links back), with its Tax Calculator and Money Hub pills.
- **Closed:** Setup as label-left rows with a read-only "Tax rates 2026/27" view; calculator chart, "Why it steps" and £10k table (`KeptChart.tsx`, `calculator-model.ts`, tested). Reviewer (Opus) ran; its bugs and risks are fixed. Decision in `REHAUL_HISTORY.md`: shared tax tables stay read-only. Switch-over done (`paths.ts`, `IncomeEntry.tsx`, `FinancePage.tsx`, `surfaces.ts`). `DESIGN_SYSTEM.md` "Charts": two owner-approved rules (a label touches the mark it names; a chart of a changing figure shows why).
- **People, Payslips:** unchanged this round (`people.ts`, 40 tests; employer logos; student loan card). People alerts carry counts and totals only.
- **Unverified:** setup not saved against real data, so the leave-year save is untested end to end; People Link, Hide and Settled not run on real data; the owner's reaction to the redrawn chart is heard as approval of the two chart rules only, so the chart itself is not yet confirmed; dark mode; Santander cashback rule; impeccable's live scan cannot reach admin-only `/finance`.
- **Open, before the old page can be deleted:** the new page has no manual add payslip, edit payslip or rescan, no job popup or career-gap rows, no "clear bank matches", and the old Tax Calculator is not yet compared with the new Calculator; Money Hub not yet moved to Thoughts; package benefits editable only through Other finance settings.
- **Open, other:** arrow-key navigation in segmented choices; no overlap check or delete on Leave; segmented controls not on PillSwitch; hover not gated to `@media (hover: hover) and (pointer: fine)`. Not built: JobDetail, other finance tabs.

## Loading, saves and Dev
- Work spans pushed `4515f19d`, local `18086d6d` and uncommitted changes. Owner preloading, safer Finance and collection edits, Watchlist and Travel fixes, Dev counters and read-only storage review are in the tree. Remaining client, cron and LGTM exporter changes have no confirmed deployment.
- Verified hosted `20261212120000` (ledger index and deferred budget guard) and `20261212120100` (combined Dev status), also tested locally with rollback. No private files removed. No OTLP configuration or recent trace IDs observed. Verify live writes, Grafana ingestion, full offline lifecycle and physical mobile.
- Synthetic Chrome read 14,130 transactions in 15 unique pages. After 10s, Finance, Travel, Inventory, News and Links needed only a shared image on entry. Fresh public reloads of Home, Inventory and Library made zero API reads.

## Watchlist follow-up — local, uncommitted
- Discover gives initial reads priority, reuses cached collection data and mixes recommendation sources across pages. Upcoming fills one grid with up to 24 titles. Skip these hides only the displayed batch for 90 days.
- Home-platform ranking (pushed; `sync-logic.ts`, `useTMDB.ts`, `watchlist-cron-sync/sync-helpers.ts`, `index.ts`): `getPlatforms` promotes a title's TMDB `homepage` or originating `networks` platform to index 0 when confirmed in UK `watch/providers` (21 Vitest + 18 Deno tests pass). Open: deploy `watchlist-cron-sync` to hosted and run a sync so multi-platform originals like *Percy Jackson* flip from Netflix to Disney+.
- Signed-in local Chrome showed favourite and watch reasons, taste chips and answer counts. Show more kept the first 15 of 21 unique suggestions in place. Two subsequent local reloads showed 12 picks in 8.2 s and 2.2 s. Public Upcoming showed 24 cards. Simulated skips, replacements, reload and keyboard focus passed at desktop and 390px. Still open are signed-in writes, hidden-title influence and real phones.

## Travel
- Pushed in `4515f19d` — Places, Wrapped and Trips redesign, anchored zoom, stars, six map styles including Survey and optional Satellite daylight. Live Pages verification remains open.
- Local, uncommitted — responsive refinements, distance-based replay, aircraft and ferry silhouettes, OpenStreetMap local names at 1 km and finer, device position and accuracy. Include both package files and the Vite policy change with the new map modules.
- Chrome desktop and simulated phone layouts checked. Local production preview returned HTTP 200 for OpenStreetMap, showed “You near Covent Garden” at simulated ±19 m and replayed sample flights and ferries. Next verify signed-in Travel, a real phone and device location.

## Earlier, pushed (not all seen live)
- `4515f19d`: classifier guesses (seen signed-in, plausible; two-word towns, `LNK` guard, a new Uber Eats spelling open); category reset, own-money transfers, site warm-up (seen signed-in 2026-12-11; `rename_to` still reaches the stored name on save; reference-prefixed payer names still split).
- `f9ca17d7`: Dev dashboard and LGTM observability (migration `20261211120000` hosted; signed-in `/dev` check open; OTLP secrets not configured). News at phone width unverified.
- Migration `20261210120000` (hosted): account identifiers, Edit Account and sort code / last 4 not seen signed-in. Cashback summary card likewise.
- Boosted Savings manual balance is an estimate, **unverified**; owner supplies the real balance.
- `a2df707a`: Jobs popup and leave planner. Open: signed-in check; a second employer's first payslip can leave a job not current (`paidElsewhereSince`); two owner leave entries need fixing in data.
- Hosted, not in git: `20261208100000_clear_bulk_mark_watch_dates` (backup local only).
- Carried forward, unverified: iOS Safari SW/back-swipe/focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist favourites backfill.

## Last checks
| Check | Date | Result |
|---|---|---|
| `npm run lint` | 2026-12-13 | 0 errors, 0 warnings |
| Both typechecks and production build | 2026-12-12 | passed, large chunk warning |
| Vitest, `src/features/finance`, `src/lib/finance`, `src/theme` (local, income task) | 2026-12-12 | 79 files, 2,521 tests passed |
| Full Vitest and Deno | 2026-12-12 | 3,812 frontend and 181 Edge tests passed |
| Rendered scans | 2026-12-12 | Home flags blinking cursor and nested cards. Travel also flags cream background. Discover has 28 poster card, palette, typography and cursor findings |
| `impeccable detect src/` | 2026-12-13 | 0 anti-patterns, 3 advisories |
| Graphify and Floorplan | 2026-12-12 | refreshed and rebuilt |
| `npm run ship-check` | 2026-12-12 | 90/100, beta only, 7 high and 0 blockers. Semgrep skipped |

## Next (in order)
1. Owner's reaction to the chart itself (not confirmed; only the two chart rules are approved). Then save the setup sheet against real data in the browser, leave-year fields included.
2. Port the old-page gaps above, then delete `TaxIncomeSurface`, `TaxCalculatorSurface` and the `/old` path.
3. Commit the income folder, `people.ts`, `FinancePage.tsx` and `surfaces.ts` with or before `18086d6d`, then push. No peer session was running on 2026-12-12 (two idle since 2026-12-11); check again first. Only when the owner asks.
4. Owner: real Boosted Savings balance; sort code / last 4 on same-named manual accounts; top merchants in By merchant.

## Blockers
- Pushing `18086d6d` needs the income files committed first. `Leave.tsx`, `Overview.tsx` and `leave-model.ts` import them, so that commit alone fails typecheck and CI.
- Browser pane is signed in on `localhost:8081`.
