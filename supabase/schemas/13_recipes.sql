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

-- Each time a recipe was cooked. Its own table, as recipes is public and this is not.
CREATE TABLE IF NOT EXISTS "public"."recipe_cooks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "recipe_id" "uuid" NOT NULL,
    "made_on" "date" NOT NULL,
    "rating" smallint,
    "next_time" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "recipe_cooks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recipe_cooks_recipe_id_fkey"
        FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE CASCADE,
    CONSTRAINT "recipe_cooks_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "recipe_cooks_next_time_check" CHECK (char_length("next_time") BETWEEN 1 AND 500)
);

ALTER TABLE "public"."recipe_cooks" OWNER TO "postgres";

CREATE INDEX "recipe_cooks_recipe_id_made_on_idx" ON "public"."recipe_cooks" ("recipe_id", "made_on" DESC);

ALTER TABLE "public"."recipe_cooks" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."recipe_cooks"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."recipe_cooks" FROM "anon";
REVOKE ALL ON TABLE "public"."recipe_cooks" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."recipe_cooks" TO "authenticated";
GRANT ALL ON TABLE "public"."recipe_cooks" TO "service_role";

COMMENT ON TABLE "public"."recipe_cooks" IS
    'Each time the owner cooked a recipe, with their rating and note. Admin only: recipes is public.';
