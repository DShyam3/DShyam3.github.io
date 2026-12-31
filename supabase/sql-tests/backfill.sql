-- Isolated migrated database only. Run with psql -v ON_ERROR_STOP=1.
BEGIN;
SET LOCAL timezone = 'UTC';
TRUNCATE public.job_runs, public.dev_backfill_daily, public.streaming_link_checks,
         public.movies, public.tv_shows, public.tv_show_seasons, public.tv_show_episodes,
         public.books, public.links CASCADE;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated, service_role;

SELECT pg_temp.assert_true(
    NOT has_table_privilege('anon', 'public.dev_backfill_daily', 'TRUNCATE')
    AND NOT has_table_privilege('authenticated', 'public.dev_backfill_daily', 'SELECT')
    AND NOT has_function_privilege('anon', 'public.get_backfill_progress(boolean)', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.backfill_counts()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.snapshot_backfill_progress()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.start_backfill_run(text)', 'EXECUTE')
    AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.dev_backfill_daily'::regclass),
    'private storage, claims and snapshots');
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
DO $$ BEGIN
    PERFORM public.get_backfill_progress();
    RAISE EXCEPTION 'Non-admin full read allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
    PERFORM public.get_backfill_progress(true);
    RAISE EXCEPTION 'Non-admin live read allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT pg_temp.assert_true((SELECT count(*) = 16 FROM public.backfill_counts()), 'one row per metric even on empty libraries');
SELECT pg_temp.assert_true((SELECT total = 0 AND filled = 0 AND checked = 0
    FROM public.backfill_counts() WHERE key = 'books_cover'), 'empty book library');
SELECT pg_temp.assert_true(public.start_backfill_run('watchlist-cron-sync') IS NOT NULL, 'worker admitted');
SELECT pg_temp.assert_true(public.start_backfill_run('watchlist-cron-sync') IS NULL, 'overlap rejected');
SELECT pg_temp.assert_true(public.start_backfill_run('books-nightly-fill') IS NOT NULL, 'distinct job admitted');
UPDATE public.job_runs SET started_at = now() - interval '6 minutes' WHERE job = 'watchlist-cron-sync';
SELECT pg_temp.assert_true(public.start_backfill_run('watchlist-cron-sync') IS NOT NULL, 'dead worker released');
UPDATE public.job_runs SET finished_at = now() WHERE job = 'books-nightly-fill';
SELECT pg_temp.assert_true(public.start_backfill_run('books-nightly-fill') IS NOT NULL, 'completed worker released');
DO $$ BEGIN
    PERFORM public.start_backfill_run('unrecognised');
    RAISE EXCEPTION 'Unknown job allowed';
EXCEPTION WHEN invalid_parameter_value THEN NULL; END $$;
RESET ROLE;

INSERT INTO public.movies (title, tmdb_id, imdb_id, library_state, platform, watch_links, imdb_rating, scores_checked_at, release_date)
VALUES ('Found', 1, 'tt1000001', 'active', 'Netflix', '{"Netflix":"link"}', 7, now() - interval '8 days', current_date - 500),
       ('Absent', 2, 'tt1000002', 'active', 'Netflix', '{}', NULL, now() - interval '8 days', current_date - 500),
       ('Waiting', 3, 'tt1000003', 'active', 'Netflix', '{}', NULL, NULL, current_date),
       ('Ignored', 4, 'tt1000004', 'hidden', 'Netflix', '{}', NULL, NULL, current_date);
INSERT INTO public.streaming_link_checks (imdb_id, checked_at, retry_at, completed_at)
VALUES ('tt1000002', now() - interval '1 hour', now() + interval '30 days', now()),
       ('tt1000003', now() - interval '5 minutes', now() + interval '10 minutes', NULL);
SELECT pg_temp.assert_true((SELECT total = 3 AND filled = 1 AND checked = 2 AND refresh = 1
    FROM public.backfill_counts() WHERE key = 'imdb'), 'a confirmed miss is checked and waits longer than a normal rating');
SELECT pg_temp.assert_true((SELECT total = 3 AND filled = 1 AND checked = 2 AND retry = 1 AND refresh = 0
    FROM public.backfill_counts() WHERE key = 'streaming'), 'an interrupted claim is not a definitive miss');
SELECT pg_temp.assert_true((SELECT checked IS NULL FROM public.backfill_counts() WHERE key = 'cast'), 'unknown check history');
INSERT INTO public.tv_shows (id, title, platform, imdb_id) VALUES (10001, 'Series', 'Online', 'tt1000005');
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (10002, 10001, 1);
INSERT INTO public.tv_show_episodes (season_id, episode_number, release_date, imdb_id, imdb_checked_at)
VALUES (10002, 1, current_date - 1, 'tt1000006', now()), (10002, 2, current_date + 1, NULL, NULL);
SELECT pg_temp.assert_true((SELECT total = 1 AND checked = 1 AND filled = 0
    FROM public.backfill_counts() WHERE key = 'episodes'), 'only aired episodes counted');
UPDATE public.tv_show_episodes SET imdb_id = 'tt1000007' WHERE imdb_id = 'tt1000006';
SELECT pg_temp.assert_true((SELECT checked = 0 FROM public.backfill_counts() WHERE key = 'episodes'), 'changed episode identity');

INSERT INTO public.books (title, author) VALUES ('Waiting', 'A'), ('No match', 'B'), ('Renamed', 'C');
INSERT INTO public.book_lookups (book_id, title, author, looked_up_at, failed_at)
SELECT id, CASE title WHEN 'Renamed' THEN 'Old title' ELSE title END, author,
       CASE WHEN title <> 'Waiting' THEN now() END, CASE WHEN title = 'Waiting' THEN now() END FROM public.books;
SELECT pg_temp.assert_true((SELECT total = 3 AND checked = 1 AND retry = 1
    FROM public.backfill_counts() WHERE key = 'books_pages'), 'renamed book, failure and confirmed miss');
INSERT INTO public.links (name, url) VALUES ('Same', 'https://example.org'), ('Changed', 'https://example.com'), ('Mail', ' MAILTO:x@example.org');
INSERT INTO public.link_checks (link_id, url, checked_at) SELECT id, 'https://example.org', now() FROM public.links;
SELECT pg_temp.assert_true((SELECT total = 2 AND filled = 1
    FROM public.backfill_counts() WHERE key = 'links'), 'mail skipped and current URL required');

-- The same title can qualify twice. The refresh and link queues each need only one ID.
INSERT INTO public.tv_shows (id, title, tmdb_id, platform, imdb_id, scores_checked_at)
VALUES (10003, 'Duplicate refresh', 11, 'Online', 'tt1000001', now() - interval '8 days'),
       (10004, 'Duplicate link', 12, 'Netflix', 'tt1000003', NULL);
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (10005, 10001, 2);
INSERT INTO public.tv_show_episodes (season_id, episode_number, release_date, imdb_id, imdb_rating)
VALUES (10002, 3, current_date - 1, 'tt1000008', NULL), (10005, 1, current_date - 1, 'tt1000008', 8),
       (10002, 4, current_date - 1, 'tt1000009', NULL), (10005, 2, current_date + 1, 'tt1000009', NULL),
       (10002, 5, current_date - 1, NULL, NULL), (10002, 6, current_date - 1, NULL, NULL);
INSERT INTO public.books (title, author, isbn, page_count, description, cover_url)
VALUES ('Complete', 'D', '9780000000002', 21, 'Done', 'https://example.org/image');

INSERT INTO public.dev_backfill_daily VALUES (current_date - 35, 'links', 1, 1, 1);
INSERT INTO public.job_runs (job, started_at) VALUES ('news-sync', now() - interval '36 days'), ('news-sync', now() - interval '37 days');
SET LOCAL ROLE service_role;
SELECT public.snapshot_backfill_progress();
SELECT public.snapshot_backfill_progress();
SELECT pg_temp.assert_true((SELECT count(*) = 16 FROM public.dev_backfill_daily), 'idempotent snapshot and retention');
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM public.job_runs WHERE job = 'news-sync'), 'latest old run preserved');
RESET ROLE;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT jsonb_array_length(x->'runs') = 3 AND x - 'runs' = '{}'::jsonb
    FROM (SELECT public.get_backfill_progress(true) x) p), 'live poll returns only latest runs');
SELECT pg_temp.assert_true((SELECT jsonb_array_length(x->'rows') = 16 AND jsonb_array_length(x->'history') = 16
    AND x->'work' = '{"books":2,"books_ready":1,"title_refresh":1,"streaming":1,
                       "episode_ids":1,"episode_shared":2,"episode_seasons":1}'::jsonb
    AND x::text NOT LIKE '%tt100000%' AND x::text NOT LIKE '%example.org%'
    FROM (SELECT public.get_backfill_progress() x) p), 'admin sees aggregate data only');
ROLLBACK;
