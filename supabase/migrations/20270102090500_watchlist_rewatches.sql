-- Rewatches. Mirrors supabase/schemas/20_watchlist.sql.

BEGIN;

CREATE TABLE "public"."watchlist_rewatches" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "movie_id" integer REFERENCES "public"."movies"("id") ON DELETE CASCADE,
    "tv_show_id" integer REFERENCES "public"."tv_shows"("id") ON DELETE CASCADE,
    -- A number, not a key to tv_show_seasons, so pruning seasons loses nothing.
    -- NULL with a show means the whole series.
    "season_number" integer,
    "watched_on" "date" NOT NULL,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    CONSTRAINT "watchlist_rewatches_one_target" CHECK (num_nonnulls("movie_id", "tv_show_id") = 1),
    CONSTRAINT "watchlist_rewatches_season_check" CHECK ("season_number" IS NULL OR ("season_number" >= 0 AND "tv_show_id" IS NOT NULL)),
    -- Also the index for movie_id.
    CONSTRAINT "watchlist_rewatches_once_a_day" UNIQUE NULLS NOT DISTINCT ("movie_id", "tv_show_id", "season_number", "watched_on")
);

ALTER TABLE "public"."watchlist_rewatches" OWNER TO "postgres";

CREATE INDEX "watchlist_rewatches_tv_show_id_idx" ON "public"."watchlist_rewatches" ("tv_show_id");

ALTER TABLE "public"."watchlist_rewatches" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."watchlist_rewatches"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."watchlist_rewatches" FROM "anon";
REVOKE ALL ON TABLE "public"."watchlist_rewatches" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."watchlist_rewatches" TO "authenticated";
GRANT ALL ON TABLE "public"."watchlist_rewatches" TO "service_role";

COMMENT ON TABLE "public"."watchlist_rewatches" IS
    'Each time a film, a series or a season was watched again. The first watch stays on movies and tv_show_episodes. Admin only.';

-- A season keeps its rewatches when its show is joined to another, or parted from it, and is numbered again. Those
-- of the whole show become the season's, as the season is then only part of a show: a first season's all of them,
-- so that none is lost with a show that is joined, and a later one's only from the day it had been watched itself.
CREATE FUNCTION "public"."move_season_rewatches"() RETURNS "trigger"
    LANGUAGE "plpgsql" SET "search_path" TO ''
    AS $$
BEGIN
    INSERT INTO public.watchlist_rewatches (tv_show_id, season_number, watched_on, created_at)
    SELECT NEW.tv_show_id, NEW.season_number, r.watched_on, min(r.created_at)
    FROM public.watchlist_rewatches r
    WHERE r.tv_show_id = OLD.tv_show_id AND (r.season_number = OLD.season_number OR (r.season_number IS NULL AND (OLD.season_number = 1
        OR (OLD.season_number > 1 AND r.watched_on >= (SELECT max(e.watched_at)::date FROM public.tv_show_episodes e WHERE e.season_id = NEW.id)))))
    GROUP BY r.watched_on
    ON CONFLICT DO NOTHING;
    DELETE FROM public.watchlist_rewatches r WHERE r.tv_show_id = OLD.tv_show_id AND r.season_number = OLD.season_number;
    RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."move_season_rewatches"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."move_season_rewatches"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."move_season_rewatches"() TO "service_role";

CREATE TRIGGER "tr_move_season_rewatches" AFTER UPDATE OF "tv_show_id" ON "public"."tv_show_seasons"
    FOR EACH ROW WHEN (OLD."tv_show_id" IS DISTINCT FROM NEW."tv_show_id")
    EXECUTE FUNCTION "public"."move_season_rewatches"();

COMMIT;
