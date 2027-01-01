-- Disposable migrated database only. Roll back all fixtures and the test admin.
BEGIN;
SET LOCAL timezone = 'UTC';
TRUNCATE public.tv_shows, public.tv_show_seasons, public.tv_show_episodes CASCADE;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated, service_role;
SELECT pg_temp.assert_true(
    NOT has_table_privilege('anon', 'public.episode_rating_history', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.episode_rating_history', 'INSERT, UPDATE, DELETE, TRUNCATE')
    AND NOT has_function_privilege('anon', 'public.get_episode_rating_audit()', 'EXECUTE')
    AND NOT has_function_privilege('authenticated', 'public.set_season_omdb_scores(integer,timestamptz,jsonb)', 'EXECUTE')
    AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.episode_rating_history'::regclass),
    'private history and service-only writes');

INSERT INTO public.tv_shows (id, title, platform, imdb_id) VALUES (1, 'Island', 'Online', 'tt1000001');
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (2, 1, 1), (3, 1, 2);
INSERT INTO public.tv_show_episodes (season_id, episode_number, release_date, imdb_id, imdb_rating, imdb_checked_at, watched)
VALUES (2, 1, current_date - 5, 'tt1000002', 7, now(), true),
       (2, 2, current_date - 4, 'tt1000003', 6, now(), false),
       (2, 3, current_date - 3, 'tt1000004', NULL, now(), false),
       (3, 1, current_date - 2, 'tt1000002', 8, now(), false),
       (3, 2, current_date - 1, 'tt1000005', NULL, now(), false),
       (3, 3, current_date + 1, 'tt1000005', NULL, NULL, false);
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(public.get_episode_rating_audit() @>
    '{"groups":1,"shows":1,"episodes":2,"unavailable":1,"recent":[]}', 'shared rated rows and unique aired misses');
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE
    good jsonb := '{"episode_number":1,"previous_id":"tt1000002","previous_rating":7,"imdb_id":"tt1000006","imdb_rating":null}';
    second jsonb := '{"episode_number":2,"previous_id":"tt1000003","previous_rating":6,"imdb_id":"tt1000003","imdb_rating":7}';
    bad jsonb;
BEGIN
    FOREACH bad IN ARRAY ARRAY[
        second - 'previous_id', second - 'previous_rating',
        second || '{"previous_id":"tt1000099"}', second || '{"previous_rating":9}',
        second || '{"imdb_id":"tt1000005"}', second || '{"imdb_id":"tt1000006"}',
        second || '{"episode_number":42}', good
    ] LOOP
        BEGIN
            PERFORM public.set_season_omdb_scores(2, now(), jsonb_build_array(good, bad));
            RAISE EXCEPTION 'Unsafe patch accepted';
        EXCEPTION WHEN serialization_failure THEN NULL;
        END;
    END LOOP;
    PERFORM pg_temp.assert_true(NOT EXISTS (SELECT FROM public.episode_rating_history)
        AND (SELECT scores_checked_at IS NULL FROM public.tv_show_seasons WHERE id = 2), 'all-or-nothing failure');
    PERFORM public.set_season_omdb_scores(2, now(), jsonb_build_array(good, second || '{"imdb_rating":null}'));
END $$;
SELECT pg_temp.assert_true((SELECT watched AND imdb_rating IS NULL AND imdb_checked_at IS NULL
    FROM public.tv_show_episodes WHERE imdb_id = 'tt1000006'), 'rematch resets only provider data');
SELECT pg_temp.assert_true((SELECT imdb_rating = 6 AND imdb_checked_at IS NOT NULL
    FROM public.tv_show_episodes WHERE imdb_id = 'tt1000003'), 'no loss or repeated lookup on same-ID miss');
SELECT pg_temp.assert_true((SELECT count(*) = 1 AND bool_and(old_imdb_id = 'tt1000002' AND old_rating = 7
    AND new_imdb_id = 'tt1000006' AND new_rating IS NULL) FROM public.episode_rating_history), 'archive old pair exactly once');
UPDATE public.tv_show_episodes SET imdb_rating = 8, imdb_checked_at = now() WHERE imdb_id = 'tt1000006';
UPDATE public.tv_show_episodes SET imdb_rating = 8.5 WHERE imdb_id = 'tt1000006';
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(public.get_episode_rating_audit() @>
    '{"groups":0,"shows":0,"episodes":0,"unavailable":1,"added":1,"recovered":1,"changed":1,"cleared":1,"rematched":1}'
    AND jsonb_array_length(public.get_episode_rating_audit()->'recent') = 3
    AND public.get_episode_rating_audit()->'recent'->0 @> '{"new_rating":8.5,"old_rating":8,"show_title":"Island"}',
    'current coverage, recovery and ordered history');
RESET ROLE;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT FROM public.episode_rating_history), 'no non-admin history');
DO $$ BEGIN
    PERFORM public.get_episode_rating_audit();
    RAISE EXCEPTION 'Non-admin audit allowed';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;
ROLLBACK;
