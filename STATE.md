# State
Updated 2026-12-18. Branch `main`. `origin/main` is at `d88fdeec` (Pages run `50363075533`). Hosted migration `20261215080000` verified.
## Travel, Income and Watchlist — live in `73b1de00` via Pages run `50342509838`
- **Travel wheel zoom & Vite dev deps — pushed 2026-12-18.** Raised `WHEEL_ZOOM_PER_PX` (`0.0007` → `0.0022`) for responsive 3D/2D scroll-wheel zoom and pre-bundled `h3-js`, `@mapbox/vector-tile`, and `pbf` in `vite.config.ts` to stop dev `504 (Outdated Optimize Dep)` errors mid-zoom. Open: live physical scroll-wheel feel after Pages deploys, and Safari trackpad pinch (`gesturechange` not wired).
- **Recorded tracks (Travel).** A bad track falls back to the great-circle route. No hosted row holds a track yet, so this is a precaution: the fallback, owner notice and Clear track error are covered by tests and code review only.
- **Payslip and Income percentages.** Live at 375 px: shares add up to 100% and the pay tiles stay on one line. A refund was seen only with a local sample payslip.
- **Watchlist Discover, Series fill.** Signed out, 3 direct matches became 12 cards. Signed in and live: 13 cards, 11 of them fill. Open: the fill can reach twelve before later pages of closer matches are read; Show more still reads them.
## Finance — live in `e84b6c89`
- **Late transfers, employer logos and pension allowance — live in `1f6d5983`** via Pages run `50360938258`. Checked live and signed in: with the four lists held back 2.5 s, spending was right the first time it showed; the pension figure is no longer zero; all employer logos showed. Finance sections wait for confirmed transfers, dismissed pairs, one-sided transfers and matched refunds before drawing. Local stack, sample rows: each list delayed, failed and thrown; quick switch there and back; an older read failing after a newer one; Try again; a real save whose re-read failed. Final code (2026-12-18): lint 0, typecheck, 3,935 tests, build, Impeccable 0 issues with 3 advisories. One full run had two slow tests fail in `holidays.test.ts` and `uk-tax-calculator.test.ts` on a busy machine; both passed on rerun. Reviewed by the `reviewer` agent (Opus). Pension used (net worth card and Ask) now adds this tax year's payslips and counts a salary-sacrifice amount once; open: it reads low under relief at source, after a mid-year move to salary sacrifice, or where a payslip prints only the employer's own share. Also open: two quick transfer confirms followed by a failed read can leave the second off screen until the next refresh.
- **Profile switch — live in `163bae38`** via Pages run `50345094438`. Sections wait for the new profile's rows instead of showing the old figures. Checked on a slowed local stack: both directions, quick there and back, failing reads, and a bank sync ending after one and two switches. Reviewed by the `reviewer` agent; both findings fixed. Live and signed in with reads slowed by 2 s: away, back, and quick there and back never showed the other profile's figures, and nothing was saved.
- **Pay breakdown scroll and early zeros — live in `e84b6c89`** via Pages run `50338142806`. Checked live at 375 px on 20 Finance pages: no sideways scroll, and "Loading section…" instead of early zeros.
- **Five live-check fixes — live in `a3f44d4a`.** Unnamed buttons, short inputs, sideways scroll on Transactions and Recurring, Uncategorised labels, the phone section picker and the section download retry. Checked live and signed in at 375 px.
- **Save safety — live in `eee14b09`.** Bank sync no longer writes `category` or `is_reviewed` on stored rows. Loads wait up to 30 s for a late delete or save. A failed settings save keeps the dialog open. Checked on the local stack at 347 px.
- `truelayer-sync` v62 deployed on 2026-12-18 with `--no-verify-jwt`, as before. It checks its caller itself, and `supabase/config.toml` does not record that. Its first scheduled run is 05:00 UTC on 19 December.
- **Next:** check that the 05:00 UTC sync succeeded and that new unfiled rows are stored as `Uncategorised`. A one-time check is scheduled in the Claude app for 19 December 2026, 08:30.
- Open: a category set during a real bank sync (unit tests only); payslips, net worth history, loan rates and hidden suggestions still load separately, so a late one can briefly show £0, an empty state or a default; a real iPhone; Safari for the section download retry; the Sync button can be pressed again after a switch during a sync (the server refuses it). The Year in review file failed once and loaded after a reload. The `a3f44d4a` fixes from its Opus review were tested but not reviewed again.
## TV library — live in `87c1368b` via Pages run `50066235844`
- Hosted migration `20261216150000` applied and verified. The view uses `security_invoker` and grants only SELECT to anon and authenticated. Live REST responses matched across 474 shows, 1,198 seasons, 14,084 episodes and 5,810 watched marks. JSON fell from 2,196,286 to 952,366 bytes.
- Signed-out Chrome at 1280 and 390 px: one HTTP 200 view request each, no fallback, no page errors, no overflow.
- Open: signed-in speed and physical phone behaviour.
## Finance cold loading — live in `1a969291`
- Hosted migration `20261216090000` applied and verified. Only authenticated users can run the stable snapshot. Local benchmarks matched 14,143 synthetic transactions, with reads down from 15 to 1.
- Signed-in Chrome on 17 December: ledger ready in 3,694, 1,664 and 1,181 ms on direct visits. Zero query and write errors across six runs.
- Open: one hosted `finance_transaction_snapshot` read hit the statement timeout (10.5 s) at 16:53 UTC on 2026-12-18, 1 of 41 that day; the app fell back to paged reads. Coverage was incomplete, and the last route counted one automatic HTTP OK table write of unknown origin.
- Book searches use Open Library while Google throttles. Hosted `watchlist-cron-sync` v60 is active with JWT verification on. Scheduled Wikidata `tv-spinoffs` returned HTTP 200 on 17 December.
## Places — live in `67f5e6e0` via Pages run `50066266358`
- Live desktop Safari verified multi-capital search, Back focus and Amsterdam staying centred at 1 km. Classic, Street and Military survey frame city coordinates above and below printed names.
- The boarding pass maps the flight using a recorded track or great-circle arc. Signed-out preview checked.
- Open: the signed-in boarding pass and dark mode; physical phones; signed-in writes.
## Background loading, saves and News
- **Live in `2768ba8a`.** The current page and saves take priority, and background preloads run one task at a time. Mock Chrome from `/watchlist/library` dropped from 96 to 63 Supabase GETs. Guests and Data Saver start zero speculative preloads.
- Hosted `news-sync` v10 deployed with JWT verification on. Six scheduled runs through 08:15 UTC on 14 December recorded 54 requests with no HTTP failures.
- **Next:** trace the automatic write. Live saves remain untested under the no-edit instruction.
- Open: two immediate Finance switches each logged one query error of unconfirmed cause.
- No Grafana account. Hosted Grafana needs a reachable OTLP endpoint and credentials in Supabase secrets (see `docs/LGTM_OBSERVABILITY.md`). Hosted telemetry stays in Supabase.
## Finance shipped in `3a5d99df`, `6708ef6b`
- Merchant rankings leave out payments to people. `merchant-logo-cache` deployed from `3a5d99df` (version 27, verify_jwt on). Safe to spend, net worth milestones, Year in review and the subscription audit are live in `6708ef6b`, checked signed in at desktop and 375 px.
- Open: the Edit bill "Pays off a card" dialog (tests only); initials-style shop names the directory does not know can still read as people; "Unused for N months" has no usage signal; Safari focus ring on the Merchants buttons; the "already in bills" note not seen live; bank rows like "COSTA J" read as a person's name, which Hide cannot fix.
- The local stack has not been reset. Eleven additive Finance migrations were applied by hand on 2026-12-18, and `supabase migration up --local` still stops at `20261206230000`.
## Discover — live in `ac87d428`, `0f563b9b`, `2065fd07`
- Weekly trends and both film pages start together; the first suggestions came one at 3,229 ms to two at 2,608 ms. Suggestion reads fell from three to one, and decoded bytes from 473,883 to 92,164.
- Signed-in Chrome showed two weekly trends, two new releases, neutral 90-day skip help and `Saved across your devices`. No library or feedback writes.
- Open: live Revert; batch skipping; second-device sync; a physical phone.
## Income
- Payslips full-year projections (`31b906cb`, pushed to `main`) and the payslip panel with estimated BIK tax were checked live on 2026-12-18. `4868c5cc` shipped with account AER and costly-debt alert on the cash rate.
- Open: Re-read PDFs not run; a real rate saved and the live alert wording; iOS Safari and the phone drawer; 19 unmatched Finance documents (1.75 MB) found by a storage review, nothing deleted.
- Payslip "Show figures" checked at 375 px and desktop. **Payroll logo — live in `d88fdeec`, checked signed in:** a payroll company matched only by alias shows its own saved logo, not the client's; unit test and local stack. **Employer logos:** a failed download is tried once more, then shows initials instead of a broken picture. Tested locally with logos that fail once and always. The stalled download itself is on the browser's connection to the site, cause not traced. Open: "Use the PDF's values" is for the owner to decide.
- Leave optimiser and policy (`18086d6d`, `cbe62899`) opened live on 2026-12-18. **Plan clarity & bar sync (pushed 2026-12-18):** `summarizeLeaveYear` now accepts the active `plan` so the "With this plan" bar matches Best value / Preferences instead of defaulting to Max days; `planHeadline` names the birthday day and remaining leave days explicitly; compare bar values widened (`16rem` + `tabular-nums`) to stop ratio wrapping. Open: live visual check after deploy; saving a policy or booking leave not tried. Watchlist home-platform ranking unverified on a real phone.
## Checks
| Check | Date | Result |
|---|---|---|
| Leave plan clarity + bar sync | 2026-12-18 | Lint 0, typecheck, 49 leave tests, build, Impeccable 0 issues (regex). Pushed to `main`. |
| Travel wheel zoom + Vite deps | 2026-12-18 | Lint 0, typecheck, 86 dot-matrix tests, build, Impeccable 0 issues (3 advisories). |
| Travel, Income, Watchlist items | 2026-12-18 | Lint 0 errors and warnings, typecheck, 3,935 tests, build, Impeccable 0 issues with 3 advisories. Reviewed by the `reviewer` agent. Typecheck:functions not recorded for this set. |
| Finance `eee14b09` save safety | 2026-12-18 | Lint 0, typecheck, typecheck:functions, build, 3,927 app and 187 Edge tests. Impeccable source 0 issues, 3 advisories. |
| Finance `a3f44d4a` five fixes | 2026-12-18 | Lint 0, both typechecks, 3,927 app and 187 Edge tests, build. Impeccable source 0 issues, 3 advisories. |
| Finance `e84b6c89` pay breakdown | 2026-12-18 | Lint 0, typecheck, 3,927 app tests, build. Impeccable source 0 issues, 3 advisories. |
## Open checks and blockers
- The service worker activated in live signed-out Chrome. The in-app browser registration failure is unresolved. Unverified: iOS Safari service worker, back-swipe and focus, offline edit replay, Travel EXIF upload, live credit score reminder, Watchlist favourites backfill, Money Hub on real devices, dark mode and real save timings.
- Travel atlas and replay: signed-in replay, real phones and Safari remain unchecked.
- The owner still needs to verify the real Boosted Savings balance, sort code and last 4 on same-named manual accounts and top merchants in By merchant.
- Dependency updates (2026-12-13): security checklist audit pending.
