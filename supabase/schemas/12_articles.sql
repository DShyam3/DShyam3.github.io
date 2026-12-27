CREATE TABLE IF NOT EXISTS "public"."articles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "author" "text",
    "link" "text",
    "image_url" "text",
    "notes" "text",
    "category" "text" DEFAULT 'articles'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'unread'::"text" NOT NULL,
    "finished_on" "date",
    "starred" boolean DEFAULT false NOT NULL,
    CONSTRAINT "articles_status_check" CHECK ("status" = ANY (ARRAY['unread'::"text", 'reading'::"text", 'finished'::"text"]))
);

ALTER TABLE "public"."articles" OWNER TO "postgres";

ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."articles" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."articles" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."articles" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."articles" FOR SELECT USING (true);

ALTER TABLE "public"."articles" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."articles" FROM "anon";

GRANT SELECT ON TABLE "public"."articles" TO "anon";

REVOKE ALL ON TABLE "public"."articles" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."articles" TO "authenticated";

GRANT ALL ON TABLE "public"."articles" TO "service_role";
