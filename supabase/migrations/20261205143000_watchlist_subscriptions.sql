-- Owner-only streaming subscriptions and multi-platform tracking on movies and
-- tv_shows. Declarative copy: supabase/schemas/20_watchlist.sql.

BEGIN;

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
GRANT SELECT, INSERT, DELETE ON TABLE "public"."watchlist_subscriptions" TO "authenticated", "service_role";

ALTER TABLE "public"."movies"
    ADD COLUMN IF NOT EXISTS "platforms" "text"[],
    ADD CONSTRAINT "movies_platforms_check" CHECK (
        "platforms" IS NULL
        OR (cardinality("platforms") <= 10 AND array_position("platforms", NULL) IS NULL)
    );

ALTER TABLE "public"."tv_shows"
    ADD COLUMN IF NOT EXISTS "platforms" "text"[],
    ADD CONSTRAINT "tv_shows_platforms_check" CHECK (
        "platforms" IS NULL
        OR (cardinality("platforms") <= 10 AND array_position("platforms", NULL) IS NULL)
    );

COMMENT ON COLUMN "public"."movies"."platforms" IS
    'All matched UK streaming platforms from TMDB watch/providers in allowlist order. Null until synced; platform remains the primary display value.';

COMMENT ON COLUMN "public"."tv_shows"."platforms" IS
    'All matched UK streaming platforms from TMDB watch/providers in allowlist order. Null until synced; platform remains the primary display value.';

-- Keep the library publicly readable without granting anon writes or TRUNCATE.
REVOKE ALL ON TABLE "public"."movies" FROM PUBLIC, "anon";
REVOKE ALL ON TABLE "public"."tv_shows" FROM PUBLIC, "anon";
GRANT SELECT ON TABLE "public"."movies" TO "anon";
GRANT SELECT ON TABLE "public"."tv_shows" TO "anon";

COMMIT;
