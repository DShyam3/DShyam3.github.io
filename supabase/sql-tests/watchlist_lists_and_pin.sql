-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated, anon;

-- Lists: the owner reads both kinds, a visitor only the watch orders.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
INSERT INTO public.viewing_orders (name) VALUES ('Example order');
INSERT INTO public.viewing_orders (name, kind) VALUES ('Example list', 'list');
INSERT INTO public.viewing_order_entries (order_id, position, media_type, tmdb_id, title)
SELECT id, 1, 'movie', 990001, name FROM public.viewing_orders WHERE name LIKE 'Example %';
SELECT pg_temp.assert_true((SELECT kind = 'order' FROM public.viewing_orders WHERE name = 'Example order'), 'an order unless said');
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM public.viewing_order_entries WHERE title LIKE 'Example %'), 'the owner reads both');
DO $$ BEGIN
  INSERT INTO public.viewing_orders (name, kind) VALUES ('Example', 'other');
  RAISE EXCEPTION 'Assertion failed: an unknown kind';
EXCEPTION WHEN check_violation THEN NULL; END $$;

-- Pins: one at a time, across both tables.
RESET ROLE;
INSERT INTO public.movies (id, title, pinned) VALUES (990001, 'Example Film', true), (990002, 'Example Film 2', false);
INSERT INTO public.tv_shows (id, title, platform, pinned) VALUES (990001, 'Example Series', 'Online', true), (990002, 'Example Series 2', 'Online', false);
CREATE FUNCTION pg_temp.pins() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(pin, ' ' ORDER BY pin) FROM (
    SELECT 'film:' || id AS pin FROM public.movies WHERE pinned UNION ALL SELECT 'show:' || id FROM public.tv_shows WHERE pinned) p
$$;
GRANT EXECUTE ON FUNCTION pg_temp.pins() TO authenticated;
SET LOCAL ROLE authenticated;
SELECT public.pin_title(p_tv_show_id => 990002);
SELECT pg_temp.assert_true(pg_temp.pins() = 'show:990002', 'a show takes every other pin off');
SELECT public.pin_title(p_movie_id => 990001);
SELECT public.pin_title(p_movie_id => 990001);
SELECT pg_temp.assert_true(pg_temp.pins() = 'film:990001', 'a film, and twice is the same');
DO $$ BEGIN
  BEGIN
    PERFORM public.pin_title(p_movie_id => 990099);
    RAISE EXCEPTION 'Assertion failed: an unknown film';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.pin_title(990002, 990002);
    RAISE EXCEPTION 'Assertion failed: two at once';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT pg_temp.assert_true(pg_temp.pins() = 'film:990001', 'a refused pin changes nothing');
SELECT public.pin_title();
SELECT pg_temp.assert_true(pg_temp.pins() IS NULL, 'and off');

-- Anyone else.
RESET ROLE;
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT string_agg(name, '') = 'Example order' FROM public.viewing_orders WHERE name LIKE 'Example %'), 'no list for another account');
SELECT pg_temp.assert_true((SELECT string_agg(title, '') = 'Example order' FROM public.viewing_order_entries WHERE title LIKE 'Example %'), 'nor its titles');
DO $$ BEGIN
  PERFORM public.pin_title();
  RAISE EXCEPTION 'Assertion failed: pinned by another account';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.assert_true((SELECT string_agg(name, '') = 'Example order' FROM public.viewing_orders WHERE name LIKE 'Example %'), 'no list for a visitor');
SELECT pg_temp.assert_true((SELECT string_agg(title, '') = 'Example order' FROM public.viewing_order_entries WHERE title LIKE 'Example %'), 'nor its titles');
RESET ROLE;
SELECT pg_temp.assert_true(NOT has_function_privilege('anon', 'public.pin_title(integer, integer)', 'EXECUTE'), 'a visitor cannot pin');

ROLLBACK;
