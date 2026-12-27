-- Run against an isolated/local migrated database with psql -v ON_ERROR_STOP=1.
-- All fixtures and changes are rolled back. Invented books only.
--
-- Pins fill_book, the cover copy's trigger and job_runs
-- (20261227190000_books_nightly_fill.sql): only what is empty is filled, nothing
-- typed is written over, and only the service role and the owner get in.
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
  TO anon, authenticated, service_role;

INSERT INTO public.books (id, title, author, category, cover_url, description, page_count, isbn, current_page, started_on, genre) VALUES
  ('00000000-0000-4000-8000-00000000b001', 'Empty', 'Ann Example', 'reading', '', NULL, NULL, NULL, 250, '2026-03-01', 'Fiction'),
  ('00000000-0000-4000-8000-00000000b002', 'Full', 'Ann Example', 'completed', 'https://example.com/own.jpg', 'Mine', 100, '9780306406157', NULL, NULL, NULL);

SET LOCAL ROLE anon;
SELECT pg_temp.assert_refused($$SELECT public.fill_book('00000000-0000-4000-8000-00000000b001', 'Empty', 'Ann Example')$$, '42501', 'a visitor may not fill');
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_refused($$SELECT public.fill_book('00000000-0000-4000-8000-00000000b001', 'Empty', 'Ann Example')$$, '42501', 'nor may a signed-in caller fill');
SELECT pg_temp.assert_refused($$INSERT INTO public.job_runs (job) VALUES ('x')$$, '42501', 'nobody signed in writes a run');
SELECT pg_temp.assert_true((SELECT count(*) = 0 FROM public.book_lookups), 'a stranger reads no lookups');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.assert_refused('SELECT * FROM public.job_runs', '42501', 'anon reads no runs');
SELECT pg_temp.assert_refused('SELECT * FROM public.book_lookups', '42501', 'anon reads no lookups');
RESET ROLE;

SET LOCAL ROLE service_role;
-- The pages are fewer than the reader has read, and the ISBN is another book's.
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b001', 'Empty', 'Ann Example',
  'https://covers.openlibrary.org/b/id/7-L.jpg', '00000000-0000-4000-8000-0000000000c1.jpg', NULL, 200, '9780306406157', 'Found') = '{cover,description}',
  'fills what is empty, not what cannot be right');
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b001', 'Empty', 'Ann Example',
  p_page_count => 300, p_isbn => '9780804429573') = '{pages,isbn}', 'and the rest once it can be');
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b002', 'Full', 'Ann Example',
  'https://covers.openlibrary.org/b/id/8-L.jpg', '00000000-0000-4000-8000-0000000000c2.jpg', NULL, 999, '9780804429573', 'Theirs') = '{}', 'a full book is left alone');
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b002', 'Renamed', 'Ann Example', p_description => 'x') = '{}', 'so is one renamed meanwhile');
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b002', 'Full', 'Ann Example',
  p_cover_path => '00000000-0000-4000-8000-0000000000c3.jpg', p_copy_of => 'https://example.com/other.jpg') = '{}', 'a copy of another address is not taken');
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b002', 'Full', 'Ann Example',
  p_cover_path => '00000000-0000-4000-8000-0000000000c3.jpg', p_copy_of => 'https://example.com/own.jpg') = '{copy}', 'a copy of its own is');
RESET ROLE;

SELECT pg_temp.assert_true((SELECT cover_url = 'https://example.com/own.jpg' AND cover_path LIKE '%c3.jpg' AND description = 'Mine' AND page_count = 100
  FROM public.books WHERE title = 'Full'), 'the address stays beside its copy, and nothing typed moved');
SELECT pg_temp.assert_true((SELECT category = 'reading' AND current_page = 250 AND started_on = '2026-03-01' AND finished_on IS NULL AND genre = 'Fiction'
  FROM public.books WHERE title = 'Empty'), 'status, page, dates and genre are never touched');

UPDATE public.books SET description = 'Edited' WHERE title = 'Full';
SELECT pg_temp.assert_true((SELECT cover_path IS NOT NULL FROM public.books WHERE title = 'Full'), 'another edit keeps the copy');
UPDATE public.books SET cover_url = NULL WHERE title = 'Full';
SELECT pg_temp.assert_true((SELECT cover_path IS NULL FROM public.books WHERE title = 'Full'), 'a cover taken away takes its copy along');
SET LOCAL ROLE service_role;
SELECT pg_temp.assert_true(public.fill_book('00000000-0000-4000-8000-00000000b002', 'Full', 'Ann Example',
  p_cover_path => '00000000-0000-4000-8000-0000000000c3.jpg', p_copy_of => 'https://example.com/own.jpg') = '{}', 'and a late copy does not bring it back');
RESET ROLE;
SELECT pg_temp.assert_refused($$UPDATE public.books SET cover_path = '../x.svg' WHERE title = 'Full'$$, '23514', 'a copy has a plain name');

SELECT pg_temp.assert_true((SELECT public AND NOT 'image/svg+xml' = ANY(allowed_mime_types) FROM storage.buckets WHERE id = 'book-covers'), 'the bucket is public and takes no SVG');

-- Dev's list of jobs. is_admin() stubbed for this transaction only.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
DELETE FROM cron.job_run_details;
DELETE FROM public.dev_job_presses;
DELETE FROM net._http_response;
CREATE FUNCTION pg_temp.ran() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT now() - interval '1 day' $$;
CREATE FUNCTION pg_temp.fill() RETURNS text LANGUAGE sql AS
  $$ SELECT concat_ws(' ', outcome, evidence, items, duration_ms) FROM public.get_scheduled_jobs() WHERE job = 'books-nightly-fill' $$;
INSERT INTO cron.job_run_details (jobid, status, start_time, end_time)
SELECT jobid, 'succeeded', pg_temp.ran(), pg_temp.ran() FROM cron.job WHERE jobname = 'books-nightly-fill';
SELECT pg_temp.assert_true(pg_temp.fill() = 'failed none', 'sent, nothing recorded: not worked');
INSERT INTO public.job_runs (job, started_at, total) VALUES ('books-nightly-fill', pg_temp.ran() + interval '2 seconds', 9);
SELECT pg_temp.assert_true(pg_temp.fill() LIKE 'failed none%', 'started and never ended: not worked');
UPDATE public.job_runs SET finished_at = started_at + interval '90 seconds', done = 9, filled = 7;
SELECT pg_temp.assert_true(pg_temp.fill() = 'worked record 7 90000', 'ended, with what it filled and how long it took');
UPDATE public.job_runs SET failed = 2;
SELECT pg_temp.assert_true(pg_temp.fill() LIKE 'partly%', 'some could not be asked for');
UPDATE public.job_runs SET failed = 3, done = 3, filled = 0;
SELECT pg_temp.assert_true(pg_temp.fill() LIKE 'failed record%', 'none could');
SELECT pg_temp.assert_true(public.run_scheduled_job('books-nightly-fill') = 0, 'the owner may run it');
SELECT pg_temp.assert_true(public.run_scheduled_job('books-nightly-fill') BETWEEN 1 AND 300, 'and then waits');
ROLLBACK;
