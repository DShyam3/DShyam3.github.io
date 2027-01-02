CREATE OR REPLACE FUNCTION "public"."valid_watchlist_franchise_names"(p_names text[])
RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(p_names) AS candidate(name)
    WHERE candidate.name IS NULL
       OR candidate.name <> pg_catalog.btrim(candidate.name)
       OR pg_catalog.char_length(candidate.name) NOT BETWEEN 1 AND 80
  );
$$;

ALTER FUNCTION "public"."valid_watchlist_franchise_names"(text[]) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."valid_watchlist_franchise_names"(text[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."valid_watchlist_franchise_names"(text[]) TO "authenticated", "service_role";

CREATE TABLE IF NOT EXISTS "public"."favourites" (
    "id" integer NOT NULL,
    "title" "text" NOT NULL,
    "poster" "text",
    "media_type" "text" DEFAULT 'movie'::"text" NOT NULL,
    "tmdb_id" integer,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "category" "text" DEFAULT 'Hollywood'::"text",
    "original_language" "text",
    "origin_country" "text"[],
    "genre_ids" integer[],
    CONSTRAINT "favourites_media_type_check" CHECK (("media_type" = ANY (ARRAY['movie'::"text", 'tv'::"text"])))
);

ALTER TABLE "public"."favourites" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."favourites_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."favourites_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."favourites_id_seq" OWNED BY "public"."favourites"."id";

CREATE TABLE IF NOT EXISTS "public"."movies" (
    "rating_edited_at" timestamp with time zone,
    "watched_edited_at" timestamp with time zone,
    "announced" boolean NOT NULL DEFAULT false,
    "cinema_facts" jsonb CHECK (jsonb_typeof(cinema_facts) = 'object'),
    "id" integer NOT NULL,
    "title" "text" NOT NULL,
    "platform" "text",
    "platforms" "text"[],
    "watch_links" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "genre" "text",
    "release_year" integer,
    "poster" "text",
    "backdrop" "text",
    "overview" "text",
    "release_date" "date",
    "tmdb_id" integer,
    "original_language" "text",
    "origin_country" "text"[],
    "genre_ids" integer[],
    "runtime" integer,
    "pinned" boolean DEFAULT false NOT NULL,
    "trailer_key" "text",
    "directors" "text"[],
    "top_cast" "text"[],
    "watched" boolean DEFAULT false NOT NULL,
    "watched_at" timestamp with time zone,
    "library_state" "text" DEFAULT 'active'::"text" NOT NULL,
    "imdb_id" "text",
    "imdb_rating" numeric(3,1),
    "imdb_votes" integer,
    "rt_score" smallint,
    "metascore" smallint,
    "tmdb_rating" numeric(3,1),
    "tmdb_votes" integer,
    "scores_checked_at" timestamp with time zone,
    "collection_id" integer,
    "collection_name" "text",
    "franchise" "text",
    "additional_franchises" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "last_activity_at" timestamp with time zone,
    "rt_id" text,
    "metacritic_id" text,
    CONSTRAINT "movies_additional_franchises_check" CHECK (cardinality("additional_franchises") <= 20 AND char_length(array_to_string("additional_franchises", '')) <= 1600 AND array_position("additional_franchises", NULL) IS NULL),
    CONSTRAINT "movies_additional_franchise_names_check" CHECK ("public"."valid_watchlist_franchise_names"("additional_franchises")),
    CONSTRAINT "movies_imdb_id_check" CHECK ("imdb_id" ~ '^tt[0-9]{7,10}$'),
    CONSTRAINT "movies_imdb_rating_check" CHECK ("imdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "movies_imdb_votes_check" CHECK ("imdb_votes" >= 0),
    CONSTRAINT "movies_rt_score_check" CHECK ("rt_score" BETWEEN 0 AND 100),
    CONSTRAINT "movies_metascore_check" CHECK ("metascore" BETWEEN 0 AND 100),
    CONSTRAINT "movies_tmdb_rating_check" CHECK ("tmdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "movies_tmdb_votes_check" CHECK ("tmdb_votes" >= 0),
    CONSTRAINT "movies_rt_id_check" CHECK ("rt_id" ~ '^(m|tv)/[a-z0-9][a-z0-9_-]{0,149}$'),
    CONSTRAINT "movies_metacritic_id_check" CHECK ("metacritic_id" ~ '^(movie|tv)/[a-z0-9][a-z0-9_+!-]{0,149}$'),
    CONSTRAINT "movies_platforms_check" CHECK ("platforms" IS NULL OR (cardinality("platforms") <= 10 AND array_position("platforms", NULL) IS NULL)),
    CONSTRAINT "movies_watch_links_check" CHECK (jsonb_typeof("watch_links") = 'object')
);

ALTER TABLE "public"."movies" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."movies_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."movies_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."movies_id_seq" OWNED BY "public"."movies"."id";

CREATE TABLE IF NOT EXISTS "public"."sync_log" (
    "id" integer NOT NULL,
    "synced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sync_type" "text" DEFAULT 'manual'::"text" NOT NULL,
    "status" "text" DEFAULT 'success'::"text" NOT NULL,
    "items_synced" integer DEFAULT 0,
    "error_message" "text",
    "duration_ms" integer DEFAULT 0,
    "shard" smallint,
    "shard_count" smallint,
    CONSTRAINT "sync_log_shard_check" CHECK (
        ("shard" IS NULL AND "shard_count" IS NULL)
        OR (
            "shard" IS NOT NULL
            AND "shard_count" IS NOT NULL
            AND "shard_count" BETWEEN 1 AND 10
            AND "shard" >= 0
            AND "shard" < "shard_count"
        )
    )
);

ALTER TABLE "public"."sync_log" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."sync_log_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."sync_log_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."sync_log_id_seq" OWNED BY "public"."sync_log"."id";

CREATE TABLE IF NOT EXISTS "public"."tv_show_episodes" (
    "rating_edited_at" timestamp with time zone,
    "watched_edited_at" timestamp with time zone,
    "id" integer NOT NULL,
    "season_id" integer,
    "episode_number" integer NOT NULL,
    "release_date" "date",
    "watched" boolean DEFAULT false,
    "runtime" integer,
    "title" "text",
    "watched_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "imdb_id" "text",
    "imdb_rating" numeric(3,1),
    "tmdb_rating" numeric(3,1),
    "tmdb_votes" integer,
    CONSTRAINT "tv_show_episodes_imdb_id_check" CHECK ("imdb_id" ~ '^tt[0-9]{7,10}$'),
    CONSTRAINT "tv_show_episodes_imdb_rating_check" CHECK ("imdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "tv_show_episodes_tmdb_rating_check" CHECK ("tmdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "tv_show_episodes_tmdb_votes_check" CHECK ("tmdb_votes" >= 0)
);

ALTER TABLE "public"."tv_show_episodes" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."tv_show_episodes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."tv_show_episodes_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."tv_show_episodes_id_seq" OWNED BY "public"."tv_show_episodes"."id";

CREATE TABLE IF NOT EXISTS "public"."tv_show_seasons" (
    "rating_edited_at" timestamp with time zone,
    "id" integer NOT NULL,
    "tv_show_id" integer,
    "season_number" integer NOT NULL,
    "release_year" integer,
    "watched" boolean DEFAULT false,
    "release_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "trailer_key" "text",
    "trailer_checked_at" timestamp with time zone,
    "episodes_checked_at" timestamp with time zone,
    "scores_checked_at" timestamp with time zone
);

ALTER TABLE "public"."tv_show_seasons" OWNER TO "postgres";

CREATE SEQUENCE IF NOT EXISTS "public"."tv_show_seasons_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."tv_show_seasons_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."tv_show_seasons_id_seq" OWNED BY "public"."tv_show_seasons"."id";

CREATE TABLE IF NOT EXISTS "public"."tv_shows" (
    "rating_edited_at" timestamp with time zone,
    "announced" boolean NOT NULL DEFAULT false,
    "cinema_facts" jsonb CHECK (jsonb_typeof(cinema_facts) = 'object'),
    "id" integer NOT NULL,
    "title" "text" NOT NULL,
    "platform" "text" NOT NULL,
    "platforms" "text"[],
    "watch_links" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "genre" "text",
    "status" "text",
    "tmdb_status" "text",
    "poster" "text",
    "backdrop" "text",
    "overview" "text",
    "release_date" "date",
    "tmdb_id" integer,
    "original_language" "text",
    "origin_country" "text"[],
    "genre_ids" integer[],
    "pinned" boolean DEFAULT false NOT NULL,
    "trailer_key" "text",
    "creators" "text"[],
    "top_cast" "text"[],
    "library_state" "text" DEFAULT 'active'::"text" NOT NULL,
    "imdb_id" "text",
    "imdb_rating" numeric(3,1),
    "imdb_votes" integer,
    "rt_score" smallint,
    "metascore" smallint,
    "tmdb_rating" numeric(3,1),
    "tmdb_votes" integer,
    "scores_checked_at" timestamp with time zone,
    "franchise" "text",
    "additional_franchises" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "last_activity_at" timestamp with time zone,
    "rt_id" text,
    "metacritic_id" text,
    "tmdb_episode_group_id" "text",
    "joined_shows" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    CONSTRAINT "tv_shows_joined_shows_check" CHECK (jsonb_typeof("joined_shows") = 'array' AND jsonb_array_length("joined_shows") <= 10),
    CONSTRAINT "tv_shows_additional_franchises_check" CHECK (cardinality("additional_franchises") <= 20 AND char_length(array_to_string("additional_franchises", '')) <= 1600 AND array_position("additional_franchises", NULL) IS NULL),
    CONSTRAINT "tv_shows_additional_franchise_names_check" CHECK ("public"."valid_watchlist_franchise_names"("additional_franchises")),
    CONSTRAINT "tv_shows_imdb_id_check" CHECK ("imdb_id" ~ '^tt[0-9]{7,10}$'),
    CONSTRAINT "tv_shows_imdb_rating_check" CHECK ("imdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "tv_shows_imdb_votes_check" CHECK ("imdb_votes" >= 0),
    CONSTRAINT "tv_shows_rt_score_check" CHECK ("rt_score" BETWEEN 0 AND 100),
    CONSTRAINT "tv_shows_metascore_check" CHECK ("metascore" BETWEEN 0 AND 100),
    CONSTRAINT "tv_shows_tmdb_rating_check" CHECK ("tmdb_rating" BETWEEN 0 AND 10),
    CONSTRAINT "tv_shows_tmdb_votes_check" CHECK ("tmdb_votes" >= 0),
    CONSTRAINT "tv_shows_rt_id_check" CHECK ("rt_id" ~ '^(m|tv)/[a-z0-9][a-z0-9_-]{0,149}$'),
    CONSTRAINT "tv_shows_metacritic_id_check" CHECK ("metacritic_id" ~ '^(movie|tv)/[a-z0-9][a-z0-9_+!-]{0,149}$'),
    CONSTRAINT "tv_shows_platforms_check" CHECK ("platforms" IS NULL OR (cardinality("platforms") <= 10 AND array_position("platforms", NULL) IS NULL)),
    CONSTRAINT "tv_shows_watch_links_check" CHECK (jsonb_typeof("watch_links") = 'object'),
    CONSTRAINT "tv_shows_tmdb_episode_group_id_check" CHECK ("tmdb_episode_group_id" IS NULL OR "tmdb_episode_group_id" = 'none' OR "tmdb_episode_group_id" ~ '^[a-f0-9]{16,32}$')
);

ALTER TABLE "public"."tv_shows" OWNER TO "postgres";

COMMENT ON COLUMN "public"."movies"."platforms" IS
    'All matched UK streaming platforms from TMDB watch/providers in allowlist order. Null until synced; platform remains the primary display value.';

COMMENT ON COLUMN "public"."tv_shows"."platforms" IS
    'All matched UK streaming platforms from TMDB watch/providers in allowlist order. Null until synced; platform remains the primary display value.';

COMMENT ON COLUMN "public"."movies"."watch_links" IS
    'Map of tracked UK platform display names to verified https deep-link URLs (from TMDB homepage and Wikidata streaming IDs). Falls back to provider search URL when absent.';

COMMENT ON COLUMN "public"."tv_shows"."watch_links" IS
    'Map of tracked UK platform display names to verified https deep-link URLs (from TMDB homepage and Wikidata streaming IDs). Falls back to provider search URL when absent.';

COMMENT ON COLUMN "public"."movies"."franchise" IS
    'Optional custom franchise name assigned in the library (e.g. "Marvel Cinematic Universe"). Null means not assigned.';

COMMENT ON COLUMN "public"."tv_shows"."franchise" IS
    'Optional custom franchise name assigned in the library (e.g. "Taylor Sheridan Universe"). Null means not assigned.';

COMMENT ON COLUMN "public"."tv_shows"."tmdb_episode_group_id" IS
    'Optional TMDB episode group id used instead of default TMDB seasons (e.g. anime whose seasons are merged into S1). Set to ''none'' to force default TMDB seasons.';

COMMENT ON COLUMN "public"."movies"."additional_franchises" IS
    'Extra owner-chosen Library Franchise groups, alongside the primary franchise.';

COMMENT ON COLUMN "public"."tv_shows"."additional_franchises" IS
    'Extra owner-chosen Library Franchise groups, alongside the primary franchise.';

COMMENT ON COLUMN "public"."tv_shows"."tmdb_status" IS
    'Last observed TMDB series status. A different status is a manual override until TMDB changes from this baseline.';

CREATE SEQUENCE IF NOT EXISTS "public"."tv_shows_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."tv_shows_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."tv_shows_id_seq" OWNED BY "public"."tv_shows"."id";

-- One append-only row per platform or status change on tv_shows/movies, so
-- the News page has history instead of a column the nightly sync silently
-- overwrites. Written by log_watchlist_event() (01_functions.sql) via
-- triggers on both tables, below -- never written directly by the app.
CREATE TABLE IF NOT EXISTS "public"."watchlist_events" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "entity_type" "text" NOT NULL,
    "entity_id" integer NOT NULL,
    "kind" "text" NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "watchlist_events_entity_type_check" CHECK (("entity_type" = ANY (ARRAY['tv_show'::"text", 'movie'::"text"]))),
    CONSTRAINT "watchlist_events_kind_check" CHECK (("kind" = ANY (ARRAY['platform_change'::"text", 'status_change'::"text"])))
);

ALTER TABLE "public"."watchlist_events" OWNER TO "postgres";

COMMENT ON COLUMN "public"."watchlist_events"."entity_id" IS
    'References tv_shows.id or movies.id depending on entity_type. Deliberately no foreign key: a single FK column cannot point at two different parent tables, and entity_id alone is not unique across them (a tv_show and a movie can share an id). Integrity is enforced by the trigger that is the only writer -- log_watchlist_event() -- not by a constraint.';

CREATE TABLE IF NOT EXISTS "public"."weekly_schedule" (
    "id" integer NOT NULL,
    "tv_show_id" integer,
    "day_of_week" "text" NOT NULL,
    "movie_id" bigint,
    "scheduled_date" date,
    "schedule_mode" "text" DEFAULT 'weekly'::"text" NOT NULL,
    CONSTRAINT "weekly_schedule_day_of_week_check" CHECK (("day_of_week" = ANY (ARRAY['Sunday'::"text", 'Monday'::"text", 'Tuesday'::"text", 'Wednesday'::"text", 'Thursday'::"text", 'Friday'::"text", 'Saturday'::"text"]))),
    CONSTRAINT "weekly_schedule_schedule_mode_check" CHECK (("schedule_mode" = ANY (ARRAY['weekly'::"text", 'date'::"text"])))
);

ALTER TABLE "public"."weekly_schedule" OWNER TO "postgres";

COMMENT ON COLUMN "public"."weekly_schedule"."scheduled_date" IS
    'Optional one-off calendar date. NULL is used by recurring weekly entries.';

COMMENT ON COLUMN "public"."weekly_schedule"."schedule_mode" IS
    'weekly keeps a title on its release weekday; date places it on scheduled_date once.';

CREATE SEQUENCE IF NOT EXISTS "public"."weekly_schedule_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE "public"."weekly_schedule_id_seq" OWNER TO "postgres";

ALTER SEQUENCE "public"."weekly_schedule_id_seq" OWNED BY "public"."weekly_schedule"."id";

ALTER TABLE ONLY "public"."favourites" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."favourites_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."movies" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."movies_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."sync_log" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."sync_log_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."tv_show_episodes" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."tv_show_episodes_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."tv_show_seasons" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."tv_show_seasons_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."tv_shows" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."tv_shows_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."weekly_schedule" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."weekly_schedule_id_seq"'::"regclass");

ALTER TABLE ONLY "public"."favourites"
    ADD CONSTRAINT "favourites_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."movies"
    ADD CONSTRAINT "movies_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."movies"
    ADD CONSTRAINT "movies_trailer_key_format" CHECK ((trailer_key IS NULL OR trailer_key ~ '^[A-Za-z0-9_-]{6,20}$'));

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "seasons_unique_match" UNIQUE ("tv_show_id", "season_number");

ALTER TABLE ONLY "public"."sync_log"
    ADD CONSTRAINT "sync_log_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."tv_show_episodes"
    ADD CONSTRAINT "tv_show_episodes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "tv_show_seasons_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "tv_show_seasons_season_number_check" CHECK (("season_number" >= 1));

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "tv_show_seasons_trailer_key_format" CHECK ((trailer_key IS NULL OR trailer_key ~ '^[A-Za-z0-9_-]{6,20}$'));

ALTER TABLE ONLY "public"."tv_shows"
    ADD CONSTRAINT "tv_shows_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."tv_shows"
    ADD CONSTRAINT "tv_shows_trailer_key_format" CHECK ((trailer_key IS NULL OR trailer_key ~ '^[A-Za-z0-9_-]{6,20}$'));

ALTER TABLE ONLY "public"."tv_show_episodes"
    ADD CONSTRAINT "unique_episode_per_season" UNIQUE ("season_id", "episode_number");

ALTER TABLE ONLY "public"."weekly_schedule"
    ADD CONSTRAINT "weekly_schedule_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."weekly_schedule"
    ADD CONSTRAINT "weekly_schedule_tv_show_id_day_of_week_key" UNIQUE ("tv_show_id", "day_of_week");

-- Partial: only films in a TMDB collection are ever looked up by it.
CREATE INDEX IF NOT EXISTS "movies_collection_id_idx" ON "public"."movies" USING "btree" ("collection_id") WHERE ("collection_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_title_id_idx" ON "public"."movies" USING "btree" ("title", "id");
CREATE INDEX IF NOT EXISTS "movies_tmdb_id_idx" ON "public"."movies" USING "btree" ("tmdb_id") WHERE ("tmdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_imdb_id_idx" ON "public"."movies" USING "btree" ("imdb_id") WHERE ("imdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_release_date_idx" ON "public"."movies" USING "btree" ("release_date");
CREATE INDEX IF NOT EXISTS "movies_watched_at_idx" ON "public"."movies" USING "btree" ("watched_at" DESC) WHERE ("watched_at" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "movies_directors_gin_idx" ON "public"."movies" USING "gin" ("directors");
CREATE INDEX IF NOT EXISTS "movies_top_cast_gin_idx" ON "public"."movies" USING "gin" ("top_cast");

ALTER TABLE ONLY "public"."movies"
    ADD CONSTRAINT "movies_library_state_check"
    CHECK ("library_state" IN ('active', 'hidden', 'stopped'));

ALTER TABLE ONLY "public"."tv_shows"
    ADD CONSTRAINT "tv_shows_library_state_check"
    CHECK ("library_state" IN ('active', 'paused', 'hidden', 'stopped'));

CREATE INDEX "idx_tv_shows_tmdb_id" ON "public"."tv_shows" USING "btree" ("tmdb_id");
CREATE INDEX IF NOT EXISTS "tv_shows_title_id_idx" ON "public"."tv_shows" USING "btree" ("title", "id");
CREATE INDEX IF NOT EXISTS "tv_shows_imdb_id_idx" ON "public"."tv_shows" USING "btree" ("imdb_id") WHERE ("imdb_id" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "tv_shows_creators_gin_idx" ON "public"."tv_shows" USING "gin" ("creators");
CREATE INDEX IF NOT EXISTS "tv_shows_top_cast_gin_idx" ON "public"."tv_shows" USING "gin" ("top_cast");

CREATE INDEX IF NOT EXISTS "tv_show_seasons_created_at_id_idx" ON "public"."tv_show_seasons" USING "btree" ("created_at" DESC, "id" DESC);
CREATE INDEX IF NOT EXISTS "sync_log_synced_at_idx" ON "public"."sync_log" USING "btree" ("synced_at" DESC);

CREATE INDEX "idx_weekly_schedule_movie_id" ON "public"."weekly_schedule" USING "btree" ("movie_id");

-- Date-mode rows are read by month-range queries in the calendar. Weekly rows
-- remain keyed by their weekday and are not included in this partial index.
CREATE INDEX "idx_weekly_schedule_scheduled_date" ON "public"."weekly_schedule" USING "btree" ("scheduled_date") WHERE ("schedule_mode" = 'date'::"text");

-- The News feed reads recently added episodes newest-first
-- (useWatchlistNews: created_at > cutoff ORDER BY created_at DESC).
CREATE INDEX IF NOT EXISTS "tv_show_episodes_created_at_idx" ON "public"."tv_show_episodes" USING "btree" ("created_at");
CREATE INDEX IF NOT EXISTS "tv_show_episodes_release_date_idx" ON "public"."tv_show_episodes" USING "btree" ("release_date");
CREATE INDEX IF NOT EXISTS "tv_show_episodes_watched_at_idx" ON "public"."tv_show_episodes" USING "btree" ("watched_at" DESC) WHERE ("watched_at" IS NOT NULL);
CREATE INDEX IF NOT EXISTS "tv_show_episodes_watched_undated_idx" ON "public"."tv_show_episodes" USING "btree" ("id") WHERE ("watched" AND "watched_at" IS NULL);

-- Every consumer of watchlist_events (the News page feed) reads newest-first
-- and nothing reads it any other way.
CREATE INDEX "watchlist_events_occurred_at_idx" ON "public"."watchlist_events" USING "btree" ("occurred_at" DESC);

ALTER TABLE ONLY "public"."tv_show_episodes"
    ADD CONSTRAINT "tv_show_episodes_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "public"."tv_show_seasons"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "tv_show_seasons_tv_show_id_fkey" FOREIGN KEY ("tv_show_id") REFERENCES "public"."tv_shows"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."weekly_schedule"
    ADD CONSTRAINT "weekly_schedule_movie_id_fkey" FOREIGN KEY ("movie_id") REFERENCES "public"."movies"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."weekly_schedule"
    ADD CONSTRAINT "weekly_schedule_tv_show_id_fkey" FOREIGN KEY ("tv_show_id") REFERENCES "public"."tv_shows"("id") ON DELETE CASCADE;

CREATE POLICY "Admin delete" ON "public"."movies" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."tv_show_episodes" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."tv_show_seasons" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."tv_shows" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."weekly_schedule" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete favourites" ON "public"."favourites" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete sync_log" ON "public"."sync_log" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."movies" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."tv_show_episodes" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."tv_show_seasons" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."tv_shows" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."weekly_schedule" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert favourites" ON "public"."favourites" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert sync_log" ON "public"."sync_log" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

-- watchlist_events deliberately has no INSERT policy. Its only writer is the
-- trigger function log_watchlist_event() (01_functions.sql), which is SECURITY
-- DEFINER and so inserts as its owner, postgres, without the caller holding
-- INSERT. That covers the browser sync (WatchlistContext.tsx, a signed-in
-- admin) and watchlist-cron-sync's nightly UPSERT alike, since both cause the
-- row by updating tv_shows/movies. No signed-in role can insert directly, admin
-- included; service_role bypasses RLS and keeps its grant.

CREATE POLICY "Admin read sync_log" ON "public"."sync_log" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."movies" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."tv_show_episodes" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."tv_show_seasons" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."tv_shows" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."weekly_schedule" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update favourites" ON "public"."favourites" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Anyone can read favourites" ON "public"."favourites" FOR SELECT USING (true);

CREATE POLICY "Public Read Access" ON "public"."movies" FOR SELECT USING (true);

CREATE POLICY "Public Read Access" ON "public"."tv_show_episodes" FOR SELECT USING (true);

CREATE POLICY "Public Read Access" ON "public"."tv_show_seasons" FOR SELECT USING (true);

CREATE POLICY "Public Read Access" ON "public"."tv_shows" FOR SELECT USING (true);

CREATE POLICY "Public Read Access" ON "public"."weekly_schedule" FOR SELECT USING (true);

-- Public read, same as every sibling table above: this table holds show
-- names and platform names, nothing private. No INSERT, UPDATE or DELETE
-- policy anywhere in this file for this table -- events are append-only,
-- written only by the definer trigger, and nothing should ever be able to
-- rewrite history.
CREATE POLICY "Public Read Access" ON "public"."watchlist_events" FOR SELECT USING (true);

ALTER TABLE "public"."favourites" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."movies" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."sync_log" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."tv_show_episodes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."tv_show_seasons" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."tv_shows" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."weekly_schedule" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."watchlist_events" ENABLE ROW LEVEL SECURITY;

-- Triggers live here rather than with the functions in 01_functions.sql:
-- schema files run in filename order, so the tables must exist first.

CREATE OR REPLACE TRIGGER "tr_update_episodes_watched" AFTER UPDATE OF "watched" ON "public"."tv_show_seasons" FOR EACH ROW EXECUTE FUNCTION "public"."update_episodes_watched_status"();

DROP TRIGGER IF EXISTS "tr_update_season_watched" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_insert" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_update" ON "public"."tv_show_episodes";
DROP TRIGGER IF EXISTS "tr_update_season_watched_delete" ON "public"."tv_show_episodes";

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

-- Stamps `watched_at` from the `watched` boolean so none of the four write
-- paths (WatchlistContext.tsx's single-episode toggle, its bulk season
-- toggle, its browser sync upsert, and watchlist-cron-sync's Deno upsert)
-- have to carry that logic themselves. See set_watched_at() in
-- 01_functions.sql for why it runs BEFORE rather than AFTER, and why a
-- same-value UPDATE (the shape of every row the nightly cron touches) must
-- be a no-op.
DROP TRIGGER IF EXISTS "tr_set_watched_at" ON "public"."tv_show_episodes";

CREATE TRIGGER "tr_set_watched_at" BEFORE INSERT OR UPDATE OF "watched" ON "public"."tv_show_episodes" FOR EACH ROW EXECUTE FUNCTION "public"."set_watched_at"();

-- Film watch dates use the same transition-aware stamping as episodes.
CREATE TRIGGER "tr_set_movie_watched_at" BEFORE INSERT OR UPDATE OF "watched" ON "public"."movies" FOR EACH ROW EXECUTE FUNCTION "public"."set_watched_at"();

-- Owner-activity timestamp for ranking Discover franchises. BEFORE, so the
-- stamp lands in the same write; the column lists keep a cron metadata
-- UPDATE from firing these at all, and the function body is the second guard.
-- See touch_last_activity_at() in 01_functions.sql.
DROP TRIGGER IF EXISTS "tr_touch_movie_last_activity" ON "public"."movies";

CREATE TRIGGER "tr_touch_movie_last_activity" BEFORE INSERT OR UPDATE OF "watched", "watched_at", "library_state" ON "public"."movies" FOR EACH ROW EXECUTE FUNCTION "public"."touch_last_activity_at"();

DROP TRIGGER IF EXISTS "tr_touch_tv_show_last_activity" ON "public"."tv_shows";

CREATE TRIGGER "tr_touch_tv_show_last_activity" BEFORE INSERT OR UPDATE OF "library_state" ON "public"."tv_shows" FOR EACH ROW EXECUTE FUNCTION "public"."touch_last_activity_at"();

-- Series are watched on episodes, so an episode flip bumps its show. UPDATE
-- only: episode INSERT is the cron adding newly aired episodes, not the owner.
-- Row-level because Postgres refuses transition tables on a trigger with a
-- column list; the function's IS DISTINCT guard collapses a season toggle to
-- one show write.
DROP TRIGGER IF EXISTS "tr_touch_show_last_activity_from_episode" ON "public"."tv_show_episodes";

CREATE TRIGGER "tr_touch_show_last_activity_from_episode" AFTER UPDATE OF "watched", "watched_at" ON "public"."tv_show_episodes" FOR EACH ROW EXECUTE FUNCTION "public"."touch_show_last_activity_from_episode"();

-- Records platform/status history into watchlist_events for the News page.
-- One function (log_watchlist_event(), 01_functions.sql) on triggers over
-- both tv_shows and movies -- see README.md:101 for why the watchlist sync
-- is already two runtime implementations (WatchlistContext.tsx and
-- watchlist-cron-sync), and why a detection rule belongs here instead of
-- becoming a third and fourth copy in TypeScript.
DROP TRIGGER IF EXISTS "tr_log_tv_show_watchlist_event" ON "public"."tv_shows";
CREATE TRIGGER "tr_log_tv_show_watchlist_event" AFTER UPDATE OF "platform", "status" ON "public"."tv_shows" FOR EACH ROW EXECUTE FUNCTION "public"."log_watchlist_event"();

DROP TRIGGER IF EXISTS "tr_log_movie_watchlist_event" ON "public"."movies";
CREATE TRIGGER "tr_log_movie_watchlist_event" AFTER UPDATE OF "platform" ON "public"."movies" FOR EACH ROW EXECUTE FUNCTION "public"."log_watchlist_event"();

-- Grants

REVOKE ALL ON TABLE "public"."favourites" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."favourites" TO "anon";

REVOKE ALL ON TABLE "public"."favourites" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."favourites" TO "authenticated";

GRANT ALL ON TABLE "public"."favourites" TO "service_role";

GRANT ALL ON SEQUENCE "public"."favourites_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."favourites_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."movies" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."movies" TO "anon";

REVOKE ALL ON TABLE "public"."movies" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."movies" TO "authenticated";

GRANT ALL ON TABLE "public"."movies" TO "service_role";

GRANT ALL ON SEQUENCE "public"."movies_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."movies_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."sync_log" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."sync_log" TO "authenticated";

GRANT ALL ON TABLE "public"."sync_log" TO "service_role";

GRANT ALL ON SEQUENCE "public"."sync_log_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."sync_log_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."tv_show_episodes" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."tv_show_episodes" TO "anon";

REVOKE ALL ON TABLE "public"."tv_show_episodes" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."tv_show_episodes" TO "authenticated";

GRANT ALL ON TABLE "public"."tv_show_episodes" TO "service_role";

GRANT ALL ON SEQUENCE "public"."tv_show_episodes_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."tv_show_episodes_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."tv_show_seasons" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."tv_show_seasons" TO "anon";

REVOKE ALL ON TABLE "public"."tv_show_seasons" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."tv_show_seasons" TO "authenticated";

GRANT ALL ON TABLE "public"."tv_show_seasons" TO "service_role";

GRANT ALL ON SEQUENCE "public"."tv_show_seasons_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."tv_show_seasons_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."tv_shows" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."tv_shows" TO "anon";

REVOKE ALL ON TABLE "public"."tv_shows" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."tv_shows" TO "authenticated";

GRANT ALL ON TABLE "public"."tv_shows" TO "service_role";

GRANT ALL ON SEQUENCE "public"."tv_shows_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."tv_shows_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."weekly_schedule" FROM PUBLIC, "anon";

GRANT SELECT ON TABLE "public"."weekly_schedule" TO "anon";

REVOKE ALL ON TABLE "public"."weekly_schedule" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."weekly_schedule" TO "authenticated";

GRANT ALL ON TABLE "public"."weekly_schedule" TO "service_role";

GRANT ALL ON SEQUENCE "public"."weekly_schedule_id_seq" TO "authenticated";

GRANT ALL ON SEQUENCE "public"."weekly_schedule_id_seq" TO "service_role";

-- watchlist_events grants: narrower than every other table in this file, on
-- purpose. A fresh build starts from the image's default of ALL on a newly
-- created public table for anon, authenticated and service_role (90_privileges.sql
-- narrows the default last), so the REVOKE lines here are not idle defence --
-- without them this table would start out exactly as over-granted as every
-- sibling table was before 20260905160000 and 20260912130000 narrowed them.
--
-- anon: SELECT only, same reasoning as every table above -- show names and
-- platform names, nothing private.
--
-- authenticated: SELECT only, same as anon (the signed-in admin reads the News
-- feed through the "Public Read Access" policy, which has no TO clause).
-- log_watchlist_event() is SECURITY DEFINER (see 01_functions.sql), so its
-- INSERT runs as the function owner and the caller needs no INSERT here; that
-- is what lets this grant and the INSERT policy both be absent. No INSERT,
-- UPDATE, DELETE or TRUNCATE grant: this table is append-only, and revoking
-- those at the grant layer (not just relying on "no policy exists for them")
-- means a future RLS mistake here still cannot write or rewrite history.
-- TRUNCATE in particular is never subject to RLS at all, which is exactly the
-- gap 20260912130000 closed for anon on the other six tables -- here it is
-- closed for authenticated too, because nothing legitimate needs it.
--
-- service_role: ALL, matching every table above -- its bypass of RLS does not
-- bypass the underlying grant.
REVOKE ALL ON TABLE "public"."watchlist_events" FROM "anon";

REVOKE ALL ON TABLE "public"."watchlist_events" FROM "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_events" TO "anon";

GRANT SELECT ON TABLE "public"."watchlist_events" TO "authenticated";

GRANT ALL ON TABLE "public"."watchlist_events" TO "service_role";

-- ## Viewing orders

-- Viewing orders: hand-built franchise watch orders (e.g. the MCU) that mix
-- films and shows and may name titles that are not in the library, so each
-- entry carries its own small snapshot (title, poster, release_date) rather
-- than a foreign key into movies or tv_shows. media_type + tmdb_id identify
-- the title; nothing joins on them as a constraint.
CREATE TABLE IF NOT EXISTS "public"."viewing_orders" (
    "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "name" "text" NOT NULL,
    "description" "text",
    "tmdb_collection_id" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "kind" "text" DEFAULT 'order'::"text" NOT NULL,
    CONSTRAINT "viewing_orders_kind_check" CHECK ("kind" IN ('order', 'list')),
    CONSTRAINT "viewing_orders_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 120),
    CONSTRAINT "viewing_orders_description_check" CHECK ("description" IS NULL OR char_length("description") <= 500)
);

ALTER TABLE "public"."viewing_orders" OWNER TO "postgres";

COMMENT ON COLUMN "public"."viewing_orders"."tmdb_collection_id" IS
    'The TMDB collection (movies.collection_id) this order was started from, if any. Informational only: the order is hand-edited after that and nothing keeps it in step with TMDB.';

COMMENT ON COLUMN "public"."viewing_orders"."kind" IS
    'order: a franchise watch order on Franchises, public. list: one of the owner''s own lists on Lists ("Comfort rewatches"), read by the admin only.';

CREATE TABLE IF NOT EXISTS "public"."viewing_order_entries" (
    "id" integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "order_id" integer NOT NULL REFERENCES "public"."viewing_orders"("id") ON DELETE CASCADE,
    "position" integer NOT NULL,
    "media_type" "text" NOT NULL,
    "tmdb_id" integer NOT NULL,
    "title" "text" NOT NULL,
    "release_date" "date",
    "poster" "text",
    "note" "text",
    CONSTRAINT "viewing_order_entries_position_check" CHECK ("position" >= 1),
    CONSTRAINT "viewing_order_entries_media_type_check" CHECK ("media_type" IN ('movie', 'tv')),
    CONSTRAINT "viewing_order_entries_tmdb_id_check" CHECK ("tmdb_id" > 0),
    CONSTRAINT "viewing_order_entries_title_check" CHECK (char_length("title") BETWEEN 1 AND 300),
    CONSTRAINT "viewing_order_entries_poster_check" CHECK ("poster" IS NULL OR char_length("poster") <= 500),
    CONSTRAINT "viewing_order_entries_note_check" CHECK ("note" IS NULL OR char_length("note") <= 200),
    CONSTRAINT "viewing_order_entries_order_title_key" UNIQUE ("order_id", "media_type", "tmdb_id")
);

ALTER TABLE "public"."viewing_order_entries" OWNER TO "postgres";

COMMENT ON COLUMN "public"."viewing_order_entries"."position" IS
    'Place in the order, from 1. Deliberately NOT unique: a unique constraint would make every drag-reorder collide with itself mid-statement. Readers order by (position, id); reorder_viewing_order() renumbers the whole order atomically.';

COMMENT ON COLUMN "public"."viewing_order_entries"."title" IS
    'Snapshot of the title, release_date and poster taken when the entry was added, so an order can list titles that are not in the library. Not kept in step with TMDB or with movies/tv_shows afterwards.';

-- Serves the position-ordered read of one order, and is the covering index for
-- the order_id foreign key (cascade deletes from viewing_orders use it too).
CREATE INDEX IF NOT EXISTS "viewing_order_entries_order_position_idx" ON "public"."viewing_order_entries" USING "btree" ("order_id", "position");

ALTER TABLE "public"."viewing_orders" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."viewing_order_entries" ENABLE ROW LEVEL SECURITY;

-- Watch orders are public, as the Franchises page is. The owner's own lists
-- are not: only the admin reads those. Writes are admin only.
CREATE POLICY "Public Read Access" ON "public"."viewing_orders" FOR SELECT TO "anon", "authenticated" USING ("kind" = 'order' OR (SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."viewing_orders" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."viewing_orders" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."viewing_orders" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- The inner read answers to the policy above, so a list's titles are as private as the list.
CREATE POLICY "Public Read Access" ON "public"."viewing_order_entries" FOR SELECT TO "anon", "authenticated" USING ("order_id" IN (SELECT "id" FROM "public"."viewing_orders"));

CREATE POLICY "Admin insert" ON "public"."viewing_order_entries" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."viewing_order_entries" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."viewing_order_entries" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- Grants, as on tv_shows: anon reads, authenticated gets the four data verbs,
-- service_role everything. Each REVOKE ALL comes first because a fresh build
-- starts from the image's default of ALL (and schemas/ applies 20_ before
-- 90_privileges, so anon would otherwise keep TRUNCATE and the rest).
REVOKE ALL ON TABLE "public"."viewing_orders" FROM "anon";

GRANT SELECT ON TABLE "public"."viewing_orders" TO "anon";

REVOKE ALL ON TABLE "public"."viewing_orders" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."viewing_orders" TO "authenticated";

GRANT ALL ON TABLE "public"."viewing_orders" TO "service_role";

REVOKE ALL ON TABLE "public"."viewing_order_entries" FROM "anon";

GRANT SELECT ON TABLE "public"."viewing_order_entries" TO "anon";

REVOKE ALL ON TABLE "public"."viewing_order_entries" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."viewing_order_entries" TO "authenticated";

GRANT ALL ON TABLE "public"."viewing_order_entries" TO "service_role";

-- Identity columns need no sequence grant for an INSERT: Postgres does not
-- check privileges on a column's own identity sequence (watchlist_events relies
-- on the same). The default privileges in 90_privileges.sql would still hand
-- anon and authenticated ALL on these two sequences, which nothing needs, so
-- they are revoked. anon in particular holds no INSERT and so no use for one.
-- service_role keeps its default grant.
REVOKE ALL ON SEQUENCE "public"."viewing_orders_id_seq" FROM "anon", "authenticated";

REVOKE ALL ON SEQUENCE "public"."viewing_order_entries_id_seq" FROM "anon", "authenticated";

-- ## Watchlist RPCs

-- Admin RPCs for the watchlist. All three are SECURITY INVOKER with an empty
-- search_path (every name schema-qualified), so the caller's RLS and grants
-- still apply to each statement; the leading is_admin() check is a second,
-- explicit gate that fails loudly instead of silently updating zero rows.
-- EXECUTE is closed to PUBLIC and anon (default privileges would otherwise
-- hand anon ALL on every new function) and given to authenticated and
-- service_role.

-- Marks episodes or movies watched or unwatched in bulk and returns how many
-- rows actually changed.
--
-- Why two statements: tr_set_watched_at (episodes) and tr_set_movie_watched_at
-- (films) stamp now() whenever `watched` flips,
-- and an UPDATE that sets watched cannot also pick a different date, because
-- the trigger runs after the SET list and overwrites it. So step 1 flips
-- `watched` (the trigger stamps now(), or clears on unwatch) and step 2
-- rewrites only watched_at. Step 2 lists watched_at alone, so the BEFORE UPDATE
-- OF watched trigger does not fire for it. Step 2 touches only the rows step 1
-- flipped: rows that were already watched keep the date they had.
--
-- A row whose release_date is still in the future is never given a watch date,
-- whatever p_when says: step 2 stores null for it ("watched, date unknown"), and
-- for 'now' the trigger itself declines to stamp it (see set_watched_at).
--
-- p_when: 'now' keeps the trigger's stamp; 'unknown' stores null ("watched,
-- date unknown"); 'at' stores p_at; 'release' stores the row's release_date at
-- 12:00 UTC (null when it has none, and null when it is still in the future:
-- marking an airing season "on release date" must not stamp future dates on
-- episodes that have not aired). Noon UTC, because release_date is a date
-- with no time: midnight UTC would land on the previous calendar day in any
-- zone west of UTC, while noon UTC stays on the same day anywhere in UK and
-- European time. p_at must be given exactly when p_when = 'at', and may not be
-- more than a day ahead of now() (the day of slack absorbs clock and timezone
-- skew; anything beyond raises 22023). p_when is ignored when p_watched is
-- false (unwatching always clears), but its arguments are still validated.
CREATE OR REPLACE FUNCTION "public"."set_watched"(
    p_kind text,
    p_ids integer[],
    p_watched boolean,
    p_when text DEFAULT 'now',
    p_at timestamptz DEFAULT NULL
) RETURNS integer
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_flipped integer[];
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('episode', 'movie') THEN
    RAISE EXCEPTION 'p_kind must be episode or movie' USING ERRCODE = '22023';
  END IF;
  IF p_watched IS NULL THEN
    RAISE EXCEPTION 'p_watched must not be null' USING ERRCODE = '22023';
  END IF;
  IF p_when IS NULL OR p_when NOT IN ('now', 'release', 'unknown', 'at') THEN
    RAISE EXCEPTION 'p_when must be now, release, unknown or at' USING ERRCODE = '22023';
  END IF;
  IF (p_when = 'at') <> (p_at IS NOT NULL) THEN
    RAISE EXCEPTION 'p_at must be given exactly when p_when is at' USING ERRCODE = '22023';
  END IF;
  IF p_when = 'at' AND p_at > now() + interval '1 day' THEN
    RAISE EXCEPTION 'p_at must not be in the future' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'episode' THEN
    WITH u AS (
      UPDATE public.tv_show_episodes
      SET watched = p_watched
      WHERE id = ANY (p_ids) AND watched IS DISTINCT FROM p_watched
      RETURNING id
    )
    SELECT array_agg(id) INTO v_flipped FROM u;

    IF p_watched AND p_when <> 'now' AND v_flipped IS NOT NULL THEN
      UPDATE public.tv_show_episodes
      SET watched_at = CASE
        WHEN release_date > CURRENT_DATE THEN NULL
        WHEN p_when = 'unknown' THEN NULL
        WHEN p_when = 'at' THEN p_at
        WHEN p_when = 'release' THEN (
          CASE WHEN release_date IS NULL THEN NULL
               ELSE (release_date + time '12:00') AT TIME ZONE 'UTC' END
        )
      END
      WHERE id = ANY (v_flipped);
    END IF;
  ELSE
    WITH u AS (
      UPDATE public.movies
      SET watched = p_watched
      WHERE id = ANY (p_ids) AND watched IS DISTINCT FROM p_watched
      RETURNING id
    )
    SELECT array_agg(id) INTO v_flipped FROM u;

    IF p_watched AND p_when <> 'now' AND v_flipped IS NOT NULL THEN
      UPDATE public.movies
      SET watched_at = CASE
        WHEN release_date > CURRENT_DATE THEN NULL
        WHEN p_when = 'unknown' THEN NULL
        WHEN p_when = 'at' THEN p_at
        WHEN p_when = 'release' THEN (
          CASE WHEN release_date IS NULL THEN NULL
               ELSE (release_date + time '12:00') AT TIME ZONE 'UTC' END
        )
      END
      WHERE id = ANY (v_flipped);
    END IF;
  END IF;

  RETURN COALESCE(cardinality(v_flipped), 0);
END;
$$;

ALTER FUNCTION "public"."set_watched"(text, integer[], boolean, text, timestamptz) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_watched"(text, integer[], boolean, text, timestamptz) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."set_watched"(text, integer[], boolean, text, timestamptz) TO "authenticated", "service_role";

-- Bulk import of watch history and ratings (a Trakt/Letterboxd-style export
-- already matched to library ids by the client). Returns jsonb counts:
-- episodes_marked and movies_marked (rows flipped to watched), episodes_dated
-- and movies_dated (rows whose watched_at was set or moved earlier), dated
-- (their sum, kept for compatibility) and ratings_set.
--
-- A row whose release_date is still in the future gets null whatever the file
-- says: an import cannot know an unreleased title was watched.
--
-- An imported watched_at more than a day ahead of now() is treated as null
-- ("date unknown"): a future watch date is never real, and the day of slack
-- absorbs clock and timezone skew.
--
-- Every listed episode and movie ends up watched. Rows that flip are stamped
-- now() by those triggers, so the second statement then writes the imported
-- value over it -- including null, which means "watched, date unknown" and
-- must not be left as the import-time now(). Rows that were already watched
-- keep the earlier of their existing and imported dates; a null on either side
-- never erases a known date. The second statement lists watched_at alone, so
-- the trigger does not fire again.
--
-- Ratings are written to public.watchlist_ratings (public read, admin write, one row per
-- target) only where the target has none yet and the imported value is 0.5 to
-- 10 in half-point steps: an import never overwrites the owner's own score.
-- ratings_set counts the rows actually inserted. Ids that match no row are
-- ignored. A repeated id within one array is collapsed first (earliest date,
-- highest rating) so the outcome does not depend on row order. The function is
-- SECURITY INVOKER, so watchlist_ratings' admin-only write policy applies to the insert.
CREATE OR REPLACE FUNCTION "public"."import_watch_history"(
    p_episodes jsonb DEFAULT '[]',
    p_movies jsonb DEFAULT '[]',
    p_shows jsonb DEFAULT '[]',
    p_seasons jsonb DEFAULT '[]'
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_flipped_eps integer[];
  v_flipped_movies integer[];
  v_dated_eps integer := 0;
  v_dated_movies integer := 0;
  v_ratings integer := 0;
  v_n integer;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  p_episodes := COALESCE(p_episodes, '[]'::jsonb);
  p_movies := COALESCE(p_movies, '[]'::jsonb);
  p_shows := COALESCE(p_shows, '[]'::jsonb);
  p_seasons := COALESCE(p_seasons, '[]'::jsonb);

  IF jsonb_typeof(p_episodes) <> 'array' OR jsonb_typeof(p_movies) <> 'array'
     OR jsonb_typeof(p_shows) <> 'array' OR jsonb_typeof(p_seasons) <> 'array' THEN
    RAISE EXCEPTION 'every argument must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_episodes) > 5000 OR jsonb_array_length(p_movies) > 5000
     OR jsonb_array_length(p_shows) > 5000 OR jsonb_array_length(p_seasons) > 5000 THEN
    RAISE EXCEPTION 'at most 5000 elements per array' USING ERRCODE = '22023';
  END IF;

  -- Episodes: flip, then date.
  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_episodes) AS x(id integer, watched_at timestamptz)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), u AS (
    UPDATE public.tv_show_episodes e
    SET watched = true
    FROM i
    WHERE e.id = i.id AND e.watched IS DISTINCT FROM true
    RETURNING e.id
  )
  SELECT array_agg(id) INTO v_flipped_eps FROM u;

  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_episodes) AS x(id integer, watched_at timestamptz)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), n AS (
    SELECT e.id,
           d.w AS imported,
           CASE
             WHEN e.id = ANY (COALESCE(v_flipped_eps, '{}'::integer[])) THEN d.w
             WHEN d.w IS NULL THEN e.watched_at
             WHEN e.watched_at IS NULL THEN d.w
             ELSE LEAST(e.watched_at, d.w)
           END AS new_at
    FROM public.tv_show_episodes e
    JOIN i ON i.id = e.id
    CROSS JOIN LATERAL (SELECT CASE WHEN e.release_date > CURRENT_DATE THEN NULL ELSE i.watched_at END AS w) d
    WHERE e.watched
  ), u AS (
    UPDATE public.tv_show_episodes e
    SET watched_at = n.new_at
    FROM n
    WHERE e.id = n.id AND e.watched_at IS DISTINCT FROM n.new_at
    RETURNING n.imported
  )
  SELECT count(*) FILTER (WHERE imported IS NOT NULL) INTO v_dated_eps FROM u;

  -- Movies: flip, then date.
  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), u AS (
    UPDATE public.movies m
    SET watched = true
    FROM i
    WHERE m.id = i.id AND m.watched IS DISTINCT FROM true
    RETURNING m.id
  )
  SELECT array_agg(id) INTO v_flipped_movies FROM u;

  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), n AS (
    SELECT m.id,
           d.w AS imported,
           CASE
             WHEN m.id = ANY (COALESCE(v_flipped_movies, '{}'::integer[])) THEN d.w
             WHEN d.w IS NULL THEN m.watched_at
             WHEN m.watched_at IS NULL THEN d.w
             ELSE LEAST(m.watched_at, d.w)
           END AS new_at
    FROM public.movies m
    JOIN i ON i.id = m.id
    CROSS JOIN LATERAL (SELECT CASE WHEN m.release_date > CURRENT_DATE THEN NULL ELSE i.watched_at END AS w) d
    WHERE m.watched
  ), u AS (
    UPDATE public.movies m
    SET watched_at = n.new_at
    FROM n
    WHERE m.id = n.id AND m.watched_at IS DISTINCT FROM n.new_at
    RETURNING n.imported
  )
  SELECT count(*) FILTER (WHERE imported IS NOT NULL) INTO v_dated_movies FROM u;

  -- Ratings go to the watchlist_ratings table (admin write), only where the
  -- target has none yet, only 0.5 to 10 in half-point steps.
  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (movie_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.movies t ON t.id = i.id
    ON CONFLICT (movie_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_shows) AS x(id integer, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (tv_show_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.tv_shows t ON t.id = i.id
    ON CONFLICT (tv_show_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_seasons) AS x(id integer, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (season_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.tv_show_seasons t ON t.id = i.id
    ON CONFLICT (season_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  RETURN jsonb_build_object(
    'episodes_marked', COALESCE(cardinality(v_flipped_eps), 0),
    'movies_marked', COALESCE(cardinality(v_flipped_movies), 0),
    'episodes_dated', v_dated_eps,
    'movies_dated', v_dated_movies,
    'dated', v_dated_eps + v_dated_movies,
    'ratings_set', v_ratings
  );
END;
$$;

ALTER FUNCTION "public"."import_watch_history"(jsonb, jsonb, jsonb, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."import_watch_history"(jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."import_watch_history"(jsonb, jsonb, jsonb, jsonb) TO "authenticated", "service_role";
-- Pins one title for the countdown and takes every other pin off, in both
-- tables at once. With no title given, nothing stays pinned.
CREATE OR REPLACE FUNCTION "public"."pin_title"(p_movie_id integer DEFAULT NULL, p_tv_show_id integer DEFAULT NULL)
    RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_movie_id IS NOT NULL AND p_tv_show_id IS NOT NULL THEN
    RAISE EXCEPTION 'one title at a time' USING ERRCODE = '22023';
  END IF;

  UPDATE public.movies SET pinned = (id = p_movie_id) IS TRUE WHERE pinned OR id = p_movie_id;
  UPDATE public.tv_shows SET pinned = (id = p_tv_show_id) IS TRUE WHERE pinned OR id = p_tv_show_id;

  IF num_nonnulls(p_movie_id, p_tv_show_id) = 1
     AND NOT EXISTS (SELECT 1 FROM public.movies WHERE pinned)
     AND NOT EXISTS (SELECT 1 FROM public.tv_shows WHERE pinned) THEN
    RAISE EXCEPTION 'no such title' USING ERRCODE = '22023';
  END IF;
END;
$$;

ALTER FUNCTION "public"."pin_title"(integer, integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."pin_title"(integer, integer) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."pin_title"(integer, integer) TO "authenticated", "service_role";

-- Renumbers one viewing order in a single statement. p_entry_ids must be
-- exactly that order's entry ids, each once, in the new order; anything else
-- (a missing id, an extra one, a duplicate, an id from another order, a
-- missing order) raises rather than half-applying. position is not unique, so
-- the renumbering cannot collide with itself mid-statement.
CREATE OR REPLACE FUNCTION "public"."reorder_viewing_order"(p_order_id integer, p_entry_ids integer[])
    RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.viewing_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such viewing order' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.viewing_order_entries WHERE order_id = p_order_id;

  IF p_entry_ids IS NULL
     OR cardinality(p_entry_ids) <> v_count
     OR (cardinality(p_entry_ids) > 0 AND array_ndims(p_entry_ids) <> 1)
     OR (SELECT count(DISTINCT x) FROM unnest(p_entry_ids) AS x) <> v_count
     OR EXISTS (
       SELECT 1 FROM public.viewing_order_entries
       WHERE order_id = p_order_id AND id <> ALL (p_entry_ids)
     ) THEN
    RAISE EXCEPTION 'p_entry_ids must be exactly the order''s entry ids, once each'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.viewing_order_entries
  SET position = array_position(p_entry_ids, id)
  WHERE order_id = p_order_id;
END;
$$;

ALTER FUNCTION "public"."reorder_viewing_order"(integer, integer[]) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."reorder_viewing_order"(integer, integer[]) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."reorder_viewing_order"(integer, integer[]) TO "authenticated", "service_role";

-- Revoked privileges
--
-- pg_dump emits GRANT and never REVOKE, so a privilege this database has
-- deliberately taken away is invisible to a generated diff and gets silently
-- restored. These eight tables are public-read and anon needs exactly SELECT on
-- them: RLS already gates INSERT/UPDATE/DELETE to authenticated + is_admin(),
-- but TRUNCATE is not subject to RLS at all, so under `GRANT ALL` the grant
-- layer was the only barrier between anon and an empty table. Not reachable
-- through PostgREST, which exposes no TRUNCATE verb -- least privilege rather
-- than an open door. Applied in 20260905160000 (tables) and
-- 20260912130000 (sequences). The second left `authenticated` with ALL (its
-- reasoning is there); 20261024150000 has since narrowed it on these tables to
-- SELECT, INSERT, UPDATE and DELETE. `service_role` keeps ALL, and so does
-- `authenticated` on the sequences.
-- Each table states this beside its own grants, as REVOKE ALL then GRANT SELECT:
-- a list of verbs would miss a privilege Postgres adds later (17 added MAINTAIN).

-- anon holds no INSERT on any of these tables, so it needs neither USAGE nor
-- the UPDATE that nextval()/setval() require on their id counters.
REVOKE ALL ON SEQUENCE
  "public"."favourites_id_seq",
  "public"."movies_id_seq",
  "public"."sync_log_id_seq",
  "public"."tv_show_episodes_id_seq",
  "public"."tv_show_seasons_id_seq",
  "public"."tv_shows_id_seq",
  "public"."weekly_schedule_id_seq"
FROM "anon";

-- sync_log is admin-only reads (its RLS was narrowed to is_admin() in
-- 20260904111858) and 20260905160000 revoked anon's grants without handing
-- SELECT back. No anon privilege on it at all.
REVOKE ALL ON TABLE "public"."sync_log" FROM "anon";

COMMENT ON COLUMN "public"."sync_log"."shard" IS
    '0-based index of the part of the library this run covered (rows with id % shard_count = shard). Null together with shard_count for a whole-library run: the manual Sync button, and every row written before the nightly sync was split.';

COMMENT ON COLUMN "public"."sync_log"."shard_count" IS
    'How many parts the library was split into for this run (1 to 10). Null together with shard for a whole-library run. Three nightly rows with shard 0, 1 and 2 and shard_count 3 make a complete day; a missing one is a part that never logged.';

COMMENT ON COLUMN "public"."tv_show_episodes"."watched_at" IS
    'When the episode was actually watched. Left null on every pre-migration row and never backfilled to now() -- a fabricated watch timestamp reads exactly like a real one. Every consumer must treat null as "watched, date unknown" and exclude it from anything time-bucketed (stalled-show detection, watch history, year in review).';

COMMENT ON COLUMN "public"."tv_show_episodes"."created_at" IS
    'When this row was inserted, for the season/episode announcements feed. Left null on every pre-migration row and never backfilled -- a fabricated announcement date reads exactly like a real one, and stamping the backfill would make the whole pre-existing library look announced at once. Null means "inserted before this was recorded", so a rolling window (created_at > now() - interval ''7 days'') excludes those rows on its own and is the correct way to read this column.';

COMMENT ON COLUMN "public"."tv_show_seasons"."created_at" IS
    'When this row was inserted, for the season/episode announcements feed. Left null on every pre-migration row and never backfilled -- a fabricated announcement date reads exactly like a real one, and stamping the backfill would make the whole pre-existing library look announced at once. Null means "inserted before this was recorded", so a rolling window (created_at > now() - interval ''7 days'') excludes those rows on its own and is the correct way to read this column.';

COMMENT ON COLUMN "public"."tv_shows"."pinned" IS
    'Marks the title the countdown widget shows. Written by pin_title(), which takes every other pin off. Nothing else enforces one: part_tv_show() can bring an old pin back. The only reader, usePinnedTitle (src/features/watchlist/useWatchlistNews.ts), takes one row from tv_shows and one from movies and prefers the show.';

COMMENT ON COLUMN "public"."movies"."pinned" IS
    'Marks the title the countdown widget shows. Written by pin_title(), which takes every other pin off. Nothing else enforces one: part_tv_show() can bring an old pin back. The only reader, usePinnedTitle (src/features/watchlist/useWatchlistNews.ts), takes one row from tv_shows and one from movies and prefers the show.';

COMMENT ON COLUMN "public"."tv_shows"."trailer_key" IS
    'A YouTube video key from TMDB''s videos append (e.g. "dQw4w9WgXcQ"), not a URL -- the player builds the embed URL client-side.';

COMMENT ON COLUMN "public"."movies"."trailer_key" IS
    'A YouTube video key from TMDB''s videos append (e.g. "dQw4w9WgXcQ"), not a URL -- the player builds the embed URL client-side.';

COMMENT ON COLUMN "public"."tv_show_seasons"."trailer_key" IS
    'A YouTube video key from TMDB''s season videos append (e.g. "dQw4w9WgXcQ"), not a URL -- the player builds the embed URL client-side.';

COMMENT ON COLUMN "public"."tv_show_seasons"."trailer_checked_at" IS
    'When the sync last asked TMDB for this season''s videos. Null means never asked, so the sync will fetch it once (backfill).';

COMMENT ON COLUMN "public"."tv_shows"."backdrop" IS
    'Full TMDB backdrop image URL at w1280 (e.g. https://image.tmdb.org/t/p/w1280/abc.jpg), the landscape counterpart of poster. Written by watchlist-cron-sync (only while still null) and the client add flow. Null until one of them fills it; never backfilled in SQL, because the value only exists in TMDB.';

COMMENT ON COLUMN "public"."movies"."backdrop" IS
    'Full TMDB backdrop image URL at w1280 (e.g. https://image.tmdb.org/t/p/w1280/abc.jpg), the landscape counterpart of poster. Written by watchlist-cron-sync (only while still null) and the client add flow. Null until one of them fills it; never backfilled in SQL, because the value only exists in TMDB.';

COMMENT ON COLUMN "public"."movies"."directors" IS
    'Names of the film''s directors (TMDB credits crew where job = Director), in TMDB order. Written by watchlist-cron-sync and the client add flow from the same TMDB detail call (credits is appended, no extra request). An empty array means TMDB lists no director; null means not fetched yet. Public facts, shown in the detail view.';

COMMENT ON COLUMN "public"."movies"."top_cast" IS
    'Up to three lead actors, in TMDB billing order. Written by watchlist-cron-sync and the client add flow from the same TMDB detail call (credits is appended, no extra request). Null means not fetched yet: the nightly shard runs fill a capped number per run, and a single-title Resync refreshes one. An empty array means TMDB lists no cast. Public facts, shown in the detail view.';

COMMENT ON COLUMN "public"."tv_shows"."creators" IS
    'Names from TMDB''s created_by (a series has no single director). Written by watchlist-cron-sync and the client add flow from the same TMDB detail call (no extra request). An empty array means TMDB lists no creator; null means not fetched yet. Public facts, shown in the detail view.';

COMMENT ON COLUMN "public"."tv_shows"."top_cast" IS
    'Up to three actors with the most episodes across all seasons (TMDB aggregate_credits). Written by watchlist-cron-sync and the client add flow from the same TMDB detail call (aggregate_credits is appended, no extra request). Null means not fetched yet: the nightly shard runs fill a capped number per run, and a single-title Resync refreshes one. An empty array means TMDB lists no cast. Public facts, shown in the detail view.';

COMMENT ON COLUMN "public"."favourites"."original_language" IS
    'TMDB''s original_language (ISO 639-1, e.g. "ko", "ja", "hi", "en"), for deriving the favourites grid''s category bucket from TMDB data instead of the frozen category string. Left null on every pre-migration row and never backfilled in SQL -- the value only exists in TMDB and is fetched by an admin-triggered client action; a fabricated value here reads exactly like a real one. Falls back to category when null.';

COMMENT ON COLUMN "public"."favourites"."origin_country" IS
    'TMDB''s origin_country (ISO 3166-1 alpha-2, e.g. "{KR}", "{JP}"), for deriving the favourites grid''s category bucket (e.g. K-Drama, Anime) from TMDB data instead of the frozen category string. Left null on every pre-migration row and never backfilled in SQL -- the value only exists in TMDB and is fetched by an admin-triggered client action; a fabricated value here reads exactly like a real one. Falls back to category when null.';

COMMENT ON COLUMN "public"."favourites"."genre_ids" IS
    'TMDB genre ids (e.g. 16 = Animation, 18 = Drama), for deriving the favourites grid''s category bucket from TMDB data instead of the frozen category string. Left null on every pre-migration row and never backfilled in SQL -- the value only exists in TMDB and is fetched by an admin-triggered client action; a fabricated value here reads exactly like a real one. Falls back to category when null.';

COMMENT ON COLUMN "public"."movies"."imdb_id" IS
    'IMDb title id (tt plus 7 to 10 digits), taken from TMDB (movie imdb_id, or tv external_ids.imdb_id). It is the key OMDb is queried by. Null when TMDB has none or the sync has not fetched it.';

COMMENT ON COLUMN "public"."movies"."imdb_rating" IS
    'IMDb''s weighted user rating, 0 to 10, from OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known. Not critics.';

COMMENT ON COLUMN "public"."movies"."imdb_votes" IS
    'How many IMDb users voted behind imdb_rating; a low count means a noisy rating. From OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known.';

COMMENT ON COLUMN "public"."movies"."rt_score" IS
    'Rotten Tomatoes Tomatometer, 0 to 100: the percentage of critics'' reviews that are positive (not an average grade). From Wikidata''s Tomatometer statement (P444 by Rotten Tomatoes, method Tomatometer) when it has one, otherwise OMDb, an unofficial aggregator; a missing value from either never clears a stored one. Shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

COMMENT ON COLUMN "public"."movies"."metascore" IS
    'Metacritic''s weighted critic score, 0 to 100, from OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

COMMENT ON COLUMN "public"."movies"."scores_checked_at" IS
    'When OMDb was last asked for this title; null = never. The nightly sync refreshes the oldest first within a daily request budget; a title OMDb has no scores for still gets a time so it is not asked every night. OMDb is an unofficial aggregator.';

COMMENT ON COLUMN "public"."tv_shows"."imdb_id" IS
    'IMDb title id (tt plus 7 to 10 digits), taken from TMDB (movie imdb_id, or tv external_ids.imdb_id). It is the key OMDb is queried by. Null when TMDB has none or the sync has not fetched it.';

COMMENT ON COLUMN "public"."tv_shows"."imdb_rating" IS
    'IMDb''s weighted user rating, 0 to 10, from OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known. Not critics.';

COMMENT ON COLUMN "public"."tv_shows"."imdb_votes" IS
    'How many IMDb users voted behind imdb_rating; a low count means a noisy rating. From OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known.';

COMMENT ON COLUMN "public"."tv_shows"."rt_score" IS
    'Rotten Tomatoes Tomatometer, 0 to 100: the percentage of critics'' reviews that are positive (not an average grade). From Wikidata''s Tomatometer statement (P444 by Rotten Tomatoes, method Tomatometer) when it has one, otherwise OMDb, an unofficial aggregator; a missing value from either never clears a stored one. Shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

COMMENT ON COLUMN "public"."tv_shows"."metascore" IS
    'Metacritic''s weighted critic score, 0 to 100, from OMDb, an unofficial aggregator, and shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

COMMENT ON COLUMN "public"."tv_shows"."scores_checked_at" IS
    'When OMDb was last asked for this title; null = never. The nightly sync refreshes the oldest first within a daily request budget; a title OMDb has no scores for still gets a time so it is not asked every night. OMDb is an unofficial aggregator.';

COMMENT ON COLUMN "public"."tv_show_episodes"."imdb_id" IS
    'IMDb episode id (tt + 7..10 digits) from OMDb''s ?Season=N response; null when unknown.';

COMMENT ON COLUMN "public"."tv_show_episodes"."imdb_rating" IS
    'IMDb weighted user rating (0..10) from OMDb''s ?Season=N response; null when unknown or unrated.';

COMMENT ON COLUMN "public"."tv_show_episodes"."tmdb_rating" IS
    'TMDB community episode rating (0..10) from tv/{id}/season/{n}; null when unrated (vote_average = 0 or not fetched yet).';

COMMENT ON COLUMN "public"."tv_show_episodes"."tmdb_votes" IS
    'TMDB vote count (>= 0) from tv/{id}/season/{n}; null until synced.';

COMMENT ON COLUMN "public"."tv_show_seasons"."episodes_checked_at" IS
    'When watchlist-cron-sync (or the add flow) last fetched tv/{id}/season/{n} from TMDB with episode scores. Null on pre-migration seasons so settled seasons backfill once and then stay quiet.';

COMMENT ON COLUMN "public"."tv_show_seasons"."scores_checked_at" IS
    'When watchlist-cron-sync last asked OMDb (?i=<show_imdb_id>&Season=<n>) for this season''s episode IMDb ratings. Null means never asked; stamped even when OMDb has no entry so missing seasons are not retried every night.';

COMMENT ON COLUMN "public"."tv_shows"."library_state" IS
    'active, paused, hidden or stopped. paused: a break -- the series leaves Your Week but keeps its shelf. stopped: the owner stopped watching it. hidden: hidden from visitors, owner-only. active is the truth for every pre-existing row. Films have no paused state (movies_library_state_check allows active, hidden, stopped).';

COMMENT ON COLUMN "public"."movies"."collection_id" IS
    'TMDB belongs_to_collection.id, e.g. a franchise. Null when the film is in no collection or the sync has not fetched it yet.';

-- TMDB titles the owner marked "Not interested" on Watchlist News discovery,
-- kept in the database so the dismissal follows the owner across devices.
-- An answer is made, changed (a skip upgraded to "Not interested", or a skip
-- given again) or undone.
CREATE TABLE IF NOT EXISTS "public"."watchlist_dismissed_suggestions" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "media" "text" NOT NULL,
    "tmdb_id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reason" "text" DEFAULT 'not_interested' NOT NULL,
    "source" "text" DEFAULT 'unknown' NOT NULL,
    "answered_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "genre_ids" integer[],
    "original_language" "text",
    "release_year" smallint,
    CONSTRAINT "watchlist_dismissed_suggestions_media_check" CHECK (("media" = ANY (ARRAY['movie'::"text", 'tv'::"text"]))),
    CONSTRAINT "watchlist_dismissed_suggestions_tmdb_id_check" CHECK (("tmdb_id" > 0)),
    CONSTRAINT "watchlist_dismissed_suggestions_reason_check" CHECK (("reason" = ANY (ARRAY['not_interested'::"text", 'skip'::"text"]))),
    CONSTRAINT "watchlist_dismissed_suggestions_source_check" CHECK (("source" = ANY (ARRAY['coming_soon'::"text", 'you_might_like'::"text", 'likely_seen'::"text", 'franchise'::"text", 'unknown'::"text"]))),
    CONSTRAINT "watchlist_dismissed_suggestions_original_language_check" CHECK (("original_language" IS NULL OR "original_language" ~ '^[a-z]{2,3}$')),
    CONSTRAINT "watchlist_dismissed_suggestions_release_year_check" CHECK (("release_year" IS NULL OR "release_year" BETWEEN 1870 AND 2100)),
    CONSTRAINT "watchlist_dismissed_suggestions_genre_ids_check" CHECK (("genre_ids" IS NULL OR "cardinality"("genre_ids") > 0)),
    CONSTRAINT "watchlist_dismissed_suggestions_media_tmdb_id_key" UNIQUE ("media", "tmdb_id")
);

ALTER TABLE "public"."watchlist_dismissed_suggestions" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_dismissed_suggestions" IS
    'TMDB titles the owner marked "Not interested" on Watchlist News discovery. Identity is media + tmdb_id because TMDB film and show ids can collide. Public read so the public page hides the same suggestions; writes are admin only. reason: not_interested hides the title everywhere, skip (bulk "Skip these", formerly "None of these") hides it from suggestion lists for 90 days, a window the client applies. source: where the answer was given, unknown for rows from before it was recorded. answered_at: when the current answer was given; unlike created_at it moves when the answer changes. genre_ids, original_language, release_year: the title''s TMDB genre ids, original language and release year when the writer knew them; kept across later answers.';

ALTER TABLE "public"."watchlist_dismissed_suggestions" ENABLE ROW LEVEL SECURITY;

-- Public read, like the rest of the watchlist: a TMDB id and a media type, the
-- answer, and the title's public TMDB genres, language and year; nothing
-- private. Writes are admin only: insert, update (an upsert changing the
-- answer) and delete.
CREATE POLICY "Public Read Access" ON "public"."watchlist_dismissed_suggestions" FOR SELECT TO "anon", "authenticated" USING (true);

CREATE POLICY "Admin insert" ON "public"."watchlist_dismissed_suggestions" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."watchlist_dismissed_suggestions" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."watchlist_dismissed_suggestions" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- A fresh table starts from the image's default of ALL for anon and
-- authenticated, so the REVOKE is load-bearing: TRUNCATE is not filtered by
-- RLS and the grant is the only barrier. The identity column needs no
-- sequence grant.
REVOKE ALL ON TABLE "public"."watchlist_dismissed_suggestions" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_dismissed_suggestions" TO "anon";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."watchlist_dismissed_suggestions" TO "authenticated";

GRANT ALL ON TABLE "public"."watchlist_dismissed_suggestions" TO "service_role";

-- Stable ID ranges keep an edit or expiry from shifting every subsequent block.
-- Each response lists every current block, with a null payload for a cache hit.
CREATE OR REPLACE FUNCTION "public"."discovery_feedback"("p_cutoff" timestamptz, "p_known" text[])
    RETURNS json
    LANGUAGE sql STABLE SECURITY INVOKER
    SET search_path = ''
    SET timezone = 'UTC'
    AS $$
WITH active AS (
    SELECT id / 128 AS block, id, media, tmdb_id, reason, source, answered_at,
           genre_ids, original_language, release_year
    FROM public.watchlist_dismissed_suggestions
    WHERE reason = 'not_interested' OR answered_at > p_cutoff
), entries AS (
    SELECT block, id, reason,
           json_build_array(media || ':' || tmdb_id, source, answered_at,
                            genre_ids, original_language, release_year) AS entry
    FROM active WHERE reason = 'not_interested'
    UNION ALL
    SELECT block, min(id), 'skip',
           json_build_array(media, source, answered_at, array_agg(tmdb_id ORDER BY id))
    FROM active WHERE reason = 'skip'
    GROUP BY block, media, source, answered_at
), blocks AS (
    SELECT block, json_build_object(
        'dismissed', coalesce(json_agg(entry ORDER BY id) FILTER (WHERE reason = 'not_interested'), '[]'::json),
        'skips', coalesce(json_agg(entry ORDER BY id) FILTER (WHERE reason = 'skip'), '[]'::json)
    ) AS payload
    FROM entries GROUP BY block
), tagged AS MATERIALIZED (
    SELECT block, md5(payload::text) AS token, payload FROM blocks
)
SELECT coalesce(json_agg(json_build_array(token,
    CASE WHEN token = ANY(p_known) THEN NULL ELSE payload END
) ORDER BY block), '[]'::json)
FROM tagged;
$$;

ALTER FUNCTION "public"."discovery_feedback"(timestamptz, text[]) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."discovery_feedback"(timestamptz, text[]) FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."discovery_feedback"(timestamptz, text[]) TO "anon", "authenticated", "service_role";

-- An upsert can never weaken an answer. Two devices can upsert out of order, so
-- a stale device must not overwrite a newer or stronger answer. The client
-- already merges this way; the table agrees so the rule holds for any writer.
-- Rank: not_interested outranks skip. The row keeps its current answer when the
-- incoming reason ranks lower, or ranks equal and is older. Equal rank and
-- equal time takes the incoming row. The title's facts (genre_ids,
-- original_language, release_year) describe the title, not the answer, so a
-- write never loses them: a null incoming fact keeps the stored one, and facts
-- arriving with a weaker answer are still stored while the stronger answer
-- (reason, source, answered_at) is kept.
CREATE OR REPLACE FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SECURITY INVOKER
    SET "search_path" TO ''
    AS $$
DECLARE
  old_rank integer := CASE OLD.reason WHEN 'not_interested' THEN 2 ELSE 1 END;
  new_rank integer := CASE NEW.reason WHEN 'not_interested' THEN 2 ELSE 1 END;
BEGIN
  NEW.genre_ids := COALESCE(NEW.genre_ids, OLD.genre_ids);
  NEW.original_language := COALESCE(NEW.original_language, OLD.original_language);
  NEW.release_year := COALESCE(NEW.release_year, OLD.release_year);
  IF new_rank < old_rank OR (new_rank = old_rank AND NEW.answered_at < OLD.answered_at) THEN
    NEW.reason := OLD.reason;
    NEW.source := OLD.source;
    NEW.answered_at := OLD.answered_at;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"() OWNER TO "postgres";

-- Trigger-only: nothing calls it directly, so no role needs EXECUTE.
REVOKE EXECUTE ON FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"() FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"() FROM "authenticated";

DROP TRIGGER IF EXISTS "tr_watchlist_dismissed_suggestions_keep_stronger" ON "public"."watchlist_dismissed_suggestions";

CREATE TRIGGER "tr_watchlist_dismissed_suggestions_keep_stronger" BEFORE UPDATE ON "public"."watchlist_dismissed_suggestions" FOR EACH ROW EXECUTE FUNCTION "public"."watchlist_dismissed_suggestions_keep_stronger"();

-- TMDB titles the owner said they have NOT seen, answered under Discover's
-- "Have you already watched?". Kept apart from watchlist_dismissed_suggestions
-- on purpose: "not seen" and "not interested" are different answers and must
-- not overwrite each other. Insert and delete only: an answer is made or
-- undone, never edited.
CREATE TABLE IF NOT EXISTS "public"."watchlist_not_seen" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "media" "text" NOT NULL,
    "tmdb_id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "watchlist_not_seen_media_check" CHECK (("media" = ANY (ARRAY['movie'::"text", 'tv'::"text"]))),
    CONSTRAINT "watchlist_not_seen_tmdb_id_check" CHECK (("tmdb_id" > 0)),
    CONSTRAINT "watchlist_not_seen_media_tmdb_id_key" UNIQUE ("media", "tmdb_id")
);

ALTER TABLE "public"."watchlist_not_seen" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_not_seen" IS
    'TMDB titles the owner said they have not seen, from Discover''s "Have you already watched?". Kept apart from watchlist_dismissed_suggestions because not seen and not interested are different answers. Identity is media + tmdb_id because TMDB film and show ids can collide. Public read so the public page stops asking about the same titles; writes are admin only.';

ALTER TABLE "public"."watchlist_not_seen" ENABLE ROW LEVEL SECURITY;

-- Public read, like the rest of the watchlist: a TMDB id and a media type,
-- nothing private. No UPDATE policy -- rows are inserted or deleted.
DROP POLICY IF EXISTS "Public Read Access" ON "public"."watchlist_not_seen";
CREATE POLICY "Public Read Access" ON "public"."watchlist_not_seen" FOR SELECT TO "anon", "authenticated" USING (true);

DROP POLICY IF EXISTS "Admin insert" ON "public"."watchlist_not_seen";
CREATE POLICY "Admin insert" ON "public"."watchlist_not_seen" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin delete" ON "public"."watchlist_not_seen";
CREATE POLICY "Admin delete" ON "public"."watchlist_not_seen" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- A fresh table starts from the image's default of ALL for anon and
-- authenticated, so the REVOKE is load-bearing: TRUNCATE is not filtered by
-- RLS and the grant is the only barrier. The identity column needs no
-- sequence grant.
REVOKE ALL ON TABLE "public"."watchlist_not_seen" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_not_seen" TO "anon";

GRANT SELECT, INSERT, DELETE ON TABLE "public"."watchlist_not_seen" TO "authenticated";

GRANT ALL ON TABLE "public"."watchlist_not_seen" TO "service_role";

-- The owner's personal scores. Publicly readable since 2026-11-18 (the owner's
-- choice, reversing the earlier owner-only read); written only by the admin.
-- Kept in their own table rather than as columns on the watchlist tables so the
-- read and write rules can differ from them. One row per rated target;
-- exactly one of the four target columns is set. The UNIQUE constraints back
-- client upserts (onConflict on each column) and index the foreign keys.
-- No updated_at trigger exists in 01_functions.sql, so the client sets it.
CREATE TABLE IF NOT EXISTS "public"."watchlist_ratings" (
    "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "movie_id" integer REFERENCES "public"."movies"("id") ON DELETE CASCADE,
    "tv_show_id" integer REFERENCES "public"."tv_shows"("id") ON DELETE CASCADE,
    "season_id" integer REFERENCES "public"."tv_show_seasons"("id") ON DELETE CASCADE,
    "episode_id" integer REFERENCES "public"."tv_show_episodes"("id") ON DELETE CASCADE,
    "rating" numeric NOT NULL,
    "rated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "watchlist_ratings_rating_check" CHECK (("rating" BETWEEN 0.5 AND 10 AND mod("rating", 0.5) = 0)),
    CONSTRAINT "watchlist_ratings_one_target_check" CHECK (num_nonnulls("movie_id", "tv_show_id", "season_id", "episode_id") = 1),
    CONSTRAINT "watchlist_ratings_movie_id_key" UNIQUE ("movie_id"),
    CONSTRAINT "watchlist_ratings_tv_show_id_key" UNIQUE ("tv_show_id"),
    CONSTRAINT "watchlist_ratings_season_id_key" UNIQUE ("season_id"),
    CONSTRAINT "watchlist_ratings_episode_id_key" UNIQUE ("episode_id")
);

ALTER TABLE "public"."watchlist_ratings" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_ratings" IS
    'The owner''s scores for films, shows, seasons and episodes; publicly readable since 2026-11-18 (the owner''s choice), written only by the admin; exactly one target per row.';

COMMENT ON COLUMN "public"."watchlist_ratings"."rated_at" IS
    'When the score was first given (or imported from Trakt). Preserved when the rating is later edited, unlike updated_at.';

ALTER TABLE "public"."watchlist_ratings" ENABLE ROW LEVEL SECURITY;

-- Public read, deliberately: the owner chose to publish their scores. Writes
-- stay admin only through the three policies below.
CREATE POLICY "Public Read Access" ON "public"."watchlist_ratings" FOR SELECT TO "anon", "authenticated" USING (true);

CREATE POLICY "Admin insert" ON "public"."watchlist_ratings" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."watchlist_ratings" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."watchlist_ratings" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- anon holds SELECT only: TRUNCATE is not filtered by RLS, so the grant is the
-- only barrier to anon writing or truncating. The identity column needs no
-- sequence grant.
REVOKE ALL ON TABLE "public"."watchlist_ratings" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_ratings" TO "anon";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."watchlist_ratings" TO "authenticated";

GRANT ALL ON TABLE "public"."watchlist_ratings" TO "service_role";

-- Latest episode watch date per series, so the Library can sort finished
-- series by when they were watched. security_invoker keeps the underlying
-- RLS in force; tv_show_episodes.watched_at is already public-read, so this
-- exposes nothing new.
CREATE OR REPLACE VIEW "public"."watchlist_show_last_watched" WITH (security_invoker = true) AS
SELECT s.tv_show_id,
       max(e.watched_at) AS last_watched_at
FROM   "public"."tv_show_episodes" e
JOIN   "public"."tv_show_seasons"  s ON s.id = e.season_id
WHERE  e.watched_at IS NOT NULL
GROUP  BY s.tv_show_id;

COMMENT ON VIEW "public"."watchlist_show_last_watched" IS
    'The most recent episode watched_at per series, for sorting finished series by when they were watched. Series with no dated watch are absent. security_invoker; public read, like the episode table beneath it.';

REVOKE ALL ON TABLE "public"."watchlist_show_last_watched" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_show_last_watched" TO "anon", "authenticated";

-- Keep each series on a single API row. Each episode column uses the same order,
-- including nulls, so the browser can restore every episode by position.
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

REVOKE ALL ON TABLE "public"."watchlist_tv_library" FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT SELECT ON TABLE "public"."watchlist_tv_library" TO "anon", "authenticated";

COMMENT ON COLUMN "public"."movies"."last_activity_at" IS
    'Owner-activity timestamp: set when the film is added, and bumped when watched, watched_at or library_state changes (touch_last_activity_at()). Never moved by watchlist-cron-sync or the scores refresh, which is why it is not updated_at. NULL means no owner action since this column was added (existing rows are not backfilled).';

COMMENT ON COLUMN "public"."tv_shows"."last_activity_at" IS
    'Owner-activity timestamp: set when the show is added, and bumped when library_state changes (touch_last_activity_at()) or an episode is marked or unmarked watched (touch_show_last_activity_from_episode()). Never moved by watchlist-cron-sync, which inserts newly aired episodes and rewrites metadata, nor by the scores refresh. NULL means no owner action since this column was added (existing rows are not backfilled).';

COMMENT ON COLUMN "public"."movies"."rt_id" IS
    'Rotten Tomatoes page path (m/<slug> or tv/<slug>) from Wikidata P1258, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the RT score pill to https://www.rottentomatoes.com/<rt_id>. Null = Wikidata has none; the pill then links to an RT search.';

COMMENT ON COLUMN "public"."movies"."metacritic_id" IS
    'Metacritic page path (movie/<slug> or tv/<slug>) from Wikidata P1712, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the Metacritic score pill to https://www.metacritic.com/<metacritic_id>/. Null = Wikidata has none; the pill then links to a Metacritic search.';

COMMENT ON COLUMN "public"."tv_shows"."rt_id" IS
    'Rotten Tomatoes page path (m/<slug> or tv/<slug>) from Wikidata P1258, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the RT score pill to https://www.rottentomatoes.com/<rt_id>. Null = Wikidata has none; the pill then links to an RT search.';

COMMENT ON COLUMN "public"."tv_shows"."metacritic_id" IS
    'Metacritic page path (movie/<slug> or tv/<slug>) from Wikidata P1712, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the Metacritic score pill to https://www.metacritic.com/<metacritic_id>/. Null = Wikidata has none; the pill then links to a Metacritic search.';

-- Cached list of every part of each TMDB collection
-- with a visible library film, refreshed nightly by watchlist-cron-sync so
-- Discover's "Have you already watched?" walk reads one table instead of one
-- tmdb-proxy call per collection. TMDB catalogue data only; public read, and
-- only service_role writes.
CREATE TABLE IF NOT EXISTS "public"."watchlist_collection_parts" (
    "collection_id" integer NOT NULL,
    "tmdb_id" integer NOT NULL,
    "title" "text" NOT NULL,
    "release_date" "date",
    "poster_path" "text",
    "synced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "watchlist_collection_parts_pkey" PRIMARY KEY ("collection_id", "tmdb_id"),
    CONSTRAINT "watchlist_collection_parts_collection_id_pos" CHECK ("collection_id" > 0),
    CONSTRAINT "watchlist_collection_parts_tmdb_id_pos" CHECK ("tmdb_id" > 0),
    CONSTRAINT "watchlist_collection_parts_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 300)
);

ALTER TABLE "public"."watchlist_collection_parts" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_collection_parts" IS
    'Nightly-synced cache of every part of each TMDB film collection with a visible film in the library, read by Discover''s collection walk in place of one tmdb-proxy call per collection. Public read; service_role write only.';

ALTER TABLE "public"."watchlist_collection_parts" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."watchlist_collection_parts"
    FOR SELECT TO "anon", "authenticated" USING (true);

REVOKE ALL ON TABLE "public"."watchlist_collection_parts" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_collection_parts" TO "anon", "authenticated";

GRANT ALL ON TABLE "public"."watchlist_collection_parts" TO "service_role";

-- Nightly cache of tmdb-proxy's two Wikidata lookups (wikidata/tv-spinoffs and
-- wikidata/film-universes), refreshed by watchlist-cron-sync so Discover and
-- Franchises read one row instead of calling the proxy. Wikidata/TMDB
-- catalogue data only; seed_ids are TMDB ids of visible TV shows, already
-- public. Public read, and only service_role writes.
CREATE TABLE IF NOT EXISTS "public"."watchlist_wikidata_cache" (
    "lookup" "text" NOT NULL,
    "seed_ids" integer[] DEFAULT '{}' NOT NULL,
    "results" "jsonb" NOT NULL,
    "synced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "watchlist_wikidata_cache_pkey" PRIMARY KEY ("lookup"),
    CONSTRAINT "watchlist_wikidata_cache_lookup_check" CHECK ("lookup" IN ('tv-spinoffs', 'film-universes')),
    CONSTRAINT "watchlist_wikidata_cache_seed_ids_max" CHECK (cardinality("seed_ids") <= 1000),
    CONSTRAINT "watchlist_wikidata_cache_seed_ids_pos" CHECK (0 < ALL ("seed_ids")),
    CONSTRAINT "watchlist_wikidata_cache_film_universes_no_seeds" CHECK ("lookup" <> 'film-universes' OR cardinality("seed_ids") = 0),
    CONSTRAINT "watchlist_wikidata_cache_results_array" CHECK (jsonb_typeof("results") = 'array')
);

ALTER TABLE "public"."watchlist_wikidata_cache" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_wikidata_cache" IS
    'Nightly cache of tmdb-proxy''s Wikidata lookups (TV spin-off links for the visitor''s exact seed list, and shared film universe members), read by Discover and Franchises in place of the proxy call. Public read; service_role write only.';

ALTER TABLE "public"."watchlist_wikidata_cache" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."watchlist_wikidata_cache"
    FOR SELECT TO "anon", "authenticated" USING (true);

REVOKE ALL ON TABLE "public"."watchlist_wikidata_cache" FROM PUBLIC, "anon", "authenticated";

GRANT SELECT ON TABLE "public"."watchlist_wikidata_cache" TO "anon", "authenticated";

GRANT ALL ON TABLE "public"."watchlist_wikidata_cache" TO "service_role";

-- Cron-only atomic prune RPCs for watchlist-cron-sync. Both check watched and
-- watchlist_ratings state inside the single DELETE statement so a concurrent
-- watch or rating cannot be lost between read and delete. SECURITY INVOKER
-- with an empty search_path; EXECUTE is granted only to service_role.
CREATE OR REPLACE FUNCTION "public"."prune_unowned_tv_episodes"(p_ids integer[])
    RETURNS integer[]
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_deleted integer[];
BEGIN
  PERFORM 1
  FROM public.tv_show_episodes e
  WHERE e.id = ANY (p_ids)
  ORDER BY e.id
  FOR UPDATE;

  WITH deleted AS (
    DELETE FROM public.tv_show_episodes e
    WHERE e.id = ANY (p_ids)
      AND COALESCE(e.watched, false) = false
      AND NOT EXISTS (
        SELECT 1
        FROM public.watchlist_ratings r
        WHERE r.episode_id = e.id
      )
    RETURNING e.id
  )
  SELECT COALESCE(array_agg(deleted.id), ARRAY[]::integer[])
  INTO v_deleted
  FROM deleted;

  RETURN v_deleted;
END;
$$;

ALTER FUNCTION "public"."prune_unowned_tv_episodes"(integer[]) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."prune_unowned_tv_episodes"(integer[]) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."prune_unowned_tv_episodes"(integer[]) TO "service_role";

CREATE OR REPLACE FUNCTION "public"."prune_unowned_tv_seasons"(p_ids integer[])
    RETURNS integer[]
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_deleted integer[];
BEGIN
  -- Lock child episodes then parent seasons in id order, matching
  -- tr_update_season_watched's lock order to prevent deadlocks while
  -- serialising against concurrent watches and FK FOR KEY SHARE inserts.
  PERFORM 1
  FROM public.tv_show_episodes e
  WHERE e.season_id = ANY (p_ids)
  ORDER BY e.id
  FOR UPDATE;

  PERFORM 1
  FROM public.tv_show_seasons s
  WHERE s.id = ANY (p_ids)
  ORDER BY s.id
  FOR UPDATE;

  WITH deleted AS (
    DELETE FROM public.tv_show_seasons s
    WHERE s.id = ANY (p_ids)
      AND NOT EXISTS (
        SELECT 1
        FROM public.tv_show_episodes e
        WHERE e.season_id = s.id
          AND e.watched IS TRUE
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.watchlist_ratings r
        WHERE r.season_id = s.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.tv_show_episodes e
        JOIN public.watchlist_ratings r ON r.episode_id = e.id
        WHERE e.season_id = s.id
      )
    RETURNING s.id
  )
  SELECT COALESCE(array_agg(deleted.id), ARRAY[]::integer[])
  INTO v_deleted
  FROM deleted;

  RETURN v_deleted;
END;
$$;

ALTER FUNCTION "public"."prune_unowned_tv_seasons"(integer[]) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."prune_unowned_tv_seasons"(integer[]) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."prune_unowned_tv_seasons"(integer[]) TO "service_role";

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

-- Cron-only RPC for watchlist-cron-sync's critic-links pass: one round trip per
-- nightly run writes only changed rows (the edge function has a 2s CPU budget,
-- so ~2,000 single-row updates are not an option). rt_score is COALESCEd so a
-- title Wikidata has no Tomatometer for keeps OMDb's. Each argument is a jsonb
-- array of {imdb_id, rt_id, metacritic_id, rt_score}; returns rows updated.
CREATE OR REPLACE FUNCTION "public"."set_critic_links"(
    p_movies jsonb,
    p_shows jsonb
)
    RETURNS integer
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_total integer := 0;
  v_rows integer;
BEGIN
  IF jsonb_typeof(p_movies) = 'array' AND jsonb_array_length(p_movies) > 0 THEN
    UPDATE public.movies m
    SET rt_id = x.rt_id,
        metacritic_id = x.metacritic_id,
        rt_score = COALESCE(x.rt_score, m.rt_score)
    FROM jsonb_to_recordset(p_movies) AS x(
      imdb_id text,
      rt_id text,
      metacritic_id text,
      rt_score smallint
    )
    WHERE m.imdb_id = x.imdb_id
      AND (
        m.rt_id IS DISTINCT FROM x.rt_id
        OR m.metacritic_id IS DISTINCT FROM x.metacritic_id
        OR (x.rt_score IS NOT NULL AND m.rt_score IS DISTINCT FROM x.rt_score)
      );
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  IF jsonb_typeof(p_shows) = 'array' AND jsonb_array_length(p_shows) > 0 THEN
    UPDATE public.tv_shows t
    SET rt_id = x.rt_id,
        metacritic_id = x.metacritic_id,
        rt_score = COALESCE(x.rt_score, t.rt_score)
    FROM jsonb_to_recordset(p_shows) AS x(
      imdb_id text,
      rt_id text,
      metacritic_id text,
      rt_score smallint
    )
    WHERE t.imdb_id = x.imdb_id
      AND (
        t.rt_id IS DISTINCT FROM x.rt_id
        OR t.metacritic_id IS DISTINCT FROM x.metacritic_id
        OR (x.rt_score IS NOT NULL AND t.rt_score IS DISTINCT FROM x.rt_score)
      );
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  RETURN v_total;
END;
$$;

ALTER FUNCTION "public"."set_critic_links"(jsonb, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_critic_links"(jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_critic_links"(jsonb, jsonb) TO "service_role";

-- Update one custom franchise membership against the row's current array.
-- A single UPDATE serializes concurrent edits so one device cannot replace
-- memberships added on another device from a stale client snapshot.
CREATE OR REPLACE FUNCTION "public"."edit_watchlist_franchise_membership"(
  p_media_type text, p_id integer, p_name text, p_add boolean
)
RETURNS text[]
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_name text := pg_catalog.btrim(p_name);
  v_memberships text[];
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL OR p_id <= 0 OR p_add IS NULL
     OR v_name IS NULL OR pg_catalog.char_length(v_name) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Invalid franchise membership' USING ERRCODE = '22023';
  END IF;

  IF p_media_type = 'movie' THEN
    UPDATE public.movies
    SET additional_franchises = CASE
      WHEN p_add AND NOT (v_name = ANY (additional_franchises))
        THEN pg_catalog.array_append(additional_franchises, v_name)
      WHEN NOT p_add THEN pg_catalog.array_remove(additional_franchises, v_name)
      ELSE additional_franchises
    END
    WHERE id = p_id
    RETURNING additional_franchises INTO v_memberships;
  ELSIF p_media_type = 'tv' THEN
    UPDATE public.tv_shows
    SET additional_franchises = CASE
      WHEN p_add AND NOT (v_name = ANY (additional_franchises))
        THEN pg_catalog.array_append(additional_franchises, v_name)
      WHEN NOT p_add THEN pg_catalog.array_remove(additional_franchises, v_name)
      ELSE additional_franchises
    END
    WHERE id = p_id
    RETURNING additional_franchises INTO v_memberships;
  ELSE
    RAISE EXCEPTION 'Invalid media type' USING ERRCODE = '22023';
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Title not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_memberships;
END;
$$;

ALTER FUNCTION "public"."edit_watchlist_franchise_membership"(text, integer, text, boolean) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."edit_watchlist_franchise_membership"(text, integer, text, boolean) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."edit_watchlist_franchise_membership"(text, integer, text, boolean) TO "authenticated";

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

COMMENT ON COLUMN "public"."tv_shows"."joined_shows" IS
    'TMDB shows joined to this title as its later seasons, in season order: [{tmdb_id, title, first_season, was?}]. Season numbers from first_season up to the next entry come from that show; was holds what the show had as a title of its own. Written by join_tv_show and part_tv_show; read by watchlist-cron-sync.';

CREATE TABLE IF NOT EXISTS "public"."watchlist_subscriptions" (
    "platform" "text" PRIMARY KEY,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "watchlist_subscriptions_platform_check" CHECK (
        "platform" = ANY (ARRAY[
            'Netflix'::"text",
            'Disney+'::"text",
            'Prime Video'::"text",
            'Apple TV+'::"text",
            'BBC iPlayer'::"text",
            'ITVX'::"text",
            'NOW'::"text",
            'Paramount+'::"text",
            'Channel 4'::"text",
            'Crunchyroll'::"text"
        ])
    )
);

ALTER TABLE "public"."watchlist_subscriptions" OWNER TO "postgres";

COMMENT ON TABLE "public"."watchlist_subscriptions" IS
    'Streaming services the site owner subscribes to (plus optional free UK TV services). Owner-only; visitors see raw platform badges without subscription overrides.';

ALTER TABLE "public"."watchlist_subscriptions" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin read watchlist_subscriptions"
    ON "public"."watchlist_subscriptions"
    FOR SELECT
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert watchlist_subscriptions"
    ON "public"."watchlist_subscriptions"
    FOR INSERT
    TO "authenticated"
    WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete watchlist_subscriptions"
    ON "public"."watchlist_subscriptions"
    FOR DELETE
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."watchlist_subscriptions" FROM PUBLIC, "anon";
REVOKE ALL ON TABLE "public"."watchlist_subscriptions" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."watchlist_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."watchlist_subscriptions" TO "service_role";

CREATE OR REPLACE FUNCTION "public"."set_watch_links"(
    p_movies jsonb,
    p_shows jsonb
)
    RETURNS integer
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_total integer := 0;
  v_rows integer;
BEGIN
  IF jsonb_typeof(p_movies) = 'array' AND jsonb_array_length(p_movies) > 0 THEN
    UPDATE public.movies m
    SET watch_links = m.watch_links || x.watch_links
    FROM jsonb_to_recordset(p_movies) AS x(
      imdb_id text,
      watch_links jsonb
    )
    WHERE m.imdb_id = x.imdb_id
      AND jsonb_typeof(x.watch_links) = 'object'
      AND x.watch_links <> '{}'::jsonb
      AND m.watch_links IS DISTINCT FROM (m.watch_links || x.watch_links);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  IF jsonb_typeof(p_shows) = 'array' AND jsonb_array_length(p_shows) > 0 THEN
    UPDATE public.tv_shows t
    SET watch_links = t.watch_links || x.watch_links
    FROM jsonb_to_recordset(p_shows) AS x(
      imdb_id text,
      watch_links jsonb
    )
    WHERE t.imdb_id = x.imdb_id
      AND jsonb_typeof(x.watch_links) = 'object'
      AND x.watch_links <> '{}'::jsonb
      AND t.watch_links IS DISTINCT FROM (t.watch_links || x.watch_links);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  RETURN v_total;
END;
$$;

ALTER FUNCTION "public"."set_watch_links"(jsonb, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_watch_links"(jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_watch_links"(jsonb, jsonb) TO "service_role";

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
