# API budgets and usage in Dev

[Dev features](FEATURES.md) · [Observability](OBSERVABILITY.md) · [Service list](../../src/features/dev/api-status.ts)

## Reading the counters

Compare the **same subscription and time window**. Dev gets three readings through the existing admin-only `get_active_rate_limits()` call.

| Reading | Meaning |
| --- | --- |
| Reserved | Capacity set aside before dispatch, including any adjustment for provider usage. A timed-out job can leave unused reservations. The site keeps them spent because it cannot prove which requests reached the provider. |
| Recorded | Sum of `request_count` for Edge and scheduled requests in the current budget window. The reading is omitted when the window starts before the 30-day raw event retention boundary. |
| Provider | Latest accepted Streaming Availability usage reading and observation time. This can include other clients sharing the subscription. Missing data stays unknown. |

A reservation can precede the usage log. Failed log writes, clock differences and calls outside the site can also explain a gap. Check provider usage before changing any limit. The site keeps the original request history and never fills gaps with estimates.

Streaming reads [RapidAPI response headers](https://docs.rapidapi.com/docs/response-headers) on existing requests. It accepts the named `x-ratelimit-api-request` or `x-ratelimit-requests` limit and remaining pair for a 1,000-request allowance. It ignores the generic rate counter. Confirm the named counter against the subscription dashboard after activation. Header availability and the period it covers need live verification. A newer report can raise the amount spent. It cannot release reservations or lower usage in the same window.

## Watchlist backfills

- **Streaming Availability** reserves up to 990 per subscription month. [BASIC pricing](https://rapidapi.com/movie-of-the-night-movie-of-the-night-default/api/streaming-availability/pricing) lists a [hard limit](https://docs.rapidapi.com/v2/docs/hub-listing-monetize-tab) of 1,000 requests and separate bandwidth billing. The ten spare requests leave a small margin for reporting gaps. Other clients can spend that margin. The cap does not control bandwidth charges.
- Remaining capacity is divided across the remaining 06:00, 06:10 and 06:20 UTC runs, up to 20 lookups per run. A targeted sync can claim one from the same pool. A shared 110-second lease keeps overlapping workers apart. The first priority is missing links for titles never checked, newest releases first. Older checks then come first. Completed lookups, including missing results and 404s, wait 30 days. Transient failures wait at least 15 minutes. A 403, 429 or usage reading of 990 stops the batch.
- **OMDb** shares 900 reservations per UTC day across titles, seasons and episodes. The [free plan](https://www.omdbapi.com/apikey.aspx) lists 1,000 requests per day. UTC is the site's convention. The provider reset time is unverified. The first reservation includes today's recorded server calls. Workers reserve up to 20 at a time. A 429 stops the batch. An explicit daily exhaustion message closes the rest of the day.
- Both providers reserve under a database lock. Missing permission or a failed reservation skips the affected lookup. Neither grants work in the last two minutes before reset. Other sync work can continue.

## Backfill progress

Open **Dev → Backfills**. The summary gives live counts while a worker is active. Open a row for its recent coverage, the number of checks that found nothing, any known retries and the first-pass estimate.

| Measure | How to read it |
| --- | --- |
| Coverage | Records containing the field divided by eligible records. Missing is the difference. A row can contribute to several fields, so do not add the rows together. |
| Outstanding | Eligible records with neither a value nor a recorded definitive check. Includes retries. This count can differ from the requests needed because one request can supply many fields or episodes. |
| Checked without a result | The provider was checked but the field is still empty. A later release or catalogue update can change this. A timeout, malformed reply or quota refusal leaves work pending. Earlier history can only be as precise as the original check timestamps. |
| Due for another check | Previously checked records eligible for a refresh. A completed first pass can still have refresh work. |
| Unknown history | Dev shows missing values alone where there is no reliable marker for a completed check. |

**Eligibility.** Watchlist excludes stopped and hidden titles. Ratings use titles with the corresponding provider ID. Episode counts cover aired episodes in regular seasons of shows with IMDb IDs. Streaming needs both title IDs and a named primary service. A title with no prior direct check can already have a link from a different source. The episode and streaming markers start with this migration, so a first pass can revisit older gaps. Books count each field independently and a renamed book needs a new check. Links count checks against current non-mail addresses, including broken links. Finance counts indexed merchants and connections with completed history. News is an ongoing refresh and has no completion percentage.

**Distinct work.** A full read counts each book awaiting a first check once and separates books still in the three-day failure cooldown. It counts distinct IMDb IDs for title refreshes, streaming gaps and direct episode checks. An episode that shares its ID with another episode in the same series waits for a match, even when its sibling is rated or unaired. A missing episode ID contributes to the count of seasons to check. The streaming allowance comparison uses distinct IDs when available. Daily trends still follow records. Lightweight polls read only job progress.

**Episode repairs.** After first checks, due seasons with shared IDs take priority over routine refreshes within the same OMDb allowance. A season response can resolve several matches. A stale or conflicting update rejects the whole batch and skips direct checks for that season in that run. Changing an ID resets its direct check. Expanding the aired episode row reads saved changes without calling OMDb.

**Avoiding repeats.** Each of five workers claims its job before reading the queue. A second caller receives HTTP 409 while a claim is held. An abandoned claim expires after five minutes. Identical saved URLs and matching catalogue requests share a result within a run. Watchlist shares a title lookup across due rows with the same IMDb ID. Unchecked titles and direct episode gaps precede older checks in their respective queues. A missing IMDb rating waits 30 days for releases over a year old and seven days otherwise. A deliberate single-title refresh can check sooner. An absent field in a later reply preserves an existing rating for the same identity.

**Timing.** Dev reads recent job counters every 30 seconds while open, every five seconds during a run. It recounts coverage on refresh, when a finish is detected or after five minutes. The daily snapshot at 07:30 UTC stores only aggregate counts. Dev reads up to 30 days. Earlier days are never reconstructed from API call totals.

**Estimates.** The first-pass forecast divides the outstanding queue by the net daily reduction over the latest week and the full available period. Adding new titles can slow the rate. A steady estimate needs at least 15 samples with the faster rate at most 25% above the slower one. The range reflects observed pace. It has no statistical confidence level. Gaps, shrinking libraries, fewer than eight consecutive readings, a depleted allowance or an uncertain pace can withhold a date. An unchanged outstanding queue and unchanged eligible total for seven days can trigger a stall warning. A forecast cannot predict when an external catalogue will publish missing data.

**Release order.** Apply the reviewed [progress migration](../../supabase/migrations/20261230130000_backfill.sql) before updating `watchlist-cron-sync`, `books-nightly-fill`, `links-check`, `merchant-logo-cache` and `news-sync`. Publish Dev and verify the first scheduled snapshot and run counts. This migration leaves the Streaming allowance untouched. The [progress SQL tests](../../supabase/sql-tests/backfill.sql) are for a disposable database only.

## Other services

These controls address different constraints. A cooldown or job size alone cannot guarantee account-wide billing limits.

| Service | Current control and remaining exposure |
| --- | --- |
| [TMDB](https://developer.themoviedb.org/docs/rate-limiting) and Wikidata | The Watchlist proxy limits each visitor to 120 general or 60 detail requests per minute, 6 film universe or 12 TV spin-off requests per ten minutes. A failed limit check can let requests through. Nightly shards run separately and can retry TMDB once on 429. Dev counts individual upstream attempts and records local proxy failures separately. |
| [Brandfetch](https://docs.brandfetch.com/logo-api/overview), Apple and site icons | Cache logos and fall back to the App Store and site icons. Up to 60 lookups per run with 250 ms spacing, three seconds for Apple, a stop on 429 and two manual runs per five minutes. Brandfetch's published fair-use allowance of one million monthly requests has no account-wide meter here. |
| TrueLayer and Trading 212 | Manual sync cooldowns of 15 minutes and one minute respectively. Check failures in Dev. No shared cap on financial reads or saves. |
| UK bank holidays | Quarterly refresh and manual runs. |
| [Open Library](https://openlibrary.org/developers/api), covers and Google Books | Nightly work has a 115-second time budget with 1.1 seconds between Open Library calls and 250 ms for covers. Google Books backs off in the browser on 429 using Retry-After or 60 seconds, with Open Library fallback. |
| RSS, LMArena, OpenRouter, Epoch and Hugging Face | Hourly news job. OpenRouter supplies the model catalogue. Hugging Face has up to 150 lookups per run with six workers. Refusals and incomplete answers wait a week. LMArena staggers its one timeout retry per board within the original deadline. Inference usage is outside these counters. |
| Link checks, metadata and item images | Scheduled checks and item-specific fetches contact different hosts. There is no shared subscription window. |
| TMDB images, map tiles, FlagCDN, book covers, icons, Umami and other hosts | Browser observations are best effort. Caching, blocked requests and tab closure affect totals. |
| Supabase REST, RPC, Auth, Edge and Storage | Dev tracks activity. Check database, storage, compute and transfer allowances in the hosting dashboard. No blanket cutoff for sign-in or saves. |

### Merchant logo storage needs review

The [merchant logo job](../../supabase/functions/merchant-logo-cache/index.ts) fetches Brandfetch images on the server and stores them in Supabase. [Brandfetch's standard Logo API rules](https://docs.brandfetch.com/logo-api/overview#hotlinking) require direct embedding and warn that automated downloads may be blocked. Verify whether the account permits self-hosting. A smaller request budget alone cannot resolve this. Direct embedding would reveal the requested merchant domains to a third party when Finance opens, so review privacy before changing how logos load.

## Activation after approval

1. Review the [budget migration](../../supabase/migrations/20261229193000_api_budgets.sql) and [Streaming cap migration](../../supabase/migrations/20261231140000_streaming_quota.sql) and run `supabase db push --remote=<project-ref> --dry-run`. Check every pending migration before applying the reviewed change. Deploy `watchlist-cron-sync`, `tmdb-proxy` and the site. Let older workers finish. The new sync skips Streaming until a current budget row exists.
2. Verify the plan, **current period start in UTC**, next reset and total used across all applications in [Subscriptions and Usage](https://rapidapi.com/developer/billing/subscriptions-and-usage). Check the monthly API Request counter and reset in [Billing](https://docs.rapidapi.com/docs/billing). If the exact start is missing, check the [subscription invoice in Transaction History](https://docs.rapidapi.com/v2/docs/faqs) or ask RapidAPI support for the UTC boundaries. The automatic rollover assumes the same UTC time and day each month, days 1–28. Leave Streaming paused if these assumptions or the current balance cannot be confirmed. Never seed from a warning email or Dev estimate.
3. For the first activation only, bind the verified values privately as psql variables in a privileged session. Use the dashboard observation time for `observed_at_utc`. Check that one row was inserted. An existing row is deliberately preserved.

```sql
INSERT INTO public.api_request_budgets
    (provider, period_start, reserved, reported_used, reported_at)
VALUES ('streaming_availability', :'period_start_utc'::timestamptz,
        least(990, :'used'::integer), :'used'::integer,
        :'observed_at_utc'::timestamptz)
ON CONFLICT (provider) DO NOTHING;
```

4. Compare Dev with the next ordinary scheduled run. For a later verified reading in the same window, run `SELECT public.report_streaming_usage(:'used'::integer, :'observed_at_utc'::timestamptz);` and check the returned boolean. A false result means the reading was rejected. Verify the first reset and compare a full cycle of provider totals with reservations.

Run the [SQL contract](../../supabase/sql-tests/api_budgets.sql) only in an isolated test database. In local concurrency checks, twelve workers shared the final 25 reservations for each provider exactly. Only one of eight overlapping Streaming workers acquired a batch.
