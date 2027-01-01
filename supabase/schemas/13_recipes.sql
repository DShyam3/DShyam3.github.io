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
    "style" "text",
    "cooked_on" "text"[],
    "tags" "text"[],
    "place_country" "text",
    "place_name" "text",
    CONSTRAINT "recipes_servings_check" CHECK ("servings" BETWEEN 1 AND 100),
    CONSTRAINT "recipes_prep_minutes_check" CHECK ("prep_minutes" BETWEEN 1 AND 10080),
    CONSTRAINT "recipes_cook_minutes_check" CHECK ("cook_minutes" BETWEEN 1 AND 10080),
    CONSTRAINT "recipes_style_check" CHECK (char_length("style") BETWEEN 1 AND 40),
    -- <@ is false for a NULL element, so the list needs no separate NULL test.
    CONSTRAINT "recipes_cooked_on_check" CHECK (cardinality("cooked_on") > 0 AND "cooked_on" <@ ARRAY['oven', 'hob', 'grill', 'air fryer', 'slow cooker', 'microwave', 'no cooking']::"text"[]),
    CONSTRAINT "recipes_tags_check" CHECK (cardinality("tags") BETWEEN 1 AND 12 AND array_position("tags", NULL) IS NULL AND array_position("tags", '') IS NULL),
    CONSTRAINT "recipes_place_country_check" CHECK ("place_country" ~ '^[A-Z]{2}$'),
    CONSTRAINT "recipes_place_name_check" CHECK (char_length("place_name") BETWEEN 1 AND 80),
    CONSTRAINT "recipes_place_needs_country_check" CHECK ("place_country" IS NOT NULL OR "place_name" IS NULL)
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

-- The cookbook wall. A book on it may stand for one on the shelf; if that one is
-- deleted, the name stays and so does the sorting.
CREATE TABLE IF NOT EXISTS "public"."recipe_books" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "color" "text" DEFAULT 'sage'::"text" NOT NULL,
    "book_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "recipe_books_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recipe_books_book_id_key" UNIQUE ("book_id"),
    CONSTRAINT "recipe_books_book_id_fkey"
        FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE SET NULL,
    CONSTRAINT "recipe_books_name_check" CHECK (char_length("name") BETWEEN 1 AND 80),
    CONSTRAINT "recipe_books_color_check" CHECK ("color" IN ('sage', 'sky', 'lavender', 'peach', 'rose'))
);

ALTER TABLE "public"."recipe_books" OWNER TO "postgres";

ALTER TABLE "public"."recipe_books" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."recipe_books" FOR SELECT USING (true);
CREATE POLICY "Admin insert" ON "public"."recipe_books" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin update" ON "public"."recipe_books" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin delete" ON "public"."recipe_books" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."recipe_books" FROM "anon";
GRANT SELECT ON TABLE "public"."recipe_books" TO "anon";
REVOKE ALL ON TABLE "public"."recipe_books" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."recipe_books" TO "authenticated";
GRANT ALL ON TABLE "public"."recipe_books" TO "service_role";

COMMENT ON TABLE "public"."recipe_books" IS
    'Cookbooks on the recipes wall, each optionally one of the books. Public read, admin write.';

CREATE TABLE IF NOT EXISTS "public"."recipe_book_entries" (
    "recipe_id" "uuid" NOT NULL,
    "recipe_book_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "recipe_book_entries_pkey" PRIMARY KEY ("recipe_id", "recipe_book_id"),
    CONSTRAINT "recipe_book_entries_recipe_id_fkey"
        FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE CASCADE,
    CONSTRAINT "recipe_book_entries_recipe_book_id_fkey"
        FOREIGN KEY ("recipe_book_id") REFERENCES "public"."recipe_books"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."recipe_book_entries" OWNER TO "postgres";

CREATE INDEX "recipe_book_entries_recipe_book_id_idx" ON "public"."recipe_book_entries" ("recipe_book_id");

ALTER TABLE "public"."recipe_book_entries" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."recipe_book_entries" FOR SELECT USING (true);
CREATE POLICY "Admin insert" ON "public"."recipe_book_entries" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin update" ON "public"."recipe_book_entries" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin delete" ON "public"."recipe_book_entries" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."recipe_book_entries" FROM "anon";
GRANT SELECT ON TABLE "public"."recipe_book_entries" TO "anon";
REVOKE ALL ON TABLE "public"."recipe_book_entries" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."recipe_book_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."recipe_book_entries" TO "service_role";

COMMENT ON TABLE "public"."recipe_book_entries" IS
    'Which recipes are in which cookbook. Public read, admin write.';
