-- REC-F6 and REC-F8, what a recipe is and where it is from; REC-F10, the
-- cookbook wall. Mirrors supabase/schemas/13_recipes.sql. Apply it before
-- publishing the site that reads these.

ALTER TABLE "public"."recipes"
    ADD COLUMN "style" "text",
    ADD COLUMN "cooked_on" "text"[],
    ADD COLUMN "tags" "text"[],
    ADD COLUMN "place_country" "text",
    ADD COLUMN "place_name" "text",
    ADD CONSTRAINT "recipes_style_check" CHECK (char_length("style") BETWEEN 1 AND 40),
    -- <@ is false for a NULL element, so the list needs no separate NULL test.
    ADD CONSTRAINT "recipes_cooked_on_check" CHECK (cardinality("cooked_on") > 0 AND "cooked_on" <@ ARRAY['oven', 'hob', 'grill', 'air fryer', 'slow cooker', 'microwave', 'no cooking']::"text"[]),
    ADD CONSTRAINT "recipes_tags_check" CHECK (cardinality("tags") BETWEEN 1 AND 12 AND array_position("tags", NULL) IS NULL AND array_position("tags", '') IS NULL),
    ADD CONSTRAINT "recipes_place_country_check" CHECK ("place_country" ~ '^[A-Z]{2}$'),
    ADD CONSTRAINT "recipes_place_name_check" CHECK (char_length("place_name") BETWEEN 1 AND 80),
    ADD CONSTRAINT "recipes_place_needs_country_check" CHECK ("place_country" IS NOT NULL OR "place_name" IS NULL);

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
