-- When each News source last refreshed successfully, so the page can show the
-- oldest one. A board or feed that fails keeps its last good rows, and until now
-- nothing said how old they were.

CREATE TABLE IF NOT EXISTS "public"."news_sync_status" (
    "source" "text" NOT NULL,
    "synced_at" timestamp with time zone NOT NULL,
    CONSTRAINT "news_sync_status_pkey" PRIMARY KEY ("source")
);

COMMENT ON TABLE "public"."news_sync_status" IS
  'Last successful news-sync refresh per source: models, arena:<board>, feed:<news_sources.id>.';

ALTER TABLE "public"."news_sync_status" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read news_sync_status" ON "public"."news_sync_status";
CREATE POLICY "Public read news_sync_status" ON "public"."news_sync_status"
    FOR SELECT USING (true);

-- Written by news-sync with the service role alone, so nobody else may write.
REVOKE ALL ON TABLE "public"."news_sync_status" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."news_sync_status" TO "anon", "authenticated";
GRANT ALL ON TABLE "public"."news_sync_status" TO "service_role";

-- Start from the last write that can be proved, so a source that is already
-- failing shows its age rather than nothing.
INSERT INTO "public"."news_sync_status" ("source", "synced_at")
SELECT 'models', max("updated_at") FROM "public"."ai_models" HAVING count(*) > 0
UNION ALL
SELECT 'arena:' || "arena", max("updated_at") FROM "public"."ai_arena_scores" GROUP BY "arena"
UNION ALL
SELECT 'feed:' || "source_id", max("first_seen_at") FROM "public"."news_items" GROUP BY "source_id"
ON CONFLICT ("source") DO NOTHING;
