-- News section: a registry of feeds, the headlines pulled from them, and two
-- AI model catalogues (OpenRouter, LMArena). All public read; the news-sync edge
-- function writes with the service role, admins may edit by hand.

CREATE TABLE IF NOT EXISTS "public"."news_sources" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "topic" "text" DEFAULT 'ai' NOT NULL,
    "feed_url" "text" NOT NULL,
    "site_url" "text",
    "enabled" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "news_sources_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "news_sources_id_check" CHECK ("id" ~ '^[a-z0-9-]+$'),
    CONSTRAINT "news_sources_topic_check" CHECK ("topic" ~ '^[a-z0-9-]+$'),
    CONSTRAINT "news_sources_feed_url_check" CHECK ("feed_url" ~ '^https://')
);

CREATE TABLE IF NOT EXISTS "public"."news_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "source_id" "text" NOT NULL,
    "title" "text" NOT NULL,
    "url" "text" NOT NULL,
    "summary" "text",
    "published_at" timestamp with time zone,
    "first_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "news_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "news_items_url_key" UNIQUE ("url"),
    CONSTRAINT "news_items_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "public"."news_sources"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "news_items_published_at_idx" ON "public"."news_items" ("published_at" DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS "news_items_source_id_idx" ON "public"."news_items" ("source_id");

-- Mirrored from OpenRouter; id is the OpenRouter slug.
CREATE TABLE IF NOT EXISTS "public"."ai_models" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "author" "text" NOT NULL,
    "listed_at" timestamp with time zone,
    "context_length" integer,
    "input_usd_per_mtok" numeric,
    "output_usd_per_mtok" numeric,
    "is_open_weight" boolean DEFAULT false NOT NULL,
    "hugging_face_id" "text",
    "license" "text", -- Hugging Face model card licence (SPDX id or name); null for closed models
    "parameters_b" numeric, -- billions of stored weights
    "mixture_of_experts" boolean, -- from the Hugging Face config; null when it could not be read
    "hf_checked_at" timestamp with time zone, -- last definitive Hugging Face answer (2xx or 401/403/404/410), so refused repos are not re-asked every run
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ai_models_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ai_models_listed_at_idx" ON "public"."ai_models" ("listed_at" DESC NULLS LAST);

COMMENT ON COLUMN "public"."ai_models"."hf_checked_at" IS
  'Last definitive Hugging Face answer for hugging_face_id (2xx or 401/403/404/410); null = never asked.';
COMMENT ON COLUMN "public"."ai_models"."mixture_of_experts" IS
  'From the Hugging Face config: true when it lists more than one expert, false when it does not; null = config not readable.';

-- LMArena leaderboard rows.
CREATE TABLE IF NOT EXISTS "public"."ai_arena_scores" (
    "arena" "text" NOT NULL,
    "model_name" "text" NOT NULL,
    "organization" "text",
    "license" "text",
    "rating" numeric NOT NULL,
    "rating_lower" numeric,
    "rating_upper" numeric,
    "votes" integer,
    "rank" integer,
    "published_on" "date",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ai_arena_scores_pkey" PRIMARY KEY ("arena", "model_name")
);

-- When each source last refreshed successfully; the page shows the oldest.
CREATE TABLE IF NOT EXISTS "public"."news_sync_status" (
    "source" "text" NOT NULL,
    "synced_at" timestamp with time zone NOT NULL,
    CONSTRAINT "news_sync_status_pkey" PRIMARY KEY ("source")
);

COMMENT ON TABLE "public"."news_sync_status" IS
  'Last successful news-sync refresh per source: models, arena:<board>, feed:<news_sources.id>.';

ALTER TABLE "public"."news_sources" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read news_sources" ON "public"."news_sources";
CREATE POLICY "Public read news_sources" ON "public"."news_sources"
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin insert news_sources" ON "public"."news_sources";
CREATE POLICY "Admin insert news_sources" ON "public"."news_sources"
    FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin update news_sources" ON "public"."news_sources";
CREATE POLICY "Admin update news_sources" ON "public"."news_sources"
    FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin delete news_sources" ON "public"."news_sources";
CREATE POLICY "Admin delete news_sources" ON "public"."news_sources"
    FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."news_sources" FROM "anon";
GRANT SELECT ON TABLE "public"."news_sources" TO "anon";
REVOKE ALL ON TABLE "public"."news_sources" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."news_sources" TO "authenticated";
GRANT ALL ON TABLE "public"."news_sources" TO "service_role";

ALTER TABLE "public"."news_items" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read news_items" ON "public"."news_items";
CREATE POLICY "Public read news_items" ON "public"."news_items"
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin insert news_items" ON "public"."news_items";
CREATE POLICY "Admin insert news_items" ON "public"."news_items"
    FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin update news_items" ON "public"."news_items";
CREATE POLICY "Admin update news_items" ON "public"."news_items"
    FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin delete news_items" ON "public"."news_items";
CREATE POLICY "Admin delete news_items" ON "public"."news_items"
    FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."news_items" FROM "anon";
GRANT SELECT ON TABLE "public"."news_items" TO "anon";
REVOKE ALL ON TABLE "public"."news_items" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."news_items" TO "authenticated";
GRANT ALL ON TABLE "public"."news_items" TO "service_role";

ALTER TABLE "public"."ai_models" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ai_models" ON "public"."ai_models";
CREATE POLICY "Public read ai_models" ON "public"."ai_models"
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin insert ai_models" ON "public"."ai_models";
CREATE POLICY "Admin insert ai_models" ON "public"."ai_models"
    FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin update ai_models" ON "public"."ai_models";
CREATE POLICY "Admin update ai_models" ON "public"."ai_models"
    FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin delete ai_models" ON "public"."ai_models";
CREATE POLICY "Admin delete ai_models" ON "public"."ai_models"
    FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."ai_models" FROM "anon";
GRANT SELECT ON TABLE "public"."ai_models" TO "anon";
REVOKE ALL ON TABLE "public"."ai_models" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."ai_models" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_models" TO "service_role";

ALTER TABLE "public"."ai_arena_scores" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ai_arena_scores" ON "public"."ai_arena_scores";
CREATE POLICY "Public read ai_arena_scores" ON "public"."ai_arena_scores"
    FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admin insert ai_arena_scores" ON "public"."ai_arena_scores";
CREATE POLICY "Admin insert ai_arena_scores" ON "public"."ai_arena_scores"
    FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin update ai_arena_scores" ON "public"."ai_arena_scores";
CREATE POLICY "Admin update ai_arena_scores" ON "public"."ai_arena_scores"
    FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

DROP POLICY IF EXISTS "Admin delete ai_arena_scores" ON "public"."ai_arena_scores";
CREATE POLICY "Admin delete ai_arena_scores" ON "public"."ai_arena_scores"
    FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."ai_arena_scores" FROM "anon";
GRANT SELECT ON TABLE "public"."ai_arena_scores" TO "anon";
REVOKE ALL ON TABLE "public"."ai_arena_scores" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."ai_arena_scores" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_arena_scores" TO "service_role";

ALTER TABLE "public"."news_sync_status" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read news_sync_status" ON "public"."news_sync_status";
CREATE POLICY "Public read news_sync_status" ON "public"."news_sync_status"
    FOR SELECT USING (true);

-- Written by news-sync with the service role alone, so nobody else may write.
REVOKE ALL ON TABLE "public"."news_sync_status" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."news_sync_status" TO "anon", "authenticated";
GRANT ALL ON TABLE "public"."news_sync_status" TO "service_role";
