-- Watchlist performance: missing indexes on hot filters/sorts, column-scoped
-- watchlist_events triggers, and statement-level season watched aggregation.

-- 1. Missing B-tree, partial, and GIN indexes
CREATE INDEX IF NOT EXISTS "movies_title_id_idx" ON "public"."movies" USING "btree" ("title", "id");
CREATE INDEX IF NOT EXISTS "movies_tmdb_id_idx" ON "public"."movies" USING "btree" ("tmdb_id") WHERE ("tmdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_imdb_id_idx" ON "public"."movies" USING "btree" ("imdb_id") WHERE ("imdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_release_date_idx" ON "public"."movies" USING "btree" ("release_date");
CREATE INDEX IF NOT EXISTS "movies_watched_at_idx" ON "public"."movies" USING "btree" ("watched_at" DESC) WHERE ("watched_at" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_directors_gin_idx" ON "public"."movies" USING "gin" ("directors");
CREATE INDEX IF NOT EXISTS "movies_top_cast_gin_idx" ON "public"."movies" USING "gin" ("top_cast");

CREATE INDEX IF NOT EXISTS "tv_shows_imdb_id_idx" ON "public"."tv_shows" USING "btree" ("imdb_id") WHERE ("imdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "tv_shows_creators_gin_idx" ON "public"."tv_shows" USING "gin" ("creators");
CREATE INDEX IF NOT EXISTS "tv_shows_top_cast_gin_idx" ON "public"."tv_shows" USING "gin" ("top_cast");

CREATE INDEX IF NOT EXISTS "tv_show_seasons_created_at_id_idx" ON "public"."tv_show_seasons" USING "btree" ("created_at" DESC, "id" DESC);
CREATE INDEX IF NOT EXISTS "sync_log_synced_at_idx" ON "public"."sync_log" USING "btree" ("synced_at" DESC);

CREATE INDEX IF NOT EXISTS "tv_show_episodes_release_date_idx" ON "public"."tv_show_episodes" USING "btree" ("release_date");
CREATE INDEX IF NOT EXISTS "tv_show_episodes_watched_at_idx" ON "public"."tv_show_episodes" USING "btree" ("watched_at" DESC) WHERE ("watched_at" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "tv_show_episodes_watched_undated_idx" ON "public"."tv_show_episodes" USING "btree" ("id") WHERE ("watched" AND "watched_at" IS NULL);

-- 2. Only fire log_watchlist_event() when platform/status columns are updated
DROP TRIGGER IF EXISTS "tr_log_tv_show_watchlist_event" ON "public"."tv_shows";
CREATE TRIGGER "tr_log_tv_show_watchlist_event"
  AFTER UPDATE OF "platform", "status" ON "public"."tv_shows"
  FOR EACH ROW EXECUTE FUNCTION "public"."log_watchlist_event"();

DROP TRIGGER IF EXISTS "tr_log_movie_watchlist_event" ON "public"."movies";
CREATE TRIGGER "tr_log_movie_watchlist_event"
  AFTER UPDATE OF "platform" ON "public"."movies"
  FOR EACH ROW EXECUTE FUNCTION "public"."log_watchlist_event"();

-- 3. Statement-level season watched trigger (once per affected season per batch)
DROP TRIGGER IF EXISTS "tr_update_season_watched" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_insert" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_update" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_delete" ON "public"."tv_show_episodes";

CREATE OR REPLACE FUNCTION "public"."update_season_watched_status"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (SELECT DISTINCT season_id FROM new_rows WHERE season_id IS NOT NULL) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (SELECT DISTINCT season_id FROM old_rows WHERE season_id IS NOT NULL) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (
        SELECT DISTINCT season_id FROM (
          SELECT n.season_id
          FROM new_rows n
          JOIN old_rows o ON o.id = n.id
          WHERE n.watched IS DISTINCT FROM o.watched
             OR n.season_id IS DISTINCT FROM o.season_id
          UNION
          SELECT o.season_id
          FROM new_rows n
          JOIN old_rows o ON o.id = n.id
          WHERE n.season_id IS DISTINCT FROM o.season_id
        ) changed
        WHERE season_id IS NOT NULL
      ) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER "tr_update_season_watched_insert"
  AFTER INSERT ON "public"."tv_show_episodes"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."update_season_watched_status"();

CREATE TRIGGER "tr_update_season_watched_update"
  AFTER UPDATE ON "public"."tv_show_episodes"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."update_season_watched_status"();

CREATE TRIGGER "tr_update_season_watched_delete"
  AFTER DELETE ON "public"."tv_show_episodes"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."update_season_watched_status"();
