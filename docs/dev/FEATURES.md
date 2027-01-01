# What Dev does

**Loading and saves** shows how many completed preloads a view uses in this
tab. It counts each preload once and separates results that were ready when
needed from requests still in progress. It also shows fresh cache hits,
refreshes after invalidation, table write results and errors. The query error
count excludes cancelled reads, including those stopped when you leave a page.
Finance shows how long the ledger took to load and whether it was ready on
the first visit.

**Database requests** shows how many reads are running now and the most that
have run at once in this tab. For the latest Finance snapshot and TV library
requests, it shows the outcome, time in the app's queue and how many other
reads were running when the request went out. Time to response headers
includes the network and server. Download time covers the response body.
If the request stops early, the panel shows elapsed time since dispatch.
The last table write shows only the method, table and outcome. Reloading or
signing out clears these details.

**Confirmed saves** shows the count, latest time and average time from submit
to confirmation, including uploads and time spent waiting in a queue. It covers
manual Leave bookings, Finance Setup, Travel journal entries, Inventory forms
and online Watchlist ratings. Reloading or signing out clears the tab's counters.

**Check stored files**, under Room left and behind the Review files button, compares documents with payslips
and credit reports, photos with Travel memories, and uploaded pictures with the lists that show them. It lists missing files
and unmatched files at least seven days old. It counts newer or undated files
separately. The review never deletes anything.

Each long section is folded to its name and one line, such as how many jobs there are or how full the storage is. A section opens by itself when something in it needs attention: a job that failed, storage more than 80% full, a save that failed, or figures that could not be read.
Debug on a failing service opens the logs for it.

The top of the private `/dev` page gives the overall health in words, History and
Refresh, and the calls, error rate and average speed for the chart's range.

The headline also flags jobs needing attention, storage over 80%, stalled backfills
and a complete backup last saved on this device more than 30 days ago.

**Backfills** shows the running job and its count even when folded. Open it for
Watchlist titles, book tasks, merchant logos, link checks and News source groups.
Each app name opens the app. The latest run shows completed work, fills and
failures where recorded. The same job cannot start again until it
finishes or its five-minute claim expires. Dev checks run counts every five
seconds during work and every 30 seconds when idle. It recounts coverage on
completion, on Refresh or after five minutes.

Sixteen measures show the share of eligible records with data. Watchlist covers
title and aired episode ratings, direct streaming links, trailers, cast and posters.
Books tracks covers, page counts, ISBNs and descriptions. Finance shows indexed merchant logos and
completed bank history by connection. Links counts checks for current addresses,
including broken links. News shows when the job ran and how many groups it processed.

Books counts each book awaiting a first check once across all missing fields and
shows how many are ready now. Watchlist groups title score refreshes by IMDb ID.
Open the streaming and aired episode rows for distinct IDs awaiting a first check.
The episode row also counts seasons with missing IDs and episodes on hold because
they share an ID. The episode forecast waits for those matches to be resolved.

Open **IMDb · aired episodes** in Backfills to see how many IDs are shared
within a show and how many aired episodes and shows that affects. This includes
rated episodes. First checks on hold and direct checks without a score appear
separately. The last 24 hours show additions, changes, clearances and rematches.
Additions include scores recovered after a recorded loss. **Latest episode
changes** shows up to 20 changes with the old and new IDs, scores and UTC times.

Open a measure for daily history, outstanding checks, retries and refreshes where
known. A missing field can already have a completed check. Where no check history
exists, the page says so. After at least eight consecutive daily readings, the
forecast compares the last week with up to 30 days of net progress. It estimates
when the first pass will finish. It flags an unchanged queue after a week and
withholds dates when the pace or [API allowance](API_BUDGETS.md) is uncertain.

The private `/dev` page uses each service's latest burst of calls to show
response health. News separates unavailable Hugging Face details from outages.
The original failures still count in the traffic totals. Each API shows its
last call and its last problem (when, the result and the endpoint), its request
timeout, and its limit. The Watchlist proxy shows the visitor closest to a limit,
the type of request and when its window resets. Its history separates local
refusals and errors from calls to TMDB. TMDB and Wikidata count individual
requests, including retries.

Dev tracks up to 990 Streaming Availability requests per billing month, leaving
ten of the plan’s 1,000 requests outside the site’s budget. OMDb has a separate
limit of 900 requests per UTC day.
Streaming Availability shows **Paused** when its billing period is unconfirmed.
Streaming Availability and OMDb show **Quota unknown** when a reading is
unavailable or expired. The last response appears separately. With a current
allowance, the cards show how many requests the site reserves,
how many remain and when the allowance resets in UTC. The cards show logged
calls separately when the full period fits in the retained history. Streaming
Availability also shows the latest RapidAPI reading and its time when available.
See [API budgets](API_BUDGETS.md) for the differences between these figures.

A History button, on the page or on one API, opens calls over the last 1h, 24h, 7d
or 30d, bucketed into 5 minutes for 1h, hours for 24h and days for 7d and 30d, and
split into OK, rate limited and error. Overview also lists the busiest endpoints,
and Call log lists recorded calls. The API and range filters apply to Overview and
Call log.

The Logs & debugger panel's This tab view lists the latest 30 calls this browser
tab made. It also has an All calls view, which lists the
newest 60 recorded events, one call or batch each, whatever range the chart is
on, so it does not show daily totals.

The main page's 1h and 24h figures and chart read at most the newest 5,000
records. When there are more, the calls figure shows a "+" and a note says older
calls are left out.

The totals cover calls the site records. Browser counts can be incomplete. The page has cards for Book
Catalogues, Streaming Availability (RapidAPI), News sources (LMArena, OpenRouter,
Hugging Face, Epoch AI and the RSS feeds), Saved links and images, and Images and
map tiles. The last card covers what the browser loads from other hosts (posters,
flags, covers, map tiles and analytics), counted by hostname. Cross-origin image
loads show counts and timings, not failures.

Book Catalogues shows when Google Books limits requests and Open Library
answers a search in the same burst. Saved links and images identifies a
source website refusing image access (403). Wikidata lists the TV spin-off
lookup limits of 30 seconds live and up to 60 seconds overnight.

Overview's 7d and 30d windows read per-day totals, which are kept without an end,
so they reach back as far as the totals do. Those windows cover whole London
calendar days, so they can run up to a day past 7 or 30 days. The 1h and 24h
windows, and Call log, read individual calls, which are kept for 30 days, plus each
API's newest 50.

**Scheduled jobs** lists every scheduled job with its state: Worked, Partly worked, Failed, Running, Unknown, Missed, Off, or Not run yet. Each job shows its last run, how long it took, the count it recorded where it records one, and its next run. Jobs that need attention are listed first. A job reads Worked only when what it recorded says so. An error answer, or no record of a finished run, reads Failed. A job that answers but keeps no record of its result reads Unknown, unless it errored. A job whose next run is more than an hour overdue, with nothing started, reads Missed.

**Run now** is a button on each job that can be run from this page. A job can be pressed again only after its cooldown, and the page says how long to wait. Bank sync has no button; its line points to Sync in Finance. A run started from this page is not shown as the job's last run, which stays the schedule's own record.

The line at the foot of the page gives the version the site is running: the commit it was built from (or "local" when there is none), the build time, and a link to the GitHub Actions run.

**Backup** saves a copy of the whole site as one zip on the device: a file of rows for each table, and every stored photo, cover and document. The button counts up as it copies. What could not be copied, or not all of it, is named on the page and in the zip's README, and the date of the last complete copy made on this device is shown. The zip is not locked. Bank connection keys, the calendar behind its secret address, and a few logs and counters are left out. The page has no button to put a copy back.

**Room left** shows the database size against the free plan's 500 MB, and file storage against its 1 GB. Below that, rows and size for each app, and files and size for each storage bucket.
