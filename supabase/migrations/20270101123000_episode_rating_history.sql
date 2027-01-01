-- Keep the previous identity and its score together, separate from personal ratings.
CREATE TABLE public.episode_rating_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    episode_id integer NOT NULL REFERENCES public.tv_show_episodes(id) ON DELETE CASCADE,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    old_imdb_id text,
    new_imdb_id text,
    old_rating numeric(3,1),
    new_rating numeric(3,1)
);
ALTER TABLE public.episode_rating_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SEQUENCE public.episode_rating_history_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.episode_rating_history FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.episode_rating_history TO authenticated;
GRANT SELECT, INSERT ON TABLE public.episode_rating_history TO service_role;
CREATE POLICY "Admin reads episode rating history" ON public.episode_rating_history
    FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
CREATE INDEX episode_rating_history_episode_idx ON public.episode_rating_history (episode_id, id);
CREATE INDEX episode_rating_history_recent_idx ON public.episode_rating_history (changed_at DESC, id DESC);

-- Only the trigger can record an owner's edits. No browser has INSERT privileges.
CREATE OR REPLACE FUNCTION public.log_episode_rating_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.episode_rating_history (episode_id, old_imdb_id, new_imdb_id, old_rating, new_rating)
    VALUES (NEW.id, OLD.imdb_id, NEW.imdb_id, OLD.imdb_rating, NEW.imdb_rating);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.log_episode_rating_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER log_episode_rating_change AFTER UPDATE OF imdb_id, imdb_rating ON public.tv_show_episodes
    FOR EACH ROW WHEN (OLD.imdb_id IS DISTINCT FROM NEW.imdb_id OR OLD.imdb_rating IS DISTINCT FROM NEW.imdb_rating)
    EXECUTE FUNCTION public.log_episode_rating_change();

-- Updates existing episode IMDb ids/ratings for one season and stamps
-- scores_checked_at in one round trip without ever inserting ghost episodes.
CREATE OR REPLACE FUNCTION "public"."set_season_omdb_scores"(
    p_season_id integer,
    p_checked_at timestamp with time zone,
    p_episodes jsonb
)
    RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_show_id integer;
  v_updated integer;
BEGIN
  IF jsonb_typeof(p_episodes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid season patch' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_episodes) > 0 THEN
    -- Serialize sibling claims across concurrent season workers for this show.
    SELECT t.id INTO v_show_id
    FROM public.tv_shows t JOIN public.tv_show_seasons s ON s.tv_show_id = t.id
    WHERE s.id = p_season_id FOR NO KEY UPDATE OF t;

    WITH proposals AS (
      SELECT x.*, count(*) OVER (PARTITION BY x.episode_number) AS positions,
             count(*) OVER (PARTITION BY x.imdb_id) AS claims
      FROM jsonb_array_elements(p_episodes) AS patch
      CROSS JOIN LATERAL jsonb_to_record(patch) AS x(
        episode_number integer, imdb_id text, imdb_rating numeric(3,1),
        previous_id text, previous_rating numeric(3,1)
      )
      WHERE patch ?& ARRAY['previous_id','previous_rating','imdb_id','imdb_rating']
    )
    UPDATE public.tv_show_episodes e
    SET imdb_id = COALESCE(x.imdb_id, e.imdb_id),
        imdb_rating = CASE WHEN x.imdb_id IS NOT NULL AND x.imdb_id IS DISTINCT FROM e.imdb_id
                           THEN x.imdb_rating ELSE COALESCE(x.imdb_rating, e.imdb_rating) END
    FROM proposals x
    WHERE e.season_id = p_season_id AND e.episode_number = x.episode_number
      AND e.imdb_id IS NOT DISTINCT FROM x.previous_id
      AND e.imdb_rating IS NOT DISTINCT FROM x.previous_rating
      AND x.positions = 1 AND (x.imdb_id IS NULL OR x.claims = 1)
      AND v_show_id IS NOT NULL
      AND NOT EXISTS (
        SELECT FROM public.tv_show_episodes sibling
        JOIN public.tv_show_seasons s ON s.id = sibling.season_id
        WHERE s.tv_show_id = v_show_id AND sibling.id <> e.id
          AND sibling.imdb_id = COALESCE(x.imdb_id, e.imdb_id)
      );
    -- A stale snapshot or conflicting identity invalidates the whole season.
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> jsonb_array_length(p_episodes) THEN
      RAISE EXCEPTION 'Episode snapshot conflict' USING ERRCODE = '40001';
    END IF;
  END IF;

  UPDATE public.tv_show_seasons
  SET scores_checked_at = p_checked_at
  WHERE id = p_season_id;
END;
$$;

ALTER FUNCTION "public"."set_season_omdb_scores"(integer, timestamp with time zone, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_season_omdb_scores"(integer, timestamp with time zone, jsonb) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_season_omdb_scores"(integer, timestamp with time zone, jsonb) TO "service_role";

-- Run only when an owner opens episode details. Keep the regular Dev poll small.
CREATE OR REPLACE FUNCTION public.get_episode_rating_audit() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' SET timezone = 'UTC'
AS $$
BEGIN
  IF (SELECT public.is_admin()) IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH identities AS (
      SELECT t.id AS show_id, e.imdb_id,
             count(*) FILTER (WHERE e.release_date <= current_date AND s.season_number > 0) AS n,
             -- Even a future sibling makes a direct miss ambiguous.
             count(*) = 1 AND bool_and(e.imdb_rating IS NULL AND e.imdb_checked_at >= e.release_date) AS missed
      FROM public.tv_show_episodes e
      JOIN public.tv_show_seasons s ON s.id = e.season_id
      JOIN public.tv_shows t ON t.id = s.tv_show_id
      WHERE e.imdb_id IS NOT NULL AND t.library_state NOT IN ('hidden', 'stopped') AND t.imdb_id IS NOT NULL
      GROUP BY t.id, e.imdb_id
    ), coverage AS (
      SELECT count(*) FILTER (WHERE n > 1) AS groups,
             coalesce(sum(n) FILTER (WHERE n > 1), 0) AS episodes,
             count(DISTINCT show_id) FILTER (WHERE n > 1) AS shows,
             count(*) FILTER (WHERE n = 1 AND missed) AS unavailable
      FROM identities
    ), changes AS (
      SELECT count(*) FILTER (WHERE old_rating IS NULL AND new_rating IS NOT NULL) AS added,
             count(*) FILTER (WHERE old_rating IS NOT NULL AND new_rating IS NOT NULL
                                  AND old_rating <> new_rating) AS changed,
             count(*) FILTER (WHERE old_rating IS NOT NULL AND new_rating IS NULL) AS cleared,
             count(*) FILTER (WHERE old_imdb_id <> new_imdb_id) AS rematched,
             count(*) FILTER (WHERE old_rating IS NULL AND new_rating IS NOT NULL AND EXISTS (
               SELECT FROM public.episode_rating_history earlier
               WHERE earlier.episode_id = h.episode_id AND earlier.id < h.id
                 AND earlier.old_rating IS NOT NULL AND earlier.new_rating IS NULL
             )) AS recovered
      FROM public.episode_rating_history h WHERE h.changed_at >= now() - interval '24 hours'
    ), recent AS (
      SELECT t.title AS show_title, s.season_number, e.episode_number, h.changed_at,
             h.old_imdb_id, h.new_imdb_id, h.old_rating, h.new_rating, h.id
      FROM public.episode_rating_history h
      JOIN public.tv_show_episodes e ON e.id = h.episode_id
      JOIN public.tv_show_seasons s ON s.id = e.season_id
      JOIN public.tv_shows t ON t.id = s.tv_show_id
      ORDER BY h.changed_at DESC, h.id DESC LIMIT 20
    )
    SELECT to_jsonb(c) || to_jsonb(d) || jsonb_build_object('recent', coalesce((
      SELECT jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.changed_at DESC, r.id DESC) FROM recent r
    ), '[]'::jsonb))
    FROM coverage c CROSS JOIN changes d
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_episode_rating_audit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_episode_rating_audit() TO authenticated;
