-- Run against an isolated/local migrated database with psql -v ON_ERROR_STOP=1.
-- All fixtures and changes are rolled back. No credentials or real user rows used.
--
-- Pins get_scheduled_jobs, run_scheduled_job and get_storage_usage
-- (20261227100000_dev_jobs_and_storage.sql): no one but the owner gets in, "the
-- request was sent" is never read as "it worked", and a job cannot be run twice
-- inside its cooldown.
BEGIN;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

CREATE FUNCTION pg_temp.assert_refused(statement text, code text, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  EXECUTE statement;
  RAISE EXCEPTION 'Assertion failed: %', description;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE <> code THEN RAISE; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text), pg_temp.assert_refused(text, text, text)
  TO anon, authenticated;

-- Signed in, but not the owner.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_refused('SELECT * FROM public.get_scheduled_jobs()', '42501', 'a stranger reads no jobs');
SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('api-usage-rollup')$$, '42501', 'a stranger runs nothing');
SELECT pg_temp.assert_refused('SELECT * FROM public.get_storage_usage()', '42501', 'a stranger reads no sizes');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.assert_refused('SELECT * FROM public.get_scheduled_jobs()', '42501', 'anon has no grant');
SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('api-usage-rollup')$$, '42501', 'anon has no grant to run');
RESET ROLE;

-- The owner: is_admin() stubbed for this transaction only.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';

DELETE FROM cron.job_run_details;
DELETE FROM public.dev_job_presses;
DELETE FROM public.news_sync_status;
DELETE FROM net._http_response;

-- One news run a day ago that the scheduler called a success.
CREATE FUNCTION pg_temp.news() RETURNS text LANGUAGE sql AS
  $$ SELECT outcome FROM public.get_scheduled_jobs() WHERE job = 'news-sync' $$;
CREATE FUNCTION pg_temp.ran() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT now() - interval '1 day' $$;
INSERT INTO cron.job_run_details (jobid, status, start_time, end_time)
SELECT jobid, 'succeeded', pg_temp.ran(), pg_temp.ran() FROM cron.job WHERE jobname = 'news-sync';

SELECT pg_temp.assert_true(pg_temp.news() = 'failed', 'sent, nothing recorded: not worked');
INSERT INTO net._http_response (id, status_code, created) VALUES (990000001, 200, pg_temp.ran() + interval '20 seconds');
SELECT pg_temp.assert_true(pg_temp.news() = 'failed', 'a 200 answer alone never proves it worked');

INSERT INTO public.news_sync_status (source, synced_at) VALUES ('models', pg_temp.ran() + interval '1 minute');
SELECT pg_temp.assert_true(pg_temp.news() = 'worked', 'a source updated just after the run');
INSERT INTO public.news_sync_status (source, synced_at) VALUES ('arena:x', pg_temp.ran() - interval '2 hours');
SELECT pg_temp.assert_true(pg_temp.news() = 'partly', 'one source it used to update was missed');

UPDATE net._http_response SET status_code = 500 WHERE id = 990000001;
SELECT pg_temp.assert_true(pg_temp.news() = 'failed', 'an error answer outweighs a record');
UPDATE net._http_response SET status_code = NULL WHERE id = 990000001;
SELECT pg_temp.assert_true(pg_temp.news() = 'partly', 'a timed-out wait proves nothing');

UPDATE public.news_sync_status SET synced_at = now();
SELECT pg_temp.assert_true(pg_temp.news() = 'unknown', 'a later run wrote over the record');

UPDATE public.news_sync_status SET synced_at = pg_temp.ran() + interval '6 minutes';
INSERT INTO public.dev_job_presses (job, pressed_at) VALUES ('news-sync', pg_temp.ran() + interval '5 minutes');
SELECT pg_temp.assert_true(pg_temp.news() = 'unknown', 'what a press wrote is not the scheduled run''s');

SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('truelayer-daily-sync')$$, '22023', 'the bank sync is not run from here');
SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('https://example.com')$$, '22023', 'only a named job runs');
SELECT pg_temp.assert_true(public.run_scheduled_job('finance-daily-snapshot') = 0, 'a named job starts');
SELECT pg_temp.assert_true(public.run_scheduled_job('finance-daily-snapshot') BETWEEN 1 AND 60, 'and then waits');

SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 FROM public.get_storage_usage() WHERE kind = 'database' AND bytes > 0),
  'the database has a size');
ROLLBACK;
