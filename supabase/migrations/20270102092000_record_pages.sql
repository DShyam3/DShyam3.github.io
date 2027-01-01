-- Pages of their own for thoughts and projects, and drafts for thoughts.
-- Mirrors supabase/schemas/01_functions.sql, 19_thoughts.sql and 21_projects.sql.
-- Safe under the site already live, which names neither slug nor published_at.

BEGIN;

-- The address of a thought or a project, made from its title when a row arrives
-- without one and never changed after. Trigger arguments are words the site
-- already uses as addresses, which are numbered like a taken one. Two inserts of
-- one title at the same moment would collide on the unique key (23505).
CREATE OR REPLACE FUNCTION "public"."set_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
    base text;
    candidate text;
    suffix text := '';
    n integer := 1;
    taken boolean;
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
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE slug = $1)', TG_TABLE_SCHEMA, TG_TABLE_NAME)
            INTO taken USING candidate;
        EXIT WHEN NOT taken AND (candidate = ANY (TG_ARGV)) IS NOT TRUE;
        n := n + 1;
        suffix := '-' || n;
    END LOOP;
    NEW.slug := candidate;
    RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."set_slug"() OWNER TO "postgres";

-- A trigger fires without EXECUTE, so nobody needs it.
REVOKE ALL ON FUNCTION "public"."set_slug"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."set_slug"() TO "service_role";

ALTER TABLE "public"."thoughts"
    ADD COLUMN "slug" "text",
    ADD COLUMN "published_at" timestamp with time zone;

-- Everything written so far is out already. From here on NULL is a draft, and an insert that does not say is one:
-- a slip then hides a piece instead of publishing it.
UPDATE "public"."thoughts" SET "published_at" = "created_at";

ALTER TABLE "public"."projects"
    ADD COLUMN "problem" "text",
    ADD COLUMN "approach" "text",
    ADD COLUMN "made_of" "text",
    ADD COLUMN "learned" "text",
    ADD COLUMN "slug" "text";

ALTER TABLE "public"."thoughts"
    ADD CONSTRAINT "thoughts_slug_key" UNIQUE ("slug"),
    ADD CONSTRAINT "thoughts_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    -- /thoughts/<these> are pages of their own.
    ADD CONSTRAINT "thoughts_slug_not_reserved" CHECK ("slug" NOT IN ('money-hub', 'year-in-hours'));

ALTER TABLE "public"."projects"
    ADD CONSTRAINT "projects_slug_key" UNIQUE ("slug"),
    ADD CONSTRAINT "projects_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

CREATE TRIGGER "set_slug" BEFORE INSERT ON "public"."thoughts"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_slug"('money-hub', 'year-in-hours');
CREATE TRIGGER "set_slug" BEFORE INSERT ON "public"."projects"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_slug"();

-- The rows already there get the same rule, through the same function, oldest
-- first so the oldest of two titles keeps the plain address.
CREATE TRIGGER "fill_slug" BEFORE UPDATE ON "public"."thoughts"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_slug"('money-hub', 'year-in-hours');
CREATE TRIGGER "fill_slug" BEFORE UPDATE ON "public"."projects"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_slug"();

DO $$
DECLARE
    row_id uuid;
BEGIN
    FOR row_id IN SELECT id FROM public.thoughts ORDER BY created_at, id LOOP
        UPDATE public.thoughts SET slug = NULL WHERE id = row_id;
    END LOOP;
    FOR row_id IN SELECT id FROM public.projects ORDER BY created_at, id LOOP
        UPDATE public.projects SET slug = NULL WHERE id = row_id;
    END LOOP;
END $$;

DROP TRIGGER "fill_slug" ON "public"."thoughts";
DROP TRIGGER "fill_slug" ON "public"."projects";

ALTER TABLE "public"."thoughts" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "public"."projects" ALTER COLUMN "slug" SET NOT NULL;

ALTER POLICY "Public Read Access" ON "public"."thoughts"
    USING ("published_at" IS NOT NULL AND "published_at" <= "now"());
CREATE POLICY "Admin read" ON "public"."thoughts" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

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

COMMIT;
