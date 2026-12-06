-- Use the local stack. All test fixtures, edits and JWT settings roll back.
BEGIN;

INSERT INTO auth.users (id) VALUES ('10000000-0000-4000-8000-0000000000e1');
INSERT INTO public.admin_users (user_id, email, note) VALUES
 ('10000000-0000-4000-8000-0000000000e1', 'offline-test@example.invalid', 'transactional test');
INSERT INTO public.movies (id, title, tmdb_id) VALUES (990008001, 'Offline test film', 990008001);
INSERT INTO public.tv_shows (id, title, platform, tmdb_id) VALUES (990008001, 'Offline test show', 'Online', 990008001);
INSERT INTO public.tv_show_seasons (id, tv_show_id, season_number) VALUES (990008001, 990008001, 1);
INSERT INTO public.tv_show_episodes (id, season_id, episode_number, release_date)
  VALUES (990008001, 990008001, 1, '2025-01-01'), (990008002, 990008001, 2, '2025-01-02');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

DO $$
DECLARE
  owner_id uuid := '10000000-0000-4000-8000-0000000000e1';
  ids integer[] := ARRAY[990008001];
  earlier timestamptz := now() - interval '3 minutes';
  later timestamptz := now() - interval '2 minutes';
  latest timestamptz := now() - interval '1 minute';
  count_applied integer;
BEGIN
  IF has_function_privilege('anon', 'public.replay_watchlist_edit(uuid,text,integer[],timestamptz,boolean,text,timestamptz,numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'visitor can execute offline replay';
  END IF;
  BEGIN
    PERFORM public.replay_watchlist_edit(gen_random_uuid(), 'movie_id', ids, earlier, p_rating => 2);
    RAISE EXCEPTION 'wrong owner accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM public.replay_watchlist_edit(owner_id, 'movie_id', ids, later, p_rating => 9);
  count_applied := public.replay_watchlist_edit(owner_id, 'movie_id', ids, earlier, p_rating => 6);
  IF count_applied <> 0 OR (SELECT rating FROM public.watchlist_ratings WHERE movie_id = ids[1]) IS DISTINCT FROM 9 THEN
    RAISE EXCEPTION 'older queued rating overwrote newer edit';
  END IF;
  PERFORM public.replay_watchlist_edit(owner_id, 'movie_id', ids, latest, p_rating => NULL);
  PERFORM public.replay_watchlist_edit(owner_id, 'movie_id', ids, latest, p_rating => 9);
  IF EXISTS (SELECT 1 FROM public.watchlist_ratings WHERE movie_id = ids[1]) THEN
    RAISE EXCEPTION 'retry resurrected cleared rating';
  END IF;

  -- Clearing a score with no current row still protects the later choice.
  PERFORM public.replay_watchlist_edit(owner_id, 'season_id', ids, later, p_rating => NULL);
  IF public.replay_watchlist_edit(owner_id, 'season_id', ids, earlier, p_rating => 3) <> 0 THEN
    RAISE EXCEPTION 'missing tombstone for absent rating';
  END IF;
  INSERT INTO public.watchlist_ratings (tv_show_id, rating) VALUES (ids[1], 7);
  DELETE FROM public.watchlist_ratings WHERE tv_show_id = ids[1];
  IF public.replay_watchlist_edit(owner_id, 'tv_show_id', ids, earlier, p_rating => 9) <> 0 THEN
    RAISE EXCEPTION 'older edit undid a direct online rating clear';
  END IF;

  -- One episode changed while the phone was offline; the others may still replay.
  PERFORM public.set_watched('episode', ids, true);
  count_applied := public.replay_watchlist_edit(owner_id, 'episode', ARRAY[990008001,990008002], earlier, true, 'release');
  IF count_applied <> 1 OR (SELECT watched_at FROM public.tv_show_episodes WHERE id = 990008002)
        IS DISTINCT FROM timestamptz '2025-01-02 12:00:00Z' THEN
    RAISE EXCEPTION 'episode conflict rejected the entire group or lost its watch date';
  END IF;
  count_applied := public.replay_watchlist_edit(owner_id, 'episode', ARRAY[990008001,990008002], earlier, true, 'release');
  IF count_applied <> 0 THEN RAISE EXCEPTION 'retried episode write accepted twice'; END IF;

  PERFORM public.replay_watchlist_edit(owner_id, 'movie', ids, earlier, true, 'unknown');
  PERFORM public.replay_watchlist_edit(owner_id, 'movie', ids, later, true, 'at', timestamptz '2024-09-10 12:00:00Z');
  IF (SELECT watched_at FROM public.movies WHERE id = ids[1]) IS DISTINCT FROM timestamptz '2024-09-10 12:00:00Z' THEN
    RAISE EXCEPTION 'rewatch with unchanged flag lost its new date';
  END IF;
  UPDATE public.movies SET watched = false WHERE id = ids[1];
  IF public.replay_watchlist_edit(owner_id, 'movie', ids, latest, true, 'unknown') <> 0 THEN
    RAISE EXCEPTION 'stale replay overwrote a later online unwatch';
  END IF;
END;
$$;

ROLLBACK;
