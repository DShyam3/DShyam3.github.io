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
    "cover_path" "text",
    "rating" smallint,
    "takeaway" "text",
    CONSTRAINT "books_cover_path_check" CHECK ("cover_path" ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
    CONSTRAINT "books_isbn_check" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
    CONSTRAINT "books_page_count_check" CHECK ("page_count" BETWEEN 1 AND 30000),
    CONSTRAINT "books_current_page_check" CHECK ("current_page" BETWEEN 0 AND 30000 AND "current_page" <= "page_count"),
    CONSTRAINT "books_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "books_takeaway_check" CHECK (char_length("takeaway") BETWEEN 1 AND 500)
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

-- The copy of a cover kept in the book-covers bucket, for the address in
-- cover_url and no other: change that, and the copy is let go of.
CREATE OR REPLACE FUNCTION "public"."books_drop_old_cover_copy"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    IF NEW.cover_url IS DISTINCT FROM OLD.cover_url AND NEW.cover_path IS NOT DISTINCT FROM OLD.cover_path THEN
        NEW.cover_path := NULL;
    END IF;
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."books_drop_old_cover_copy"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."books_drop_old_cover_copy"() FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE TRIGGER "books_drop_old_cover_copy" BEFORE UPDATE ON "public"."books"
    FOR EACH ROW EXECUTE FUNCTION "public"."books_drop_old_cover_copy"();

-- What books-nightly-fill has learnt about each book, so a book not found and a
-- cover that would not come are left alone for a month, and one that could not
-- be asked for a few days. The title and author are
-- those it was looked up by: correct them, and it is looked up again.
CREATE TABLE IF NOT EXISTS "public"."book_lookups" (
    "book_id" "uuid" NOT NULL,
    "title" "text",
    "author" "text",
    "looked_up_at" timestamp with time zone,
    "no_copy_of" "text",
    "no_copy_at" timestamp with time zone,
    "failed_at" timestamp with time zone,
    CONSTRAINT "book_lookups_pkey" PRIMARY KEY ("book_id"),
    CONSTRAINT "book_lookups_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."book_lookups" OWNER TO "postgres";
ALTER TABLE "public"."book_lookups" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin read" ON "public"."book_lookups" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));
REVOKE ALL ON TABLE "public"."book_lookups" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."book_lookups" TO "authenticated";
GRANT ALL ON TABLE "public"."book_lookups" TO "service_role";

-- Fills in what is still empty in one book, and says what that was. The row is
-- locked first, so nothing typed while the book was being looked up is written
-- over, and a book renamed meanwhile is left alone. p_cover_path is the copy of
-- the new p_cover_url, or of the p_copy_of the book has already: it goes with
-- that address or not at all.
CREATE OR REPLACE FUNCTION "public"."fill_book"(
    "p_book" "uuid", "p_title" "text", "p_author" "text",
    "p_cover_url" "text" DEFAULT NULL, "p_cover_path" "text" DEFAULT NULL,
    "p_copy_of" "text" DEFAULT NULL,
    "p_page_count" integer DEFAULT NULL, "p_isbn" "text" DEFAULT NULL, "p_description" "text" DEFAULT NULL
) RETURNS "text"[]
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    v_book public.books;
    v_filled text[] := '{}';
BEGIN
    SELECT * INTO v_book FROM public.books b
    WHERE b.id = p_book AND b.title = p_title AND b.author = p_author FOR UPDATE;
    IF NOT FOUND THEN RETURN v_filled; END IF;

    IF p_cover_url IS NOT NULL AND btrim(coalesce(v_book.cover_url, '')) = '' THEN
        v_book.cover_url := p_cover_url;
        v_book.cover_path := p_cover_path;
        v_filled := v_filled || 'cover'::text;
    ELSIF p_cover_path IS NOT NULL AND v_book.cover_url = p_copy_of AND v_book.cover_path IS NULL THEN
        v_book.cover_path := p_cover_path;
        v_filled := v_filled || 'copy'::text;
    END IF;
    -- Not a count the reader is already past: theirs is another edition.
    IF p_page_count IS NOT NULL AND v_book.page_count IS NULL AND coalesce(v_book.current_page, 0) <= p_page_count THEN
        v_book.page_count := p_page_count;
        v_filled := v_filled || 'pages'::text;
    END IF;
    IF p_isbn IS NOT NULL AND btrim(coalesce(v_book.isbn, '')) = ''
        AND NOT EXISTS (SELECT 1 FROM public.books o WHERE o.isbn = p_isbn AND o.id <> p_book) THEN
        v_book.isbn := p_isbn;
        v_filled := v_filled || 'isbn'::text;
    END IF;
    IF p_description IS NOT NULL AND btrim(coalesce(v_book.description, '')) = '' THEN
        v_book.description := p_description;
        v_filled := v_filled || 'description'::text;
    END IF;

    IF cardinality(v_filled) > 0 THEN
        UPDATE public.books b SET
            cover_url = v_book.cover_url, cover_path = v_book.cover_path,
            page_count = v_book.page_count, isbn = v_book.isbn, description = v_book.description
        WHERE b.id = p_book;
    END IF;
    RETURN v_filled;
END;
$$;

ALTER FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") TO "service_role";

-- Copies of covers. Public, as the covers are, and served by address alone: no
-- policy lets anyone list, add, change or delete one, so only the service role
-- can. Names are random. No SVG, which could run a script from our own storage.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('book-covers', 'book-covers', true, 524288, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;
