CREATE TABLE IF NOT EXISTS "public"."books" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "author" "text" NOT NULL,
    "cover_url" "text",
    "description" "text",
    "link" "text",
    "category" "text" DEFAULT 'favourite'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "price" numeric,
    "tags" "text"[],
    "genre" "text",
    "isbn" "text",
    "page_count" integer,
    "current_page" integer,
    "started_on" "date",
    "finished_on" "date",
    CONSTRAINT "books_isbn_check" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
    CONSTRAINT "books_page_count_check" CHECK ("page_count" BETWEEN 1 AND 30000),
    CONSTRAINT "books_current_page_check" CHECK ("current_page" BETWEEN 0 AND 30000 AND "current_page" <= "page_count")
);

ALTER TABLE "public"."books" OWNER TO "postgres";

ALTER TABLE ONLY "public"."books"
    ADD CONSTRAINT "books_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."books" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."books" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."books" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."books" FOR SELECT USING (true);

ALTER TABLE "public"."books" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."books" FROM "anon";

GRANT SELECT ON TABLE "public"."books" TO "anon";

REVOKE ALL ON TABLE "public"."books" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."books" TO "authenticated";

GRANT ALL ON TABLE "public"."books" TO "service_role";
