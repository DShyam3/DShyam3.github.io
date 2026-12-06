ALTER TABLE public.movies
  ADD COLUMN announced boolean NOT NULL DEFAULT false,
  ADD COLUMN cinema_facts jsonb CHECK (jsonb_typeof(cinema_facts) = 'object'),
  ADD COLUMN watched_edited_at timestamptz,
  ADD COLUMN rating_edited_at timestamptz;

ALTER TABLE public.tv_shows
  ADD COLUMN announced boolean NOT NULL DEFAULT false,
  ADD COLUMN cinema_facts jsonb CHECK (jsonb_typeof(cinema_facts) = 'object'),
  ADD COLUMN rating_edited_at timestamptz;

ALTER TABLE public.tv_show_seasons ADD COLUMN rating_edited_at timestamptz;
ALTER TABLE public.tv_show_episodes ADD COLUMN watched_edited_at timestamptz, ADD COLUMN rating_edited_at timestamptz;

-- A watch date can be historical or unknown; it is not the time of the edit.
-- Existing rows can use the last recorded owner activity as a conservative baseline.
UPDATE public.movies SET watched_edited_at = last_activity_at WHERE last_activity_at IS NOT NULL;
UPDATE public.tv_show_episodes e SET watched_edited_at = t.last_activity_at
FROM public.tv_show_seasons s JOIN public.tv_shows t ON t.id = s.tv_show_id
WHERE e.season_id = s.id AND t.last_activity_at IS NOT NULL;

UPDATE public.movies t SET rating_edited_at = r.updated_at FROM public.watchlist_ratings r WHERE t.id = r.movie_id;
UPDATE public.tv_shows t SET rating_edited_at = r.updated_at FROM public.watchlist_ratings r WHERE t.id = r.tv_show_id;
UPDATE public.tv_show_seasons t SET rating_edited_at = r.updated_at FROM public.watchlist_ratings r WHERE t.id = r.season_id;
UPDATE public.tv_show_episodes t SET rating_edited_at = r.updated_at FROM public.watchlist_ratings r WHERE t.id = r.episode_id;

-- Offline replay and ordinary online writes compare the same per-field clock.
CREATE FUNCTION public.stamp_watchlist_watch_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  NEW.watched_edited_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_watchlist_watch_edit BEFORE UPDATE OF watched, watched_at ON public.movies
  FOR EACH ROW WHEN (OLD.watched IS DISTINCT FROM NEW.watched OR OLD.watched_at IS DISTINCT FROM NEW.watched_at)
  EXECUTE FUNCTION public.stamp_watchlist_watch_edit();
CREATE TRIGGER tr_watchlist_watch_edit BEFORE UPDATE OF watched, watched_at ON public.tv_show_episodes
  FOR EACH ROW WHEN (OLD.watched IS DISTINCT FROM NEW.watched OR OLD.watched_at IS DISTINCT FROM NEW.watched_at)
  EXECUTE FUNCTION public.stamp_watchlist_watch_edit();

-- Store a rating's revision on its target so deleting the score keeps the revision.
CREATE FUNCTION public.stamp_watchlist_rating_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  target public.watchlist_ratings;
BEGIN
  target := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  IF target.movie_id IS NOT NULL THEN
    UPDATE public.movies SET rating_edited_at = clock_timestamp() WHERE id = target.movie_id;
  ELSIF target.tv_show_id IS NOT NULL THEN
    UPDATE public.tv_shows SET rating_edited_at = clock_timestamp() WHERE id = target.tv_show_id;
  ELSIF target.season_id IS NOT NULL THEN
    UPDATE public.tv_show_seasons SET rating_edited_at = clock_timestamp() WHERE id = target.season_id;
  ELSE
    UPDATE public.tv_show_episodes SET rating_edited_at = clock_timestamp() WHERE id = target.episode_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER tr_watchlist_rating_edit AFTER INSERT OR UPDATE OF rating OR DELETE ON public.watchlist_ratings
  FOR EACH ROW EXECUTE FUNCTION public.stamp_watchlist_rating_edit();

REVOKE ALL ON FUNCTION public.stamp_watchlist_watch_edit(), public.stamp_watchlist_rating_edit()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.replay_watchlist_edit(
  p_owner uuid, p_kind text, p_ids integer[], p_edited_at timestamptz,
  p_watched boolean DEFAULT NULL, p_when text DEFAULT NULL, p_at timestamptz DEFAULT NULL,
  p_rating numeric DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  target_table text;
  rating_column text;
  revision_column text;
  eligible integer[];
BEGIN
  IF p_owner IS NULL OR p_owner IS DISTINCT FROM (SELECT auth.uid()) OR NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_edited_at IS NULL OR NOT isfinite(p_edited_at) OR p_edited_at > clock_timestamp() + interval '5 minutes'
     OR cardinality(p_ids) IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 1000 OR array_position(p_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid edit' USING ERRCODE = '22023';
  END IF;
  CASE p_kind
    WHEN 'movie' THEN target_table := 'movies';
    WHEN 'episode' THEN target_table := 'tv_show_episodes';
    WHEN 'movie_id' THEN target_table := 'movies'; rating_column := 'movie_id';
    WHEN 'tv_show_id' THEN target_table := 'tv_shows'; rating_column := 'tv_show_id';
    WHEN 'season_id' THEN target_table := 'tv_show_seasons'; rating_column := 'season_id';
    WHEN 'episode_id' THEN target_table := 'tv_show_episodes'; rating_column := 'episode_id';
    ELSE RAISE EXCEPTION 'invalid edit kind' USING ERRCODE = '22023';
  END CASE;

  IF rating_column IS NULL THEN
    IF p_watched IS NULL OR p_when IS NULL OR p_when NOT IN ('now', 'at', 'unknown', 'release')
       OR (p_when = 'at') <> (p_at IS NOT NULL) OR p_at > now() + interval '1 day' OR p_rating IS NOT NULL THEN
      RAISE EXCEPTION 'invalid watch edit' USING ERRCODE = '22023';
    END IF;
    revision_column := 'watched_edited_at';
  ELSE
    IF cardinality(p_ids) <> 1 OR p_watched IS NOT NULL OR p_when IS NOT NULL OR p_at IS NOT NULL
       OR (p_rating IS NOT NULL AND (p_rating NOT BETWEEN 0.5 AND 10 OR mod(p_rating, 0.5) <> 0)) THEN
      RAISE EXCEPTION 'invalid rating edit' USING ERRCODE = '22023';
    END IF;
    revision_column := 'rating_edited_at';
    -- Imports and older clients write the score first, then its target in the trigger.
    -- Take locks in that order, including when the score has already been deleted.
    LOCK TABLE public.watchlist_ratings IN SHARE ROW EXCLUSIVE MODE;
  END IF;

  -- Identifiers are from the closed mapping above. Values remain parameters.
  EXECUTE format(
    'SELECT array_agg(id) FROM (SELECT id FROM public.%I WHERE id = ANY($1)
       AND (%I IS NULL OR %I < $2) ORDER BY id FOR UPDATE) rows',
    target_table, revision_column, revision_column
  ) INTO eligible USING p_ids, p_edited_at;
  IF eligible IS NULL THEN RETURN 0; END IF;

  IF rating_column IS NULL THEN
    PERFORM public.set_watched(p_kind, eligible, p_watched, p_when, p_at);
    -- A queued unwatch followed by a rewatch can leave the same flag with a new date.
    EXECUTE format('UPDATE public.%I SET watched_at = CASE
      WHEN NOT $2 OR release_date > CURRENT_DATE OR $3 = ''unknown'' THEN NULL
      WHEN $3 = ''release'' THEN (release_date + time ''12:00'') AT TIME ZONE ''UTC''
      WHEN $3 = ''at'' THEN $4 ELSE $5 END WHERE id = ANY($1)', target_table)
      USING eligible, p_watched, p_when, p_at, p_edited_at;
  ELSIF p_rating IS NULL THEN
    EXECUTE format('DELETE FROM public.watchlist_ratings WHERE %I = $1', rating_column) USING eligible[1];
  ELSE
    EXECUTE format('INSERT INTO public.watchlist_ratings (%I, rating, rated_at, updated_at) VALUES ($1, $2, $3, $3)
      ON CONFLICT (%I) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at',
      rating_column, rating_column) USING eligible[1], p_rating, p_edited_at;
  END IF;

  -- Replace the trigger's server timestamp with the original edit time in this same transaction.
  EXECUTE format('UPDATE public.%I SET %I = $1 WHERE id = ANY($2)', target_table, revision_column)
    USING p_edited_at, eligible;
  RETURN cardinality(eligible);
END;
$$;

REVOKE ALL ON FUNCTION public.replay_watchlist_edit(uuid, text, integer[], timestamptz, boolean, text, timestamptz, numeric)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.replay_watchlist_edit(uuid, text, integer[], timestamptz, boolean, text, timestamptz, numeric)
  TO authenticated;
