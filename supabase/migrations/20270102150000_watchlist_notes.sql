-- A private line on a title. Mirrors supabase/schemas/20_watchlist.sql.

BEGIN;

CREATE TABLE "public"."watchlist_notes" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Each UNIQUE is also the index for its foreign key.
    "movie_id" integer UNIQUE REFERENCES "public"."movies"("id") ON DELETE CASCADE,
    "tv_show_id" integer UNIQUE REFERENCES "public"."tv_shows"("id") ON DELETE CASCADE,
    -- The form stops at 140; 500 leaves room for two joined ones.
    "note" "text" NOT NULL,
    "updated_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    CONSTRAINT "watchlist_notes_one_target" CHECK (num_nonnulls("movie_id", "tv_show_id") = 1),
    CONSTRAINT "watchlist_notes_note_check" CHECK (char_length(btrim("note")) BETWEEN 1 AND 500
        AND strpos("note", chr(10)) = 0 AND strpos("note", chr(13)) = 0)
);

ALTER TABLE "public"."watchlist_notes" OWNER TO "postgres";

ALTER TABLE "public"."watchlist_notes" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."watchlist_notes"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."watchlist_notes" FROM "anon";
REVOKE ALL ON TABLE "public"."watchlist_notes" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."watchlist_notes" TO "authenticated";
GRANT ALL ON TABLE "public"."watchlist_notes" TO "service_role";

COMMENT ON TABLE "public"."watchlist_notes" IS
    'One private line about a film or a series. Admin only.';

-- As before, but the joined show's note is kept: that show is deleted here.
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
    -- Its note stays with this title, also if the two are parted.
    INSERT INTO public.watchlist_notes AS kept (tv_show_id, note)
    SELECT p_id, n.note FROM public.watchlist_notes n WHERE n.tv_show_id = v_other.id
    ON CONFLICT (tv_show_id) DO UPDATE SET note = left(kept.note || ' · ' || excluded.note, 500), updated_at = now();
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

COMMIT;
