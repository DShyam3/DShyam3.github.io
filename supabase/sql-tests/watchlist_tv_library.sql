-- Run on a migrated local database. Negative fixture IDs leave sequences untouched.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

INSERT INTO public.tv_shows (id, title, platform, overview) VALUES
  (-161501, 'Packed series', 'Test', 'Detail only'),
  (-161502, 'Empty series', 'Test', NULL);
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number, release_date, watched) VALUES
  (-161502, -161501, 2, NULL, NULL),
  (-161501, -161501, 1, '2020-01-01', false);
INSERT INTO public.tv_show_episodes
  (id, season_id, episode_number, watched, watched_at, runtime, release_date) VALUES
  (-161503, -161501, 7, false, NULL, 50, NULL),
  (-161502, -161501, 3, NULL, NULL, NULL, '2020-01-03'),
  (-161501, -161501, 1, true, '2020-02-01 12:34:56.123456+00', 42, '2020-01-01');

SELECT pg_temp.assert_true(
  (SELECT packed_seasons::jsonb FROM public.watchlist_tv_library WHERE id = -161501) =
  '[
    [-161501,1,"2020-01-01",false,3,[-161501,-161502,-161503],[1,3,7],[true,null,false],
      ["2020-02-01T12:34:56.123456+00:00",null,null],[42,null,50],["2020-01-01","2020-01-03",null]],
    [-161502,2,null,null,0,[],[],[],[],[],[]]
  ]'::jsonb, 'all season and episode columns stay aligned, including gaps, empty seasons and nulls');
SELECT pg_temp.assert_true(
  (SELECT packed_seasons::jsonb FROM public.watchlist_tv_library WHERE id = -161502) = '[]'::jsonb,
  'a series without seasons remains visible');

INSERT INTO public.tv_show_episodes (id, season_id, episode_number)
SELECT -162000 - n, -161502, n FROM generate_series(1, 1001) n;
SELECT pg_temp.assert_true(
  (SELECT packed_seasons #>> '{1,4}' = '1001' AND packed_seasons #>> '{1,5,1000}' = '-163001'
   FROM public.watchlist_tv_library WHERE id = -161501),
  'a long season includes the episode beyond the API row limit');

SELECT pg_temp.assert_true(
  (SELECT reloptions @> ARRAY['security_invoker=true']
   FROM pg_class WHERE oid = 'public.watchlist_tv_library'::regclass),
  'the view reads with the caller’s privileges');
SELECT pg_temp.assert_true(
  has_table_privilege(api_role, 'public.watchlist_tv_library', 'SELECT')
  AND NOT has_table_privilege(api_role, 'public.watchlist_tv_library', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  api_role || ' has read-only access')
FROM (VALUES ('anon'), ('authenticated')) roles(api_role);
ROLLBACK;
