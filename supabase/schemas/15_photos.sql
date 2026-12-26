CREATE TABLE IF NOT EXISTS "public"."photos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "image_url" "text" NOT NULL,
    "caption" "text",
    "location" "text",
    "photographer" "text",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."photos" OWNER TO "postgres";

ALTER TABLE ONLY "public"."photos"
    ADD CONSTRAINT "photos_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."photos" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."photos" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."photos" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."photos" FOR SELECT USING (true);

ALTER TABLE "public"."photos" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."photos" FROM "anon";

GRANT SELECT ON TABLE "public"."photos" TO "anon";

REVOKE ALL ON TABLE "public"."photos" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."photos" TO "authenticated";

GRANT ALL ON TABLE "public"."photos" TO "service_role";

-- The camera and date taken off a photo before it is published (src/lib/storage.ts).
-- A table of its own, not columns on photos: photos is readable by everyone.
-- Keyed by the stored file, which exists before its photos row does.
CREATE TABLE IF NOT EXISTS "public"."photo_camera_details" (
    "image_url" "text" NOT NULL,
    "camera" "text",
    -- The camera's own clock; a photo does not reliably say which time zone.
    "taken_at" timestamp without time zone
);

ALTER TABLE "public"."photo_camera_details" OWNER TO "postgres";

ALTER TABLE ONLY "public"."photo_camera_details"
    ADD CONSTRAINT "photo_camera_details_pkey" PRIMARY KEY ("image_url");

CREATE POLICY "Admin delete" ON "public"."photo_camera_details" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."photo_camera_details" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin read" ON "public"."photo_camera_details" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

ALTER TABLE "public"."photo_camera_details" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."photo_camera_details" FROM "anon";

REVOKE ALL ON TABLE "public"."photo_camera_details" FROM "authenticated";

GRANT SELECT, INSERT, DELETE ON TABLE "public"."photo_camera_details" TO "authenticated";

GRANT ALL ON TABLE "public"."photo_camera_details" TO "service_role";

-- The details go when their photo is deleted or its picture replaced. Runs as
-- whoever changed the photo, so the policies above still decide.
CREATE OR REPLACE FUNCTION "public"."photos_drop_camera_details"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  DELETE FROM public.photo_camera_details WHERE image_url = OLD.image_url;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."photos_drop_camera_details"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."photos_drop_camera_details"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."photos_drop_camera_details"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."photos_drop_camera_details"() FROM "authenticated";

CREATE OR REPLACE TRIGGER "photos_drop_camera_details_on_delete"
    AFTER DELETE ON "public"."photos"
    FOR EACH ROW EXECUTE FUNCTION "public"."photos_drop_camera_details"();

CREATE OR REPLACE TRIGGER "photos_drop_camera_details_on_replace"
    AFTER UPDATE OF "image_url" ON "public"."photos"
    FOR EACH ROW WHEN (OLD.image_url IS DISTINCT FROM NEW.image_url)
    EXECUTE FUNCTION "public"."photos_drop_camera_details"();
