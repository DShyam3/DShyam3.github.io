# What Dev does

**Loading and storage** shows how many completed preloads a view uses in this
tab. It counts each preload once and separates results that were ready when
needed from requests still in progress. It also shows fresh cache hits,
refreshes after invalidation, table write results and errors. The query error
count excludes cancelled reads, including those stopped when you leave a page.
Finance shows how long the ledger took to load and whether it was ready on
the first visit.

**Confirmed saves** shows the count, latest time and average time from submit
to confirmation, including uploads and time spent waiting in a queue. It covers
manual Leave bookings, Finance Setup, Travel journal entries, Inventory forms
and online Watchlist ratings. Reloading or signing out clears the tab's counters.

**Stored files**, behind the Review files button, compares documents with payslips
and credit reports, photos with Travel memories, and uploaded pictures with the lists that show them. It lists missing files
and unmatched files at least seven days old. It counts newer or undated files
separately. The review never deletes anything.

The private `/dev` page shows what each external API is doing now: OK, slow, near
its limit, some errors, rate limited, timing out, failing, or no calls yet. Status
is judged from each API's latest burst of calls, not from a fixed time window, so
an API that is called once a week still reads by its last calls. Each API shows its
last call and its last problem (when, the result and the endpoint), its request
timeout, and its limit. TMDB's limit shows the calls used this minute and when the
window resets.

A History button, on the page or on one API, opens calls over the last 1h, 24h, 7d
or 30d, bucketed into 5 minutes for 1h, hours for 24h and days for 7d and 30d, and
split into OK, rate limited and error. Overview also lists the busiest endpoints,
and Call log lists recorded calls. The API and range filters apply to Overview and
Call log. The This tab view lists the latest 30 calls this browser tab made, with no
filter.

The Logs & debugger panel on the main page has an All calls view. It lists the
newest 60 recorded events, one call or batch each, whatever range the chart is
on, so it does not show daily totals.

The main page's 1h and 24h figures and chart read at most the newest 5,000
records. When there are more, the calls figure shows a "+" and a note says older
calls are left out.

Every external call the site makes is counted. The page has cards for Book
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
