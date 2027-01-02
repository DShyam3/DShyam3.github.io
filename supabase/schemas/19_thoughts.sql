CREATE TABLE IF NOT EXISTS "public"."thoughts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "excerpt" "text",
    "body" "text",
    "image_url" "text",
    "category" "text" DEFAULT 'essay'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "slug" "text" NOT NULL,
    -- NULL is a draft; a future date appears that day.
    "published_on" "date",
    CONSTRAINT "thoughts_slug_check" CHECK ((
        "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        AND "length"("slug") <= 100
        AND "slug" NOT IN ('money-hub', 'year-in-hours')
    ))
);

ALTER TABLE "public"."thoughts" OWNER TO "postgres";

ALTER TABLE ONLY "public"."thoughts"
    ADD CONSTRAINT "thoughts_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."thoughts"
    ADD CONSTRAINT "thoughts_slug_key" UNIQUE ("slug");

-- The day turns at UK midnight; current_date would follow a time zone the caller can set.
CREATE POLICY "Published or admin read" ON "public"."thoughts" FOR SELECT USING ((
    ("published_on" IS NOT NULL AND "published_on" <= ("now"() AT TIME ZONE 'Europe/London')::"date")
    OR (SELECT "public"."is_admin"())
));

CREATE POLICY "Admin insert" ON "public"."thoughts" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."thoughts" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin delete" ON "public"."thoughts" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

ALTER TABLE "public"."thoughts" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."thoughts" FROM "anon";

GRANT SELECT ON TABLE "public"."thoughts" TO "anon";

REVOKE ALL ON TABLE "public"."thoughts" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."thoughts" TO "authenticated";

GRANT ALL ON TABLE "public"."thoughts" TO "service_role";
