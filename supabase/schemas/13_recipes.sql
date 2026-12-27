CREATE TABLE IF NOT EXISTS "public"."recipes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "image_url" "text",
    "link" "text",
    "is_personal" boolean DEFAULT true NOT NULL,
    "ingredients" "text",
    "instructions" "text",
    "category" "text" DEFAULT 'main'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "servings" smallint,
    "prep_minutes" integer,
    "cook_minutes" integer,
    CONSTRAINT "recipes_servings_check" CHECK ("servings" BETWEEN 1 AND 100),
    CONSTRAINT "recipes_prep_minutes_check" CHECK ("prep_minutes" BETWEEN 1 AND 10080),
    CONSTRAINT "recipes_cook_minutes_check" CHECK ("cook_minutes" BETWEEN 1 AND 10080)
);

ALTER TABLE "public"."recipes" OWNER TO "postgres";

ALTER TABLE ONLY "public"."recipes"
    ADD CONSTRAINT "recipes_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."recipes" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."recipes" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."recipes" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."recipes" FOR SELECT USING (true);

ALTER TABLE "public"."recipes" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."recipes" FROM "anon";

GRANT SELECT ON TABLE "public"."recipes" TO "anon";

REVOKE ALL ON TABLE "public"."recipes" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."recipes" TO "authenticated";

GRANT ALL ON TABLE "public"."recipes" TO "service_role";
