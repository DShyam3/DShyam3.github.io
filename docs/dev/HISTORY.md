# Dev history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### /dev status is the latest burst of calls, not a clock window — 2026-11-20

Rows are batched: the browser flushes its calls every 15 seconds, and each Edge
Function run writes one row per endpoint and outcome. Some APIs are called weekly
(OMDb) or quarterly (bank holidays), so a 24-hour window would report them as idle
when they are working. Status is therefore read from each API's newest 50 rows,
using only the rows within 60 seconds of the newest one. When most of that burst
fails, the API reads as Failing, or as Timing out when a failed call had no status
and had used at least 90% of the code's timeout. A single failure among many reads
as Some errors. The 24-hour counts and charts moved behind History, where the
window is chosen.

Closure: `src/features/dev/api-status.ts`, shown in `src/pages/Dev.tsx`. Uncommitted, not deployed.

### API usage is rolled up, not deleted — 2026-12-06

Why: The owner wants every external call tracked. Raw call rows grew without limit, and the /dev Overview read only the newest 5,000, so a 7d or 30d view was cut off. The status cards need the newest calls per provider, and the bank-holiday feed runs only quarterly, so trimming by age alone would empty its card.

Decision: Raw `api_usage_events` rows are kept 30 days, plus each provider's newest 50. Daily totals per Europe/London day, provider, source, endpoint, outcome and status are kept forever, with the day's last call time. A nightly job (`rollup_api_usage()`, 03:30 UTC) writes them. Inside the recent window the rollup recomputes a day's totals from the raw rows (replace), so late-arriving rows self-heal. Outside it, it only fills days with no total yet (fill-only), so a trimmed survivor can never overwrite a total. Saved-link hosts are not stored, because the totals are kept forever; the links and images calls count against a constant endpoint instead.

Closure: Shipped 2026-12-06. Migration `20261206190000_api_usage_daily` pushed to hosted, where the backfill matched the raw total exactly (107,288 requests over 2026-11-20..2026-12-05). The five functions that count calls are deployed. The first nightly run had not happened at closure; `STATE.md` says what is still open.

### A job is judged by its own records, and bank sync is not run from Dev — 2026-12-26

Why: a status code says the request arrived, not that the work happened; a sync can answer cleanly and save nothing. A press from Dev would also be an unattended bank read, which banks limit.

Decision: a job reads Worked only on a record the job itself wrote; an error answer or no record of a finished run reads Failed, and an answer with no record reads Unknown. The bank sync has no Run button; its line points to Sync in Finance.

### Separate reserved capacity from recorded calls — 2026-12-30

A 999-request ceiling leaves one request for use elsewhere on the subscription or gaps in reporting. The local implementation reserves up to 900 of 1,000 per Streaming Availability billing month and spreads unused capacity across the remaining runs. A timed-out worker may already have sent its requests. Keeping its reservations prevents a second worker spending them again. Dev shows the site's recorded calls and the latest available provider reading separately so discrepancies remain visible.

### Forecast the first pass separately from data coverage — 2026-12-30

A catalogue can return no match for a valid request. Counting that as unfinished work would repeatedly spend quota on the same records and make completion dates unreliable. Dev tracks the share filled and the number still awaiting a check separately. Daily totals preserve the trend without keeping another copy of each record. A shared claim prevents manual and scheduled workers from spending the same allowance concurrently on one job.

### Raise the Streaming Availability ceiling — 2026-12-31

Raising the monthly cap from 900 to 990 makes 90 more requests available for backfills while leaving ten for reporting gaps or other clients. Other clients can use up that margin. The change leaves the billing confirmation requirement and OMDb’s daily cap in place.

### Separate shared episode IDs from missing scores — 2027-01-01

A rated episode can share an ID, and even an unaired sibling can hold up a first check. The owner can inspect shared IDs and direct checks without scores separately. Daily totals cannot explain individual changes, so the expanded row reads the private change history on demand. Recoveries count within additions only when a prior loss was recorded.
