-- A later season that TMDB lists as a show of its own joins the first title
-- (WAT-F20). Apply before deploying watchlist-cron-sync and before the site:
-- both read tv_shows.joined_shows.
BEGIN;

ALTER TABLE "public"."tv_shows"
    ADD COLUMN "joined_shows" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    ADD CONSTRAINT "tv_shows_joined_shows_check" CHECK (jsonb_typeof("joined_shows") = 'array' AND jsonb_array_length("joined_shows") <= 10);

COMMENT ON COLUMN "public"."tv_shows"."joined_shows" IS
    'TMDB shows joined to this title as its later seasons, in season order: [{tmdb_id, title, first_season, was?}]. Season numbers from first_season up to the next entry come from that show; was holds what the show had as a title of its own. Written by join_tv_show and part_tv_show; read by watchlist-cron-sync.';

-- Same view with joined_shows added at the end. Its grants are kept.
CREATE OR REPLACE VIEW "public"."watchlist_tv_library" WITH (security_invoker = true) AS
WITH episodes AS (
    SELECT season_id, count(*) AS episode_count,
           array_agg(id) AS ids,
           array_agg(episode_number) AS numbers,
           array_agg(watched) AS watched,
           array_agg(watched_at) AS watched_at,
           array_agg(runtime) AS runtimes,
           array_agg(release_date) AS dates
    -- Sort once for all six arrays before grouping each season.
    FROM (
        SELECT season_id, id, episode_number, watched, watched_at, runtime, release_date
        FROM public.tv_show_episodes
        ORDER BY season_id, episode_number, id
    ) AS ordered
    GROUP BY season_id
), seasons AS (
    SELECT s.tv_show_id,
           json_agg(json_build_array(
               s.id, s.season_number, s.release_date, s.watched, coalesce(e.episode_count, 0),
               coalesce(e.ids, '{}'), coalesce(e.numbers, '{}'), coalesce(e.watched, '{}'),
               coalesce(e.watched_at, '{}'), coalesce(e.runtimes, '{}'), coalesce(e.dates, '{}')
           ) ORDER BY s.season_number, s.id) AS packed_seasons
    FROM public.tv_show_seasons s
    LEFT JOIN episodes e ON e.season_id = s.id
    GROUP BY s.tv_show_id
)
SELECT t.id, t.title, t.announced, t.platform, t.platforms, t.watch_links, t.genre,
       t.genre_ids, t.original_language, t.origin_country, t.status, t.poster,
       t.release_date, t.tmdb_id, t.library_state, t.franchise, t.imdb_id,
       t.imdb_rating, t.imdb_votes, t.rt_score, t.metascore, t.tmdb_rating,
       t.tmdb_votes, t.rt_id, t.metacritic_id, t.additional_franchises,
       t.last_activity_at, coalesce(s.packed_seasons, '[]'::json) AS packed_seasons,
       t.joined_shows
FROM public.tv_shows t
LEFT JOIN seasons s ON s.tv_show_id = t.id;

-- A later season that TMDB lists as a show of its own is joined to the first
-- one here: its seasons become this title's next seasons, and joined_shows
-- remembers which season numbers are its. watchlist-cron-sync then fills them
-- from that show. Season and episode rows are moved, never copied, so ticks,
-- watch dates and scores go with them both ways.
CREATE OR REPLACE FUNCTION "public"."join_tv_show"(p_id integer, p_tmdb_id integer, p_title text)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_show public.tv_shows%ROWTYPE;
  v_other public.tv_shows%ROWTYPE;
  v_title text := pg_catalog.btrim(p_title);
  v_first integer;
  v_season integer;
  v_was jsonb;
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR p_tmdb_id IS NULL OR p_tmdb_id <= 0
     OR v_title IS NULL OR pg_catalog.char_length(v_title) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Invalid show to join' USING ERRCODE = '22023';
  END IF;

  -- Both rows at once and in id order, so two joins cannot deadlock.
  PERFORM 1 FROM public.tv_shows t WHERE t.id = p_id OR t.tmdb_id = p_tmdb_id ORDER BY t.id FOR UPDATE;
  SELECT * INTO v_show FROM public.tv_shows t WHERE t.id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Title not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_show.tmdb_id IS NULL OR v_show.tmdb_id = p_tmdb_id
     OR EXISTS (
       SELECT 1 FROM public.tv_shows t
       WHERE t.joined_shows @> pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('tmdb_id', p_tmdb_id))
     ) THEN
    RAISE EXCEPTION 'This show cannot be joined' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_other FROM public.tv_shows t WHERE t.tmdb_id = p_tmdb_id ORDER BY t.id LIMIT 1;
  -- A show with parts, or split by an episode group, would lose how it is put
  -- together, and only one of two copies could move.
  IF v_other.id IS NOT NULL
     AND (v_other.joined_shows <> '[]'::jsonb OR COALESCE(v_other.tmdb_episode_group_id, 'none') <> 'none'
       OR EXISTS (SELECT 1 FROM public.tv_shows t WHERE t.tmdb_id = p_tmdb_id AND t.id <> v_other.id)) THEN
    RAISE EXCEPTION 'This show cannot be joined' USING ERRCODE = '22023';
  END IF;

  SELECT max(s.season_number) + 1 INTO v_first FROM public.tv_show_seasons s WHERE s.tv_show_id = p_id;
  -- How many seasons this title, or the last show joined to it, takes is not
  -- known until they arrive.
  IF v_first IS NULL OR v_first <= (v_show.joined_shows -> -1 ->> 'first_season')::integer THEN
    RAISE EXCEPTION 'Earlier seasons have not arrived yet' USING ERRCODE = '22023';
  END IF;

  IF v_other.id IS NOT NULL THEN
    -- What only the title itself holds, to come back if the two are parted.
    v_was := pg_catalog.jsonb_build_object(
      'library_state', v_other.library_state, 'into_state', v_show.library_state,
      'last_activity_at', v_other.last_activity_at, 'pinned', v_other.pinned,
      'franchise', v_other.franchise, 'additional_franchises', v_other.additional_franchises,
      'status', v_other.status, 'tmdb_status', v_other.tmdb_status,
      'platform', v_other.platform, 'platforms', v_other.platforms,
      'schedule', (
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'day_of_week', w.day_of_week, 'scheduled_date', w.scheduled_date, 'schedule_mode', w.schedule_mode))
        FROM public.weekly_schedule w WHERE w.tv_show_id = v_other.id
      ));
    UPDATE public.tv_show_seasons s
    SET tv_show_id = p_id, season_number = s.season_number + v_first - 1
    WHERE s.tv_show_id = v_other.id;
    -- The score of a show of one season becomes that season's, so there is one
    -- score to change. With nowhere to go it is kept in joined_shows.
    SELECT min(s.id) INTO v_season FROM public.tv_show_seasons s
    WHERE s.tv_show_id = p_id AND s.season_number >= v_first
    HAVING count(*) = 1;
    UPDATE public.watchlist_ratings r SET tv_show_id = NULL, season_id = v_season
    WHERE r.tv_show_id = v_other.id AND v_season IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.watchlist_ratings own WHERE own.season_id = v_season);
    IF FOUND THEN
      v_was := v_was || '{"score_on_season": true}'::jsonb;
    ELSE
      SELECT v_was || pg_catalog.jsonb_build_object('rating', r.rating, 'rated_at', r.rated_at) INTO v_was
      FROM (SELECT 1) AS one LEFT JOIN public.watchlist_ratings r ON r.tv_show_id = v_other.id;
    END IF;
    UPDATE public.weekly_schedule w SET tv_show_id = p_id
    WHERE w.tv_show_id = v_other.id
      AND NOT EXISTS (SELECT 1 FROM public.weekly_schedule own WHERE own.tv_show_id = p_id);
    IF FOUND THEN
      v_was := v_was || '{"schedule_moved": true}'::jsonb;
    END IF;
    DELETE FROM public.tv_shows t WHERE t.id = v_other.id;
  END IF;

  UPDATE public.tv_shows t
  SET joined_shows = t.joined_shows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'tmdb_id', p_tmdb_id,
    'title', COALESCE(v_other.title, v_title),
    'first_season', v_first,
    'was', v_was
  ))),
    last_activity_at = GREATEST(t.last_activity_at, v_other.last_activity_at)
  WHERE t.id = p_id;
END;
$$;

ALTER FUNCTION "public"."join_tv_show"(integer, integer, text) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."join_tv_show"(integer, integer, text) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."join_tv_show"(integer, integer, text) TO "authenticated";

-- Undoes join_tv_show. The other show becomes a title again when it was one
-- before (joined_shows keeps what it had), or when something in it has been watched or scored since; its new id
-- is returned. Otherwise its seasons hold nothing of the owner's and go.
CREATE OR REPLACE FUNCTION "public"."part_tv_show"(p_id integer, p_tmdb_id integer)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_show public.tv_shows%ROWTYPE;
  v_part jsonb;
  v_first integer;
  v_next integer;
  v_seasons integer[];
  v_was jsonb;
  v_new integer;
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_show FROM public.tv_shows t WHERE t.id = p_id FOR UPDATE;
  SELECT part INTO v_part FROM pg_catalog.jsonb_array_elements(v_show.joined_shows) AS part
  WHERE (part ->> 'tmdb_id')::integer = p_tmdb_id;
  IF v_part IS NULL THEN
    RAISE EXCEPTION 'Joined show not found' USING ERRCODE = 'P0002';
  END IF;
  v_first := (v_part ->> 'first_season')::integer;
  SELECT min((part ->> 'first_season')::integer) INTO v_next
  FROM pg_catalog.jsonb_array_elements(v_show.joined_shows) AS part
  WHERE (part ->> 'first_season')::integer > v_first;
  SELECT COALESCE(pg_catalog.array_agg(s.id), ARRAY[]::integer[]) INTO v_seasons
  FROM public.tv_show_seasons s
  WHERE s.tv_show_id = p_id AND s.season_number >= v_first
    AND (v_next IS NULL OR s.season_number < v_next);

  -- Held still, as prune_unowned_tv_seasons does, so nothing is ticked or
  -- scored between the look below and the delete.
  PERFORM 1 FROM public.tv_show_episodes e WHERE e.season_id = ANY (v_seasons) ORDER BY e.id FOR UPDATE;
  PERFORM 1 FROM public.tv_show_seasons s WHERE s.id = ANY (v_seasons) ORDER BY s.id FOR UPDATE;
  v_was := v_part -> 'was';

  IF v_was IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.tv_show_episodes e WHERE e.season_id = ANY (v_seasons) AND e.watched)
     OR EXISTS (
       SELECT 1 FROM public.watchlist_ratings r
       LEFT JOIN public.tv_show_episodes e ON e.id = r.episode_id
       WHERE COALESCE(r.season_id, e.season_id) = ANY (v_seasons)
     ) THEN
    INSERT INTO public.tv_shows (title, platform, tmdb_id, library_state, pinned, franchise, additional_franchises, status, tmdb_status, platforms)
    VALUES (
      -- Services and status as they were, or the title's: the sync that follows
      -- would report a change to News from anything else.
      v_part ->> 'title', COALESCE(v_was ->> 'platform', v_show.platform), p_tmdb_id,
      -- Hidden or stopped since the join, it stays so.
      CASE WHEN v_show.library_state IN ('hidden', 'stopped') AND v_show.library_state IS DISTINCT FROM v_was ->> 'into_state'
          THEN v_show.library_state
        ELSE COALESCE(v_was ->> 'library_state', v_show.library_state) END,
      COALESCE((v_was ->> 'pinned')::boolean, false),
      v_was ->> 'franchise',
      ARRAY(SELECT pg_catalog.jsonb_array_elements_text(v_was -> 'additional_franchises')),
      COALESCE(v_was ->> 'status', v_show.status), v_was ->> 'tmdb_status',
      CASE WHEN v_was IS NULL THEN v_show.platforms
        WHEN v_was ? 'platforms' THEN ARRAY(SELECT pg_catalog.jsonb_array_elements_text(v_was -> 'platforms')) END
    )
    RETURNING id INTO v_new;
    UPDATE public.tv_show_seasons s
    SET tv_show_id = v_new, season_number = s.season_number - v_first + 1
    WHERE s.id = ANY (v_seasons);
    -- Adding the row dated it today, which would put an old show first in Discover.
    UPDATE public.tv_shows t SET last_activity_at = GREATEST((v_was ->> 'last_activity_at')::timestamptz,
      (SELECT max(e.watched_at) FROM public.tv_show_episodes e WHERE e.season_id = ANY (v_seasons)))
    WHERE t.id = v_new AND v_was IS NOT NULL;
    -- As it stands now: changed or cleared since the join, it stays so.
    UPDATE public.watchlist_ratings r SET season_id = NULL, tv_show_id = v_new
    FROM public.tv_show_seasons s
    WHERE (v_was ->> 'score_on_season')::boolean AND s.tv_show_id = v_new AND s.season_number = 1 AND r.season_id = s.id;
    INSERT INTO public.watchlist_ratings (tv_show_id, rating, rated_at)
    SELECT v_new, (v_was ->> 'rating')::numeric, (v_was ->> 'rated_at')::timestamptz
    WHERE v_was ->> 'rating' IS NOT NULL;
    INSERT INTO public.weekly_schedule (tv_show_id, day_of_week, scheduled_date, schedule_mode)
    SELECT v_new, plan ->> 'day_of_week', (plan ->> 'scheduled_date')::date, plan ->> 'schedule_mode'
    FROM pg_catalog.jsonb_array_elements(v_was -> 'schedule') AS plan;
    IF (v_was ->> 'schedule_moved')::boolean THEN
      DELETE FROM public.weekly_schedule moved USING public.weekly_schedule back
      WHERE moved.tv_show_id = p_id AND back.tv_show_id = v_new AND moved.day_of_week = back.day_of_week
        AND moved.scheduled_date IS NOT DISTINCT FROM back.scheduled_date AND moved.schedule_mode = back.schedule_mode;
    END IF;
  ELSE
    DELETE FROM public.tv_show_seasons s WHERE s.id = ANY (v_seasons);
  END IF;

  UPDATE public.tv_shows t
  SET joined_shows = COALESCE((
    SELECT pg_catalog.jsonb_agg(part ORDER BY place)
    FROM pg_catalog.jsonb_array_elements(t.joined_shows) WITH ORDINALITY AS parts(part, place)
    WHERE (part ->> 'tmdb_id')::integer <> p_tmdb_id
  ), '[]'::jsonb)
  WHERE t.id = p_id;
  RETURN v_new;
END;
$$;

ALTER FUNCTION "public"."part_tv_show"(integer, integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."part_tv_show"(integer, integer) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."part_tv_show"(integer, integer) TO "authenticated";

COMMIT;
