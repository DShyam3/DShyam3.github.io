# What to do together

28 December 2026 · [What exists](FEATURE_AUDIT.md) · [Plans by app](README.md#the-apps) · [All 256 entries grouped](FEATURE_AUDIT.md#plan-coverage)

**Start with Dev and an unchanged baseline.** Answer two questions before tuning the site. How long until the page is usable when the owner switches immediately? What work is repeated while the owner is already on another page? The site already prepares Finance, Watchlist, Travel and Inventory. A second loader would make both questions harder to answer.

DEV-F9 and the local WAT-F26 investigation are complete. A [mocked calendar failure](../performance/dev-loading-baseline.md#why-the-tv-read-started-late) delayed automatic loading across apps. The corrected benchmark saw TV, Travel countries and Inventory items load before navigation on every healthy paused visit. The next check uses read-only evidence of calendar retries. Confirm before changing behaviour. Scheduling and database changes remain proposals.

## First comparison

| Step | Value and effort | What to do and when to stop |
|---|---|---|
| 1. [DEV-F9](dev/FEATURES.md) | High diagnostic value, S for timings. DEV-F6 is M. | The diagnostic and local benchmark are in the repository. Each scenario had the same tracked request counts before and after. DEV-F6 remains open. |
| 2. [WAT-F26](watchlist/PLAN.md) | High if TV is on the critical path, S to investigate | The [local comparison](../performance/dev-loading-baseline.md#corrected-browser-comparison) found one packed TV read per session. Check signed-in timings for calendar retries before changing the queue or the TV view. Live performance remains unverified. |
| 3. [SIT-F31](site/PLAN.md) | Benefits every warmed page, M | A calendar-only exception restored preloading during simulated retry waits. Track the whole attempt if needed. A retry count alone also skips active requests. Only if reads compete, compare bounded promotion with the current queue. Join existing work, include follow-up pages, let writes through immediately and cancel waiting reads on sign-out. Keep the existing approach if the trade-off is worse. |
| 4. [FIN-F54](finance/PLAN.md) | Up to three fewer calls on a cold cache, M | Test grouping four reference lists independently of step 3. Preserve access checks, ordered fallback, independent errors and all rows. Avoid a new database function unless the comparison warrants it. |

### Why measure first

[The site queue](../src/hooks/site-queue.ts) schedules up to three tasks, one during idle work. One task can start multiple database calls. [Finance](../src/integrations/supabase/write-tracking-fetch.ts) limits off-page reads to six and releases all waiting readers on opening Finance. This makes a burst plausible. It does not establish the cause of a slow page.

An earlier **local prototype on a different checkout** used invented data in Chrome and added 80 ms to relevant reads. It combined scheduling and reference list changes. These are observations from that experiment only.

| Watchlist to Finance | Earlier baseline | Combined prototype |
|---|---:|---:|
| Immediate switch, peak concurrent reads | 32 | 16 |
| Relevant GETs | 38 | 35 |
| Reads of the four reference lists | 4 | 1 |
| Ledger ready after immediate switch | 378 ms | 387 ms |
| Ledger ready in the background | 0.65 s | 1.05 s |
| Switch after six seconds | Already ready | Already ready |

**Fewer calls did not produce a faster ledger in that run.** Repeat against the reviewed revision. Compare baseline, scheduling alone, reference grouping alone and both together only if justified. An occasional slow HTTP response and a database timeout cannot be matched by duration alone.

### How to tell whether it helped

- Use the same local owner profile, seeded rows and build for each comparison. Run at least ten trials per case with normal and delayed reads. Report sample size, median, slowest result and failures. Compare direct cold opens, immediate switches both ways, a six-second pause, and return visits. Separate first visit from later visits where frequently opened pages change the preload order.
- Measure navigation to usable content independently of each request. Record time queued, time from dispatch to headers, body download, peak active reads, requests, transferred bytes, fresh hits, joins and unused preloads. Time to headers includes network and server time. Count a request only when sent. Compare database summaries separately when available.
- For local saves, time submission to acknowledgement including uploads. Retry a failed save and check the record after reload. A background read must never overwrite a newer save. Report duplicate writes, failed saves and retries separately. Inspect any automatic write on a read-only visit before classifying it as unnecessary.
- Repeat with a visitor, a hidden tab, offline mode, Data Saver, sign-out during a queued read, and a change of Finance profile. No new private persistence, cross-profile results, partial lists presented as complete or bank refresh caused by warming. Preserve pending offline Watchlist edits.
- Keep a change only when it reliably improves readiness or resource use without a meaningful regression in foreground use, save acknowledgement or readiness after a pause. If results vary more than the difference, report that uncertainty and keep the simpler path.

The [Dev measurements](dev/OBSERVABILITY.md) work without Grafana. Keep timings in the tab with no record data, query strings or file names. For the latest write, method, table and outcome suffice. LGTM can help with Edge jobs when configured. Its aggregated durations cannot explain a browser queue or provide individual request percentiles.

## Page-by-page checks

Use invented records locally. These are tests to run after approval. Start with the first two rows. Expand only where the first comparison or the app review finds a gap.

| Page | Ready when | Saving and storage check |
|---|---|---|
| Finance | Today has the selected profile's balances and the ledger is usable | Compare snapshot totals and unique IDs, failed list reads and cache hits. Save a payment during loading and check it survives reload. |
| Watchlist and Discover | The library opens with full counts and the first eligible cards can be used | Check one mark and one offline replay, duplicate reads, retries and the skip window. Distinguish posters from library data. |
| Travel | Trips and map controls work | Separate journal reads from globe assets. Save a packing change once. Compare tile bytes to display size and test backup coverage. |
| Inventory | EDC and cross-category search work | Save one use, undo it, check private prices stay hidden. Compare image cache hits and files after replacement. |
| News, Articles and Links | Current headlines, unread list or links are usable | Save a headline once. Reopen the same address. Check duplicate handling, metadata calls and unchanged catalogue writes over two identical syncs. |
| Books and Recipes | The selected shelf or recipe opens | Compare list and shelf cover sources, one rating or cook log and a repeated import. Preserve original ingredient lines. |
| Photos, Inspiration and Projects | The first screen of cards is usable | Measure preview bytes before opening full pictures. Check failed uploads, file replacement and references to every derived copy. |
| About, Beliefs and Thoughts | Public content appears and private entries stay hidden | Test an edited CV entry, one versioned belief and a published piece. Check visitor results after sign-out. |
| Dev and shared navigation | The health summary and destination controls work | Compare with Dev closed. Check stale data and one failed service. No job starts just by opening Dev. |

[Storage review](../src/features/dev/storage-review.ts) already separates missing references, recent unmatched files and unmatched files at least seven days old. Report counts and bytes by bucket before considering removal. Recheck references and recoverability first. No deletions are part of the audit.

## Work to combine after review

These preserve the owner's Dev, Recipes and app review priorities. Effort uses the [plan sizes](README.md#how-to-read-a-plan) per item. A shared component becomes useful when a second app actually needs it.

| Suggested sequence | Benefit and effort | Existing work to reuse and remaining dependency |
|---|---|---|
| 1. Dev health and server jobs | High, M each | Finish DEV-F6 with failed jobs, storage pressure and backup age in the existing headline. DEV-F8 needs progress from real jobs and a listener only while Dev is open. Review partial and full Watchlist sync overlap first. DEV-F7 can open the relevant service or Finance. |
| 2. Recipes map and cookbooks | High owner priority, S then L for map, L for shelf | REC-F8 captures an explicit origin before REC-F9 reuses Travel's map. REC-F10 can start independently from Books' shelf and link a real cookbook through SIT-F9. Recipes without a place or book stay accessible. REC-F6 tags can be added separately. |
| 3. One app at a time on a phone | High, L across the site | Pair SIT-F26 and SIT-F27 with SIT-F15 and the app's own simplification row. Start with DEV-F6, then review FIN-F52 and WAT-F19. Use SIT-F23 for invented data. Never fold overdue payments out of sight. |
| 4. Search and destinations | High across apps, S–M per step | Verify SIT-F3 and SIT-F4 through sign-in, Back and reload. Extend SIT-F2 and SIT-F29 through existing search and filters. Include NEW-F11, TRA-F29 and WAT-F21 in their own page reviews. Defer semantic search until ordinary searches demonstrably fail. |
| 5. Capture and storage | High for repeat entry, S–M per step | INV-F14 can reuse Links metadata and Inventory pictures immediately. ART-F6 and LIN-F7 could share private page text. ART-F3 and THO-F4 share word counting. Compare BOO-C4 with SIT-F7 and TRA-F10 before increasing picture preloads. |
| 6. Cross-app links | High reuse, L for SIT-F9 | After the cookbook example, FIN-F18 and INV-F11 should refer to one confirmed purchase link. Compare FIN-F31 and INV-F9 before storing a receipt twice. Restrict both directions to readers of both records. Extend to trips, photos, beliefs and essays only as needed. |
| 7. Dates and equipment | Medium, S–M for the first pairs | TRA-F6 and ABO-F2 use one next-trip calculation. IDE-1 and IDE-7 can read app dates, with no second calendar database. INV-F6 and TRA-F8 precede INV-F12. Wardrobe can use existing clothes and wear history. |
| 8. Backup and offline access | High for recovery, M then L | Close TRA-F3's archive gaps with a local round trip. Review the [site backup](../src/features/dev/site-backup.ts) before designing SIT-F30. Agree private storage and expiry before SIT-F16 or a native wrapper. |

See [all proposed connections](site/PLAN.md#how-things-join-up). A relationship inferred from date, amount, name or place remains a suggestion until confirmed.

### Important work that can stand alone

- **Travel** should confirm overnight visits from flights (TRA-F2) before deriving country totals or rolling limits. **Photos** can use the existing display copy for PHO-F1 without waiting for a trip link.
- **Finance** keeps FIN-F5 before FIN-F6. Test debt scenarios separately from validating new price sources. **Watchlist** needs the WAT-F3 event history decision before expanding imports and time-of-day statistics.
- **Projects** can add PRO-F1 case studies on its own. **Thoughts** should review THO-F1, F2 and F3 together so direct addresses, visibility and rendering agree.
- **Discover** can pair WAT-F24 and WAT-F25. Use the same match evidence for ranking and explanations. Preserve the new refill behaviour, 90-day skips and existing exclusions. Test with spare matches before requesting more pages.
- **News** can test NEW-C4 on an unchanged catalogue independently. Preserve NEW-F8's future ability to distinguish price changes from a successful refresh.

Before starting another batch, review what the previous one actually saved, what regressed and which remaining plan rows it fulfilled.
