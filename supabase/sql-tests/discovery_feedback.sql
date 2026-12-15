-- Run in an isolated, migrated local database. Negative IDs leave the sequence alone.
BEGIN;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

INSERT INTO public.watchlist_dismissed_suggestions
  (id, media, tmdb_id, reason, source, answered_at, genre_ids, original_language, release_year)
OVERRIDING SYSTEM VALUE VALUES
  (-770, 'movie', 990000001, 'not_interested', 'franchise', '2020-01-01 00:00:00+00', '{28}', 'en', 2019),
  (-769, 'tv', 990000001, 'skip', 'coming_soon', '2026-01-01 00:00:00+00', NULL, NULL, NULL),
  (-514, 'tv', 990000003, 'skip', 'you_might_like', '2026-01-01 00:00:00.123456+00', '{12}', 'en', 2018),
  (-513, 'tv', 990000002, 'skip', 'you_might_like', '2026-01-01 00:00:00.123456+00', NULL, NULL, NULL);

DO $$
DECLARE
  cutoff constant timestamptz := '2026-01-01 00:00:00+00';
  first_read jsonb;
  known text[];
  refreshed jsonb;
BEGIN
  first_read := public.discovery_feedback(cutoff, '{}')::jsonb;
  PERFORM pg_temp.assert_true(first_read #> '{0,1}' =
    '{"dismissed":[["movie:990000001","franchise","2020-01-01T00:00:00+00:00",[28],"en",2019]],"skips":[]}'::jsonb,
    'an old dismissal keeps its facts and a skip expires exactly at the cutoff');
  PERFORM pg_temp.assert_true(first_read #> '{1,1}' =
    '{"dismissed":[],"skips":[["tv","you_might_like","2026-01-01T00:00:00.123456+00:00",[990000003,990000002]]]}'::jsonb,
    'a batch shares its exact timestamp and source, with IDs in insertion order');

  known := ARRAY[first_read #>> '{0,0}', first_read #>> '{1,0}'];
  refreshed := public.discovery_feedback(cutoff, known)::jsonb;
  PERFORM pg_temp.assert_true(refreshed->0 = jsonb_build_array(known[1], NULL)
    AND refreshed->1 = jsonb_build_array(known[2], NULL), 'unchanged blocks return only tokens');

  DELETE FROM public.watchlist_dismissed_suggestions WHERE id = -514;
  refreshed := public.discovery_feedback(cutoff, known)::jsonb;
  PERFORM pg_temp.assert_true(refreshed->0 = jsonb_build_array(known[1], NULL)
    AND refreshed #>> '{1,0}' <> known[2] AND refreshed #> '{1,1,skips,0,3}' = '[990000002]'::jsonb,
    'reverting a skip changes only its block');
  DELETE FROM public.watchlist_dismissed_suggestions WHERE id = -513;
  refreshed := public.discovery_feedback(cutoff, known)::jsonb;
  PERFORM pg_temp.assert_true(jsonb_array_length(refreshed) = jsonb_array_length(first_read) - 1,
    'a deleted block disappears from the list');
END $$;

SELECT pg_temp.assert_true(has_function_privilege('anon', 'public.discovery_feedback(timestamptz,text[])', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.discovery_feedback(timestamptz,text[])', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.discovery_feedback(timestamptz,text[])', 'EXECUTE'),
  'the public read is callable by the intended API roles');
SELECT pg_temp.assert_true(
  (SELECT NOT prosecdef AND provolatile = 's' FROM pg_proc
   WHERE oid = 'public.discovery_feedback(timestamptz,text[])'::regprocedure),
  'the function is stable and reads with the caller’s privileges');
ROLLBACK;
