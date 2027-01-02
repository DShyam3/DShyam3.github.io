-- Lens, aperture, shutter and ISO, and visitors may read them with the camera for a photo on the wall.
-- The date taken is left out of their grant.
ALTER TABLE "public"."photo_camera_details"
    ADD COLUMN "lens" "text" CONSTRAINT "photo_camera_details_lens_check" CHECK (char_length("lens") <= 200),
    ADD COLUMN "aperture" numeric CONSTRAINT "photo_camera_details_aperture_check" CHECK ("aperture" > 0 AND "aperture" < 1000),
    ADD COLUMN "shutter_seconds" numeric CONSTRAINT "photo_camera_details_shutter_seconds_check" CHECK ("shutter_seconds" > 0 AND "shutter_seconds" < 100000),
    ADD COLUMN "iso" integer CONSTRAINT "photo_camera_details_iso_check" CHECK ("iso" > 0);

GRANT SELECT ("image_url", "camera", "lens", "aperture", "shutter_seconds", "iso") ON TABLE "public"."photo_camera_details" TO "anon";

CREATE POLICY "Visitor read" ON "public"."photo_camera_details" FOR SELECT TO "anon" USING (EXISTS (SELECT 1 FROM "public"."photos" "p" WHERE "p"."image_url" = "photo_camera_details"."image_url"));
