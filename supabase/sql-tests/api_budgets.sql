-- Isolated migrated database only. Run with psql -v ON_ERROR_STOP=1.
BEGIN;
SET LOCAL timezone = 'UTC';
TRUNCATE public.streaming_link_checks, public.api_request_budgets, public.api_usage_events;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

SELECT pg_temp.assert_true(NOT has_function_privilege('authenticated',
  'public.reserve_api_requests(text, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon','public.claim_streaming_lookups(text[], integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated','public.report_streaming_usage(integer, timestamptz)', 'EXECUTE')
  AND NOT has_table_privilege('authenticated','public.streaming_link_checks','SELECT')
  AND NOT has_table_privilege('anon','public.api_request_budgets','SELECT'), 'private budget controls');

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.get_active_rate_limits();
  RAISE EXCEPTION 'non-admin read allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

INSERT INTO public.api_usage_events(provider, endpoint, source, request_count)
VALUES ('omdb','title','cron',890), ('omdb','season','edge',7), ('omdb','ignored','client',10),
       ('streaming_availability','shows/:id','cron',6);
SET LOCAL ROLE service_role;
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000000'], 1) = '{}', 'no unseeded calls');
SELECT pg_temp.assert_true(public.reserve_api_requests('unknown', 1) = 0, 'unknown provider');
SELECT pg_temp.assert_true(public.reserve_api_requests('omdb', 20) =
  CASE WHEN clock_timestamp()::time >= time '23:58' THEN 0 ELSE 3 END, 'bootstrap and partial grant');
SELECT pg_temp.assert_true(public.reserve_api_requests('omdb', 1) = 0, 'no overspend');

INSERT INTO public.api_request_budgets (provider, period_start, reserved)
VALUES ('streaming_availability', '2024-01-05 12:34Z', 990);
SELECT pg_temp.assert_true((SELECT reserved = 990 FROM public.api_budget_windows('2024-02-05 12:33Z')
  WHERE provider = 'streaming_availability'), 'no early reset');
SELECT pg_temp.assert_true((SELECT reserved = 0 AND resets_at = '2024-03-05 12:34Z'
  FROM public.api_budget_windows('2024-02-05 12:34Z') WHERE provider = 'streaming_availability'), 'leap month');
-- Pick a stable current window, away from the two-minute boundary guard.
UPDATE public.api_request_budgets SET period_start = date_trunc('month', now())
  + CASE WHEN extract(day FROM now()) <= 14 THEN -interval '12 days' ELSE interval '7 days' END,
  reserved = 10 WHERE provider = 'streaming_availability';
INSERT INTO public.streaming_link_checks VALUES ('tt1000000', now() - interval '35 days', now() - interval '1 day');
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000000','bad','tt1000001','tt1000001'], 1)
   = ARRAY['tt1000001'], 'unchecked before retries');
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000002'], 10) = '{}', 'overlapping batch blocked');
UPDATE public.streaming_link_checks SET checked_at = now() - interval '2 minutes' WHERE imdb_id = 'tt1000001';
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000001'], 10) = '{}', 'in-flight duplicate blocked');
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000000'], 1) = ARRAY['tt1000000'], 'due retry');
SELECT pg_temp.assert_true(public.report_streaming_usage(987, now()), 'provider reconciliation');
SELECT pg_temp.assert_true(NOT public.report_streaming_usage(988, now() - interval '1 minute'), 'stale report rejected');
SELECT pg_temp.assert_true(NOT public.report_streaming_usage(989, now() + interval '1 day'), 'future report rejected');
UPDATE public.streaming_link_checks SET checked_at = now() - interval '2 minutes';
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000002'], 1) = ARRAY['tt1000002'],
  'paced lookups continue above the previous cap');
SELECT pg_temp.assert_true(public.reserve_api_requests('streaming_availability', 10) = 2, 'provider raises floor');
UPDATE public.streaming_link_checks SET checked_at = now() - interval '2 minutes';
SELECT pg_temp.assert_true(public.claim_streaming_lookups(ARRAY['tt1000003'], 1) = '{}', 'no calls beyond shared cap');
SELECT pg_temp.assert_true(public.report_streaming_usage(988, clock_timestamp()), 'new report');
SELECT pg_temp.assert_true(NOT public.report_streaming_usage(880, clock_timestamp()), 'decreasing report rejected');
RESET ROLE;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT count(*) = 3 FROM public.get_active_rate_limits()
  WHERE (key, count) IN (('recorded:streaming_availability',6), ('budget:streaming_availability',990),
    ('provider:streaming_availability',988))), 'separate actual, reserved and reported values');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT pg_temp.assert_true(public.report_streaming_usage(1000, clock_timestamp()), 'full provider usage accepted');
SELECT pg_temp.assert_true((SELECT reserved = 990 AND reported_used = 1000 FROM public.api_request_budgets
  WHERE provider = 'streaming_availability'), 'provider total preserved above app cap');
SELECT pg_temp.assert_true(public.reserve_api_requests('streaming_availability', 1) = 0, 'no overspend after report');
ROLLBACK;
