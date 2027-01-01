CREATE TABLE IF NOT EXISTS "public"."thoughts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "excerpt" "text",
    "body" "text",
    "image_url" "text",
    "category" "text" DEFAULT 'essay'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "slug" "text" NOT NULL,
    -- NULL is a draft, and so is an insert that does not say: a slip then hides a piece instead of publishing it.
    "published_at" timestamp with time zone,
    CONSTRAINT "thoughts_slug_key" UNIQUE ("slug"),
    CONSTRAINT "thoughts_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    -- /thoughts/<these> are pages of their own.
    CONSTRAINT "thoughts_slug_not_reserved" CHECK ("slug" NOT IN ('money-hub', 'year-in-hours'))
);

ALTER TABLE "public"."thoughts" OWNER TO "postgres";

ALTER TABLE ONLY "public"."thoughts"
    ADD CONSTRAINT "thoughts_pkey" PRIMARY KEY ("id");

CREATE TRIGGER "set_slug" BEFORE INSERT ON "public"."thoughts"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_slug"('money-hub', 'year-in-hours');

CREATE POLICY "Public Read Access" ON "public"."thoughts" FOR SELECT
    USING ("published_at" IS NOT NULL AND "published_at" <= "now"());

CREATE POLICY "Admin read" ON "public"."thoughts" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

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
