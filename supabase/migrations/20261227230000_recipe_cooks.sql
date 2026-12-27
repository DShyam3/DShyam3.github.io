-- REC-F4, "Made it": one row each time a recipe is cooked. Mirrors
-- supabase/schemas/13_recipes.sql. Apply it before publishing the site that
-- reads the table.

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
