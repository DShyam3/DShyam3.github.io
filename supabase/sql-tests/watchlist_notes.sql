-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated;

INSERT INTO public.movies (id, title) VALUES (990001, 'Example Film');
INSERT INTO public.tv_shows (id, title, platform) VALUES (990002, 'Example Series', 'Online');

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.watchlist_notes', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'), 'anon has nothing');
SELECT pg_temp.assert_true(NOT has_table_privilege('authenticated', 'public.watchlist_notes', 'TRUNCATE'), 'no truncate when signed in');

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
INSERT INTO public.watchlist_notes (movie_id, note) VALUES (990001, 'Watch with subtitles');
INSERT INTO public.watchlist_notes (tv_show_id, note) VALUES (990002, repeat('a', 500));
UPDATE public.watchlist_notes SET note = 'Start at the second series' WHERE tv_show_id = 990002;
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM public.watchlist_notes WHERE movie_id = 990001 OR tv_show_id = 990002), 'the owner reads them');
SELECT pg_temp.assert_true((SELECT note = 'Start at the second series' FROM public.watchlist_notes WHERE tv_show_id = 990002), 'and changes one');
DELETE FROM public.watchlist_notes WHERE tv_show_id = 990002;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_notes WHERE tv_show_id = 990002), 'and deletes one');

DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY[
    $q$(NULL, NULL, 'Example')$q$, $q$(990001, 990002, 'Example')$q$,
    $q$(NULL, 990002, '')$q$, $q$(NULL, 990002, '   ')$q$,
    $q$(NULL, 990002, 'one' || chr(10) || 'two')$q$, $q$(NULL, 990002, 'one' || chr(13) || 'two')$q$,
    $q$(NULL, 990002, repeat('a', 501))$q$
  ] LOOP
    BEGIN
      EXECUTE 'INSERT INTO public.watchlist_notes (movie_id, tv_show_id, note) VALUES ' || bad;
      RAISE EXCEPTION 'Assertion failed: accepted %', bad;
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
  BEGIN
    INSERT INTO public.watchlist_notes (movie_id, note) VALUES (990001, 'Another');
    RAISE EXCEPTION 'Assertion failed: a second note';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO public.watchlist_notes (tv_show_id, note) VALUES (990002, 'One');
  BEGIN
    INSERT INTO public.watchlist_notes (tv_show_id, note) VALUES (990002, 'Another');
    RAISE EXCEPTION 'Assertion failed: a second note on a show';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.watchlist_notes (movie_id) VALUES (990001);
    RAISE EXCEPTION 'Assertion failed: no note';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.watchlist_notes (movie_id, note) VALUES (990099, 'Example');
    RAISE EXCEPTION 'Assertion failed: an unknown film';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;

-- Joining deletes the other show. Its note goes to the one kept, once however many seasons it had.
RESET ROLE;
INSERT INTO public.tv_shows (id, title, platform, tmdb_id)
SELECT id, 'Example Part ' || id, 'Online', id FROM generate_series(990003, 990012) AS id;
-- 990010 has no seasons yet.
INSERT INTO public.tv_show_seasons (tv_show_id, season_number)
SELECT id, season FROM generate_series(990003, 990012) AS id, generate_series(1, 2) AS season WHERE id <> 990010;
SET LOCAL ROLE authenticated;
INSERT INTO public.watchlist_notes (tv_show_id, note) VALUES (990004, 'From the second'), (990005, 'Not good with kids'), (990006, 'good'),
  (990007, repeat('a', 400)), (990008, repeat('b', 400)), (990010, 'No seasons yet'), (990011, 'Only the first');
SELECT public.join_tv_show(id, id + 1, 'Example') FROM generate_series(990003, 990011, 2) AS id;
SELECT pg_temp.assert_true((SELECT note = 'From the second' FROM public.watchlist_notes WHERE tv_show_id = 990003), 'carried once');
SELECT pg_temp.assert_true((SELECT note = 'Not good with kids · good' FROM public.watchlist_notes WHERE tv_show_id = 990005), 'joined in order');
SELECT pg_temp.assert_true((SELECT note = repeat('a', 400) || ' · ' || repeat('b', 97) FROM public.watchlist_notes WHERE tv_show_id = 990007), 'cut at 500');
SELECT pg_temp.assert_true((SELECT note = 'No seasons yet' FROM public.watchlist_notes WHERE tv_show_id = 990009), 'kept without seasons');

-- Parting leaves the note where it is, and puts none on the other.
SELECT public.part_tv_show(990011, 990012);
SELECT pg_temp.assert_true((SELECT note = 'Only the first' FROM public.watchlist_notes WHERE tv_show_id = 990011), 'still there when parted');
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM public.tv_shows WHERE tmdb_id = 990012), 'the other is back');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_notes n JOIN public.tv_shows t ON t.id = n.tv_show_id WHERE t.tmdb_id = 990012), 'without a note');
RESET ROLE;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_notes), 'signed in without admin sees nothing');
DO $$
DECLARE n integer;
BEGIN
  BEGIN
    INSERT INTO public.watchlist_notes (movie_id, note) VALUES (990001, 'Example');
    RAISE EXCEPTION 'Assertion failed: signed in without admin wrote a row';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.watchlist_notes SET note = 'Changed';
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.assert_true(n = 0, 'nor changed one');
  DELETE FROM public.watchlist_notes;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM pg_temp.assert_true(n = 0, 'nor deleted one');
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM 1 FROM public.watchlist_notes;
  RAISE EXCEPTION 'Assertion failed: signed out read notes';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

DELETE FROM public.movies WHERE id = 990001;
DELETE FROM public.tv_shows WHERE id = 990002;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.watchlist_notes WHERE movie_id = 990001 OR tv_show_id = 990002), 'it goes with its title');

ROLLBACK;
