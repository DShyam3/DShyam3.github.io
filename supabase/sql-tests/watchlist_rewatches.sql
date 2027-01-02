-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated;

INSERT INTO public.movies (id, title) VALUES (990001, 'Example Film');
INSERT INTO public.tv_shows (id, title, platform) VALUES (990002, 'Example Series', 'Online');

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.watchlist_rewatches', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'), 'anon has nothing');
SELECT pg_temp.assert_true(NOT has_table_privilege('authenticated', 'public.watchlist_rewatches', 'TRUNCATE'), 'no truncate when signed in');

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
INSERT INTO public.watchlist_rewatches (movie_id, watched_on) VALUES (990001, '2026-02-01'), (990001, '2026-03-01');
-- The whole series, season 0 and season 1 on one day are three things.
INSERT INTO public.watchlist_rewatches (tv_show_id, season_number, watched_on)
VALUES (990002, NULL, '2026-02-01'), (990002, 0, '2026-02-01'), (990002, 1, '2026-02-01');

DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY[
    $q$(NULL, NULL, NULL, '2026-04-01')$q$, $q$(990001, 990002, NULL, '2026-04-01')$q$,
    $q$(990001, NULL, 1, '2026-04-01')$q$, $q$(NULL, 990002, -1, '2026-04-01')$q$
  ] LOOP
    BEGIN
      EXECUTE 'INSERT INTO public.watchlist_rewatches (movie_id, tv_show_id, season_number, watched_on) VALUES ' || bad;
      RAISE EXCEPTION 'Assertion failed: accepted %', bad;
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
  FOREACH bad IN ARRAY ARRAY[
    $q$(990001, NULL, NULL, '2026-02-01')$q$, $q$(NULL, 990002, NULL, '2026-02-01')$q$, $q$(NULL, 990002, 1, '2026-02-01')$q$
  ] LOOP
    BEGIN
      EXECUTE 'INSERT INTO public.watchlist_rewatches (movie_id, tv_show_id, season_number, watched_on) VALUES ' || bad;
      RAISE EXCEPTION 'Assertion failed: twice in a day %', bad;
    EXCEPTION WHEN unique_violation THEN NULL; END;
  END LOOP;
  BEGIN
    INSERT INTO public.watchlist_rewatches (movie_id) VALUES (990001);
    RAISE EXCEPTION 'Assertion failed: no day';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.watchlist_rewatches (movie_id, watched_on) VALUES (990099, '2026-02-01');
    RAISE EXCEPTION 'Assertion failed: an unknown film';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
SELECT pg_temp.assert_true((SELECT count(*) = 5 FROM public.watchlist_rewatches WHERE movie_id = 990001 OR tv_show_id = 990002), 'the owner reads them');

-- Joined to another show and parted again, every rewatch stays with its season.
RESET ROLE;
INSERT INTO public.tv_shows (id, title, platform, tmdb_id) VALUES (990003, 'Part One', 'Online', 990003), (990004, 'Part Two', 'Online', 990004);
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (990003, 990003, 1), (990004, 990004, 1), (990005, 990004, 2);
INSERT INTO public.tv_show_episodes (id, season_id, episode_number, watched) VALUES (990005, 990005, 1, true);
UPDATE public.tv_show_episodes SET watched_at = '2026-01-01T20:00:00Z' WHERE id = 990005;
SET LOCAL ROLE authenticated;
INSERT INTO public.watchlist_rewatches (tv_show_id, season_number, watched_on)
VALUES (990003, NULL, '2024-01-01'), (990003, NULL, '2026-01-04'), (990003, 1, '2026-01-01'), (990004, NULL, '2026-01-02'), (990004, 1, '2026-01-02'), (990004, 2, '2026-01-03');
CREATE FUNCTION pg_temp.held(show integer) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(coalesce(season_number::text, 'all') || ' ' || watched_on, ', ' ORDER BY watched_on, season_number)
  FROM public.watchlist_rewatches WHERE tv_show_id = show $$;
SELECT public.join_tv_show(990003, 990004, 'Part Two');
SELECT pg_temp.assert_true(pg_temp.held(990003) = 'all 2024-01-01, 1 2026-01-01, 2 2026-01-02, 3 2026-01-02, 3 2026-01-03, all 2026-01-04', 'joined: ' || pg_temp.held(990003));
CREATE TEMP TABLE parted AS SELECT public.part_tv_show(990003, 990004) AS id;
SELECT pg_temp.assert_true(pg_temp.held(990003) = 'all 2024-01-01, 1 2026-01-01, all 2026-01-04', 'the first keeps its own');
-- Never one from before it was watched, and its first season here has no watch dates at all.
SELECT pg_temp.assert_true(pg_temp.held((SELECT id FROM parted)) = '1 2026-01-02, 2 2026-01-02, 2 2026-01-03, 2 2026-01-04', 'parted: ' || pg_temp.held((SELECT id FROM parted)));
RESET ROLE;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_rewatches), 'signed in without admin sees nothing');
DO $$
DECLARE n integer;
BEGIN
  BEGIN
    INSERT INTO public.watchlist_rewatches (movie_id, watched_on) VALUES (990001, '2026-05-01');
    RAISE EXCEPTION 'Assertion failed: signed in without admin wrote a row';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.watchlist_rewatches SET watched_on = '2026-06-01';
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.assert_true(n = 0, 'nor changed one');
  DELETE FROM public.watchlist_rewatches;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.assert_true(n = 0, 'nor deleted one');
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.watchlist_rewatches;
  RAISE EXCEPTION 'Assertion failed: signed out read rewatches';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

DELETE FROM public.movies WHERE id = 990001;
DELETE FROM public.tv_shows WHERE id = 990002;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_rewatches WHERE movie_id = 990001 OR tv_show_id = 990002), 'they go with their title');

ROLLBACK;
