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

-- One HTTP job whose run the scheduler called a success, with nothing else to
-- show for it, long enough ago that it is no longer running.
DELETE FROM cron.job_run_details;
INSERT INTO cron.job_run_details (jobid, status, start_time, end_time)
SELECT jobid, 'succeeded', now() - interval '1 day', now() - interval '1 day' FROM cron.job WHERE jobname = 'news-sync';
DELETE FROM public.news_sync_status;

-- The owner: is_admin() stubbed for this transaction only.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';

SELECT pg_temp.assert_true(
  (SELECT outcome FROM public.get_scheduled_jobs() WHERE job = 'news-sync') = 'unknown',
  'a sent request with no record is unknown, not worked');
INSERT INTO public.news_sync_status (source, synced_at) VALUES ('models', now() - interval '1 day' + interval '1 minute');
SELECT pg_temp.assert_true(
  (SELECT outcome = 'worked' AND items = 1 FROM public.get_scheduled_jobs() WHERE job = 'news-sync'),
  'a source updated just after the run counts as worked');

SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('truelayer-daily-sync')$$, '22023', 'the bank sync is not run from here');
SELECT pg_temp.assert_refused($$SELECT public.run_scheduled_job('https://example.com')$$, '22023', 'only a named job runs');
SELECT pg_temp.assert_true(public.run_scheduled_job('finance-daily-snapshot') = 0, 'a named job starts');
SELECT pg_temp.assert_true(public.run_scheduled_job('finance-daily-snapshot') BETWEEN 1 AND 60, 'and then waits');

SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 FROM public.get_storage_usage() WHERE kind = 'database' AND bytes > 0),
  'the database has a size');
ROLLBACK;
