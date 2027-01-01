-- Things the owner has built or is building, shown on the public Projects page.
-- The page reads the whole table, so the only indexes are the keys.
-- `skills` is plain text, a comma-separated list typed by the admin: the form
-- system has no array field, and the page splits it on commas for display.
CREATE TABLE IF NOT EXISTS "public"."projects" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "status" "text" DEFAULT 'in-progress'::"text" NOT NULL,
    "summary" "text",
    "url" "text",
    "image" "text",
    "skills" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "problem" "text",
    "approach" "text",
    "made_of" "text",
    "learned" "text",
    "slug" "text" NOT NULL,
    CONSTRAINT "projects_status_check" CHECK (("status" = ANY (ARRAY['done'::"text", 'in-progress'::"text", 'planned'::"text"]))),
    CONSTRAINT "projects_slug_key" UNIQUE ("slug"),
    CONSTRAINT "projects_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

ALTER TABLE "public"."projects" OWNER TO "postgres";

ALTER TABLE ONLY "public"."projects"
    ADD CONSTRAINT "projects_pkey" PRIMARY KEY ("id");

-- The address of a project, made from its title when a row arrives without one and
-- never changed after. Two inserts of one title at the same moment would collide on
-- the unique key (23505).
CREATE FUNCTION "public"."set_project_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    base text;
    candidate text;
    suffix text := '';
    n integer := 1;
BEGIN
    IF coalesce(NEW.slug, '') <> '' THEN
        RETURN NEW;
    END IF;
    -- NFD splits an accented letter into the letter and a mark, which is dropped.
    -- An apostrophe goes the same way, so "It's" is "its".
    base := lower(regexp_replace(normalize(coalesce(NEW.title, ''), NFD), '[\u0300-\u036f''\u2019]', '', 'g'));
    base := btrim(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), '-');
    base := coalesce(nullif(rtrim(left(base, 80), '-'), ''), 'untitled');
    LOOP
        candidate := rtrim(left(base, 80 - length(suffix)), '-') || suffix;
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.projects WHERE slug = candidate);
        n := n + 1;
        suffix := '-' || n;
    END LOOP;
    NEW.slug := candidate;
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."set_project_slug"() OWNER TO "postgres";

-- A trigger fires without EXECUTE, so nobody needs it.
REVOKE ALL ON FUNCTION "public"."set_project_slug"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."set_project_slug"() TO "service_role";

CREATE TRIGGER "set_project_slug" BEFORE INSERT ON "public"."projects"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_project_slug"();

CREATE POLICY "Admin delete" ON "public"."projects" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."projects" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."projects" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."projects" FOR SELECT USING (true);

ALTER TABLE "public"."projects" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."projects" FROM "anon";

GRANT SELECT ON TABLE "public"."projects" TO "anon";

REVOKE ALL ON TABLE "public"."projects" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."projects" TO "authenticated";

GRANT ALL ON TABLE "public"."projects" TO "service_role";

CREATE TABLE "public"."project_pictures" (
    "id" "uuid" NOT NULL DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "project_id" "uuid" NOT NULL REFERENCES "public"."projects"("id") ON DELETE CASCADE,
    "image_url" "text" NOT NULL,
    "caption" "text",
    "position" integer NOT NULL DEFAULT 0,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"()
);

ALTER TABLE "public"."project_pictures" OWNER TO "postgres";

CREATE INDEX "project_pictures_project_id_idx" ON "public"."project_pictures" ("project_id");

ALTER TABLE "public"."project_pictures" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."project_pictures" FOR SELECT USING (true);
CREATE POLICY "Admin insert" ON "public"."project_pictures" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin update" ON "public"."project_pictures" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin delete" ON "public"."project_pictures" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."project_pictures" FROM "anon";
GRANT SELECT ON TABLE "public"."project_pictures" TO "anon";
REVOKE ALL ON TABLE "public"."project_pictures" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."project_pictures" TO "authenticated";
GRANT ALL ON TABLE "public"."project_pictures" TO "service_role";

COMMENT ON TABLE "public"."project_pictures" IS
    'The pictures on a project''s own page, in the order of position. Public read, admin write.';
