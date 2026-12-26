-- Run on a migrated local database. All fixtures and JWT settings roll back.
BEGIN;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO PUBLIC;

INSERT INTO auth.users (id) VALUES
  ('10000000-0000-4000-8000-0000000000f2'), ('10000000-0000-4000-8000-0000000000f3');
INSERT INTO public.admin_users (user_id, email, note) VALUES
  ('10000000-0000-4000-8000-0000000000f2', 'join-test@example.invalid', 'transactional test');
INSERT INTO public.tv_shows (id, title, platform, tmdb_id, library_state) VALUES
  (990017001, 'First', 'Test', 990017001, 'paused'),
  (990017002, 'Second', 'Test', 990017002, 'active'),
  (990017004, 'Split', 'Test', 990017004, 'active');
UPDATE public.tv_shows SET tmdb_episode_group_id = repeat('a', 24) WHERE id = 990017004;
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES
  (990017001, 990017001, 1), (990017002, 990017002, 1);
INSERT INTO public.tv_show_episodes (id, season_id, episode_number, watched) VALUES
  (990017001, 990017001, 1, true), (990017002, 990017002, 1, false), (990017003, 990017002, 2, false);
UPDATE public.tv_show_episodes SET watched = true WHERE id = 990017002;
-- On its own: the trigger dates a tick with now().
UPDATE public.tv_show_episodes SET watched_at = '2026-04-01T20:00:00Z' WHERE id = 990017002;
INSERT INTO public.watchlist_ratings (tv_show_id, rating) VALUES (990017002, 8);
INSERT INTO public.watchlist_ratings (episode_id, rating) VALUES (990017002, 9);
UPDATE public.watchlist_ratings SET rated_at = '2026-04-02T20:00:00Z' WHERE tv_show_id = 990017002;
UPDATE public.tv_shows SET franchise = 'Saga', additional_franchises = '{Extra}', library_state = 'hidden',
  platform = 'Netflix', platforms = '{Netflix,NOW}', status = 'Ended', tmdb_status = 'Ended' WHERE id = 990017002;
UPDATE public.tv_shows SET last_activity_at = CASE id WHEN 990017001 THEN '2026-01-01T20:00:00Z'::timestamptz ELSE '2026-04-03T20:00:00Z' END
WHERE id IN (990017001, 990017002);
INSERT INTO public.weekly_schedule (tv_show_id, day_of_week) VALUES (990017001, 'Monday'), (990017002, 'Friday');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_new integer;
  v_call text;
BEGIN
  PERFORM pg_temp.assert_true(NOT has_function_privilege('anon', 'public.join_tv_show(integer,integer,text)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.part_tv_show(integer,integer)', 'EXECUTE'), 'a visitor cannot join or part');
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000f3","role":"authenticated"}', true);
  FOREACH v_call IN ARRAY ARRAY['public.join_tv_show(990017001, 990017002, ''x'')', 'public.part_tv_show(990017001, 990017002)'] LOOP
    BEGIN
      EXECUTE 'SELECT ' || v_call;
      RAISE EXCEPTION 'accepted from a non-owner: %', v_call;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000f2","role":"authenticated"}', true);

  -- Itself, a show split by an episode group, and a title whose own seasons are not in yet.
  FOREACH v_call IN ARRAY ARRAY['public.join_tv_show(990017001, 990017001, ''x'')', 'public.join_tv_show(990017001, 990017004, ''x'')',
    'public.join_tv_show(990017004, 990017002, ''x'')'] LOOP
    BEGIN
      EXECUTE 'SELECT ' || v_call;
      RAISE EXCEPTION 'joined what cannot be joined: %', v_call;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;

  -- A title already in the library joins with its ticks, dates, scores and plan.
  PERFORM public.join_tv_show(990017001, 990017002, 'Ignored, the library has a title');
  PERFORM pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.tv_shows WHERE id = 990017002), 'the joined title is no longer one of its own');
  PERFORM pg_temp.assert_true((SELECT tv_show_id = 990017001 AND season_number = 2 FROM public.tv_show_seasons WHERE id = 990017002), 'its season is the next one');
  PERFORM pg_temp.assert_true((SELECT watched AND watched_at = '2026-04-01T20:00:00Z' FROM public.tv_show_episodes WHERE id = 990017002), 'its tick keeps its date');
  PERFORM pg_temp.assert_true((SELECT rating = 9 FROM public.watchlist_ratings WHERE episode_id = 990017002), 'an episode score stays');
  PERFORM pg_temp.assert_true((SELECT rating = 8 AND rated_at = '2026-04-02T20:00:00Z' FROM public.watchlist_ratings WHERE season_id = 990017002), 'its own score is the season score');
  PERFORM pg_temp.assert_true((SELECT array_agg(day_of_week) = '{Monday}' FROM public.weekly_schedule WHERE tv_show_id = 990017001), 'the title keeps its own plan');
  PERFORM pg_temp.assert_true((SELECT joined_shows #>> '{0,title}' = 'Second' AND joined_shows #>> '{0,first_season}' = '2'
    FROM public.watchlist_tv_library WHERE id = 990017001), 'the library view says where season 2 comes from');
  PERFORM pg_temp.assert_true((SELECT last_activity_at = '2026-04-03T20:00:00Z' FROM public.tv_shows WHERE id = 990017001), 'last used as lately as either');
  BEGIN
    PERFORM public.join_tv_show(990017004, 990017002, 'x');
    RAISE EXCEPTION 'joined to two titles';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  -- One not in the library starts after it, and goes without trace.
  PERFORM public.join_tv_show(990017001, 990017003, 'Third');
  BEGIN
    PERFORM public.join_tv_show(990017001, 990017005, 'Fourth');
    RAISE EXCEPTION 'numbered past a show whose seasons are not known';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (990017003, 990017001, 3);
  PERFORM public.join_tv_show(990017001, 990017005, 'Fourth');
  PERFORM pg_temp.assert_true((SELECT joined_shows #>> '{1,first_season}' = '3' AND joined_shows #>> '{2,first_season}' = '4'
    FROM public.tv_shows WHERE id = 990017001), 'later parts take later seasons');
  INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (990017004, 990017001, 4);
  -- Its own statement: one that also reads the tables would see them as they were.
  v_new := public.part_tv_show(990017001, 990017003);
  PERFORM pg_temp.assert_true(v_new IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.tv_show_seasons WHERE id = 990017003)
    AND EXISTS (SELECT 1 FROM public.tv_show_seasons WHERE id = 990017004), 'an untouched part leaves alone');

  -- Parting gives the title back, and nothing of the owner's is lost.
  UPDATE public.watchlist_ratings SET rating = 9.5 WHERE season_id = 990017002;
  v_new := public.part_tv_show(990017001, 990017002);
  PERFORM pg_temp.assert_true((SELECT title = 'Second' AND tmdb_id = 990017002 AND library_state = 'hidden' AND franchise = 'Saga'
    AND platform = 'Netflix' AND platforms = '{Netflix,NOW}' AND status = 'Ended'
    AND additional_franchises = '{Extra}' AND joined_shows = '[]' FROM public.tv_shows WHERE id = v_new), 'the parted title is back, hidden as it was');
  PERFORM pg_temp.assert_true((SELECT last_activity_at = '2026-04-03T20:00:00Z' FROM public.tv_shows WHERE id = v_new), 'and not as if added today');
  PERFORM pg_temp.assert_true((SELECT array_agg(day_of_week) = '{Friday}' FROM public.weekly_schedule WHERE tv_show_id = v_new), 'with its plan');
  PERFORM pg_temp.assert_true((SELECT tv_show_id = v_new AND season_number = 1 FROM public.tv_show_seasons WHERE id = 990017002), 'with its own numbering');
  PERFORM pg_temp.assert_true((SELECT watched AND watched_at = '2026-04-01T20:00:00Z' FROM public.tv_show_episodes WHERE id = 990017002), 'and its ticks');
  PERFORM pg_temp.assert_true((SELECT rating = 9.5 AND rated_at = '2026-04-02T20:00:00Z' FROM public.watchlist_ratings WHERE tv_show_id = v_new)
    AND NOT EXISTS (SELECT 1 FROM public.watchlist_ratings WHERE season_id = 990017002), 'and its score as changed since');
  PERFORM pg_temp.assert_true((SELECT jsonb_array_length(joined_shows) = 1 AND joined_shows #>> '{0,tmdb_id}' = '990017005'
    FROM public.tv_shows WHERE id = 990017001), 'the other part stays joined');

  -- A part watched since it was joined becomes a title rather than losing the tick.
  INSERT INTO public.tv_show_episodes (id, season_id, episode_number, watched) VALUES (990017009, 990017004, 1, true);
  v_new := public.part_tv_show(990017001, 990017005);
  PERFORM pg_temp.assert_true(v_new IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.tv_show_episodes WHERE id = 990017009 AND watched), 'a watched part is kept as a title');
  PERFORM pg_temp.assert_true((SELECT library_state = 'paused' FROM public.tv_shows WHERE id = v_new), 'no more visible than the title it left');

  -- With no plan of its own the title takes the other's, and gives it back. Hidden meanwhile, both are.
  DELETE FROM public.weekly_schedule WHERE tv_show_id = 990017001;
  SELECT id INTO v_new FROM public.tv_shows WHERE tmdb_id = 990017002;
  UPDATE public.tv_shows SET library_state = 'active', platforms = NULL WHERE id = v_new;
  PERFORM public.join_tv_show(990017001, 990017002, 'x');
  PERFORM pg_temp.assert_true((SELECT array_agg(day_of_week) = '{Friday}' FROM public.weekly_schedule WHERE tv_show_id = 990017001), 'the plan moves');
  UPDATE public.tv_shows SET library_state = 'hidden' WHERE id = 990017001;
  v_new := public.part_tv_show(990017001, 990017002);
  PERFORM pg_temp.assert_true((SELECT array_agg(day_of_week) = '{Friday}' FROM public.weekly_schedule WHERE tv_show_id = v_new)
    AND NOT EXISTS (SELECT 1 FROM public.weekly_schedule WHERE tv_show_id = 990017001), 'and moves back');
  PERFORM pg_temp.assert_true((SELECT library_state = 'hidden' AND platforms IS NULL FROM public.tv_shows WHERE id = v_new), 'hidden with the title it left');

  -- Joined again, a season with a score of its own keeps it, and the show's waits.
  INSERT INTO public.watchlist_ratings (season_id, rating) VALUES (990017002, 6);
  PERFORM public.join_tv_show(990017001, 990017002, 'x');
  PERFORM pg_temp.assert_true((SELECT rating = 6 FROM public.watchlist_ratings WHERE season_id = 990017002), 'the season score is not replaced');
  v_new := public.part_tv_show(990017001, 990017002);
  PERFORM pg_temp.assert_true((SELECT rating = 9.5 AND rated_at = '2026-04-02T20:00:00Z' FROM public.watchlist_ratings WHERE tv_show_id = v_new)
    AND (SELECT rating = 6 FROM public.watchlist_ratings WHERE season_id = 990017002), 'both scores are there after parting');

  -- The first title was hidden before the join, so hiding it said nothing about the other.
  UPDATE public.tv_shows SET library_state = 'paused' WHERE id = v_new;
  PERFORM public.join_tv_show(990017001, 990017002, 'x');
  v_new := public.part_tv_show(990017001, 990017002);
  PERFORM pg_temp.assert_true((SELECT library_state = 'paused' FROM public.tv_shows WHERE id = v_new)
    AND (SELECT library_state = 'hidden' FROM public.tv_shows WHERE id = 990017001), 'each keeps its own state');
END;
$$;
ROLLBACK;
