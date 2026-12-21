-- Use the local stack. All test fixtures, edits and JWT settings roll back.
BEGIN;

INSERT INTO auth.users (id) VALUES ('10000000-0000-4000-8000-0000000000e2');
INSERT INTO public.admin_users (user_id, email, note) VALUES
 ('10000000-0000-4000-8000-0000000000e2', 'import-test@example.invalid', 'transactional test');
INSERT INTO public.movies (id, title, tmdb_id, release_date)
  VALUES (990009001, 'Import test film', 990009001, '2025-01-01');
INSERT INTO public.tv_shows (id, title, platform, tmdb_id) VALUES (990009001, 'Import test show', 'Online', 990009001);
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (990009001, 990009001, 1);
INSERT INTO public.tv_show_episodes (id, season_id, episode_number, release_date, watched) VALUES
  (990009001, 990009001, 1, '2025-01-01', NULL),
  (990009002, 990009001, 2, CURRENT_DATE + 30, false),
  (990009003, 990009001, 3, '2025-01-03', false),
  (990009004, 990009001, 4, '2025-01-04', false),
  (990009005, 990009001, 5, '2025-01-05', true);
UPDATE public.tv_show_episodes SET watched_at = '2025-01-10T20:00:00Z' WHERE id = 990009005;
INSERT INTO auth.users (id) VALUES ('10000000-0000-4000-8000-0000000000e3');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);

DO $$
DECLARE
  result jsonb;
BEGIN
  IF has_function_privilege('anon', 'public.import_watch_history(jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'visitor can execute the watch history import';
  END IF;

  -- A signed-in account that is not the owner is refused.
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000e3","role":"authenticated"}', true);
  BEGIN
    PERFORM public.import_watch_history('[]', '[]', '[]', '[]');
    RAISE EXCEPTION 'non-owner import accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000e2","role":"authenticated"}', true);

  result := public.import_watch_history(NULL, NULL, NULL, NULL);
  IF (result->>'episodes_marked')::int <> 0 OR (result->>'movies_marked')::int <> 0 THEN
    RAISE EXCEPTION 'null arguments marked something: %', result;
  END IF;

  result := public.import_watch_history(
    p_episodes => jsonb_build_array(
      jsonb_build_object('id', 990009001, 'watched_at', '2025-02-01T20:00:00Z'),
      jsonb_build_object('id', 990009002, 'watched_at', '2025-02-01T20:00:00Z'),
      jsonb_build_object('id', 990009003, 'watched_at', (now() + interval '2 days')::text),
      jsonb_build_object('id', 990009004, 'watched_at', (now() + interval '12 hours')::text),
      jsonb_build_object('id', 990009005, 'watched_at', (now() + interval '2 days')::text)),
    p_movies => jsonb_build_array(
      jsonb_build_object('id', 990009001, 'watched_at', (now() + interval '2 days')::text)));
  IF (result->>'episodes_marked')::int <> 4 OR (result->>'movies_marked')::int <> 1 THEN
    RAISE EXCEPTION 'wrong counts: %', result;
  END IF;

  -- An episode whose watched is NULL is marked and dated, not skipped.
  IF (SELECT watched IS TRUE AND watched_at = timestamptz '2025-02-01T20:00:00Z'
        FROM public.tv_show_episodes WHERE id = 990009001) IS NOT TRUE THEN
    RAISE EXCEPTION 'NULL-watched episode skipped or left undated';
  END IF;
  -- Not released yet: watched, date unknown.
  IF (SELECT watched IS TRUE AND watched_at IS NULL
        FROM public.tv_show_episodes WHERE id = 990009002) IS NOT TRUE THEN
    RAISE EXCEPTION 'unreleased episode was dated';
  END IF;
  -- A date more than a day ahead is ignored, not stored.
  IF (SELECT watched IS TRUE AND watched_at IS NULL
        FROM public.tv_show_episodes WHERE id = 990009003) IS NOT TRUE THEN
    RAISE EXCEPTION 'future watch date stored on an episode';
  END IF;
  -- Less than a day ahead is kept: clocks and time zones differ.
  IF (SELECT watched_at > now() FROM public.tv_show_episodes WHERE id = 990009004) IS NOT TRUE THEN
    RAISE EXCEPTION 'watch date under a day ahead was dropped';
  END IF;
  -- A stored date is not cleared by an ignored future one.
  IF (SELECT watched_at = timestamptz '2025-01-10T20:00:00Z'
        FROM public.tv_show_episodes WHERE id = 990009005) IS NOT TRUE THEN
    RAISE EXCEPTION 'stored watch date lost to a future import';
  END IF;
  IF (SELECT watched IS TRUE AND watched_at IS NULL
        FROM public.movies WHERE id = 990009001) IS NOT TRUE THEN
    RAISE EXCEPTION 'future watch date stored on a film';
  END IF;
END;
$$;

ROLLBACK;
