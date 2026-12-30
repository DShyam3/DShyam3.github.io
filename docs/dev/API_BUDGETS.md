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

- **Streaming Availability** reserves up to 900 per subscription month. [BASIC pricing](https://rapidapi.com/movie-of-the-night-movie-of-the-night-default/api/streaming-availability/pricing) lists a [hard limit](https://docs.rapidapi.com/v2/docs/hub-listing-monetize-tab) of 1,000 requests and separate bandwidth billing. The 100 spare requests allow for discrepancies and other clients. A limit of 999 leaves one. Neither setting controls other clients or bandwidth charges.
- Remaining capacity is divided across the remaining 06:00, 06:10 and 06:20 UTC runs, up to 20 lookups per run. A targeted sync can claim one from the same pool. A shared 110-second lease keeps overlapping workers apart. The first priority is missing links for titles never checked, newest releases first. Older checks then come first. Completed lookups, including missing results and 404s, wait 30 days. Transient failures wait at least 15 minutes. A 403, 429 or usage reading of 900 stops the batch.
- **OMDb** shares 900 reservations per UTC day across titles, seasons and episodes. The [free plan](https://www.omdbapi.com/apikey.aspx) lists 1,000 requests per day. UTC is the site's convention. The provider reset time is unverified. The first reservation includes today's recorded server calls. Workers reserve up to 20 at a time. A 429 stops the batch. An explicit daily exhaustion message closes the rest of the day.
- Both providers reserve under a database lock. Missing permission or a failed reservation skips the affected lookup. Neither grants work in the last two minutes before reset. Other sync work can continue.

## Other services

These controls address different constraints. A cooldown or job size alone cannot guarantee account-wide billing limits.

| Service | Current control and remaining exposure |
| --- | --- |
| [TMDB](https://developer.themoviedb.org/docs/rate-limiting) and Wikidata | The Watchlist proxy limits each visitor to 120 general or 60 detail requests per minute, 6 film universe or 12 TV spin-off requests per ten minutes. A failed limit check can let requests through. Nightly shards run separately and can retry TMDB once on 429. Dev counts individual upstream attempts and records local proxy failures separately. |
| [Brandfetch](https://docs.brandfetch.com/logo-api/overview), Apple and site icons | Cache logos and fall back to the App Store and site icons. Up to 60 lookups per run with 250 ms spacing, three seconds for Apple, a stop on 429 and two manual runs per five minutes. Brandfetch's published fair-use allowance of one million monthly requests has no account-wide meter here. |
| TrueLayer and Trading 212 | Manual sync cooldowns of 15 minutes and one minute respectively. Check failures in Dev. No shared cap on financial reads or saves. |
| UK bank holidays | Quarterly refresh and manual runs. |
| [Open Library](https://openlibrary.org/developers/api), covers and Google Books | Nightly work has a 115-second time budget with 1.1 seconds between Open Library calls and 250 ms for covers. Google Books backs off in the browser on 429 using Retry-After or 60 seconds, with Open Library fallback. |
| RSS, LMArena, OpenRouter, Epoch and Hugging Face | Hourly news job. OpenRouter supplies the model catalogue. Hugging Face has up to 150 lookups per run with six workers. Inference usage is outside these counters. |
| Link checks, metadata and item images | Scheduled checks and item-specific fetches contact different hosts. There is no shared subscription window. |
| TMDB images, map tiles, FlagCDN, book covers, icons, Umami and other hosts | Browser observations are best effort. Caching, blocked requests and tab closure affect totals. |
| Supabase REST, RPC, Auth, Edge and Storage | Dev tracks activity. Check database, storage, compute and transfer allowances in the hosting dashboard. No blanket cutoff for sign-in or saves. |

### Merchant logo storage needs review

The [merchant logo job](../../supabase/functions/merchant-logo-cache/index.ts) fetches Brandfetch images on the server and stores them in Supabase. [Brandfetch's standard Logo API rules](https://docs.brandfetch.com/logo-api/overview#hotlinking) require direct embedding and warn that automated downloads may be blocked. Verify whether the account permits self-hosting. A smaller request budget alone cannot resolve this. Direct embedding would reveal the requested merchant domains to a third party when Finance opens, so review privacy before changing how logos load.

## Activation after approval

1. Review the [migration](../../supabase/migrations/20261229193000_api_budgets.sql) and run `supabase db push --remote=<project-ref> --dry-run`. Check every pending migration before applying the reviewed change. Deploy `watchlist-cron-sync`, `tmdb-proxy` and the site. Let older workers finish. The new sync skips Streaming until a current budget row exists.
2. Verify the plan, **current period start in UTC**, next reset and total used across all applications in [Subscriptions and Usage](https://rapidapi.com/developer/billing/subscriptions-and-usage). The automatic rollover assumes the same UTC time and day each month, days 1–28. Leave Streaming paused if these assumptions or the current balance cannot be confirmed. Never seed from a warning email or Dev estimate.
3. For the first activation only, bind the verified values privately as psql variables in a privileged session. Use the dashboard observation time for `observed_at_utc`. Check that one row was inserted. An existing row is deliberately preserved.

```sql
INSERT INTO public.api_request_budgets
    (provider, period_start, reserved, reported_used, reported_at)
VALUES ('streaming_availability', :'period_start_utc'::timestamptz,
        least(900, :'used'::integer), :'used'::integer,
        :'observed_at_utc'::timestamptz)
ON CONFLICT (provider) DO NOTHING;
```

4. Compare Dev with the next ordinary scheduled run. For a later verified reading in the same window, run `SELECT public.report_streaming_usage(:'used'::integer, :'observed_at_utc'::timestamptz);` and check the returned boolean. A false result means the reading was rejected. Verify the next reset and a full cycle before considering a higher ceiling.

Run the [SQL contract](../../supabase/sql-tests/api_budgets.sql) only in an isolated test database. In local concurrency checks, twelve workers shared the final 25 reservations for each provider exactly. Only one of eight overlapping Streaming workers acquired a batch.
