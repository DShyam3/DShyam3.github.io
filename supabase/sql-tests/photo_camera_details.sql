-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO anon, authenticated;

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.photo_camera_details', 'SELECT, INSERT, UPDATE, DELETE'), 'visitors have no whole-table right');
SELECT pg_temp.assert_true(NOT has_column_privilege('anon', 'public.photo_camera_details', 'taken_at', 'SELECT'), 'visitors cannot read the date');
SELECT pg_temp.assert_true(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.photo_camera_details'::regclass), 'row level security is on');

INSERT INTO public.photos (image_url) VALUES ('test/one'), ('test/two');
INSERT INTO public.photo_camera_details (image_url, camera) VALUES ('test/one', 'Acme One'), ('test/two', 'Acme One');

INSERT INTO public.photo_camera_details (image_url, camera, lens, aperture, shutter_seconds, iso, taken_at)
  VALUES ('test/none', 'Acme One', 'Acme 35mm', 1.8, 0.004, 100, '2020-02-03 04:05:06');
UPDATE public.photo_camera_details SET lens = 'Acme 35mm', aperture = 1.8, shutter_seconds = 0.004, iso = 100, taken_at = '2020-02-03 04:05:06'
  WHERE image_url = 'test/one';

SET LOCAL ROLE anon;
SELECT pg_temp.assert_true(
  (SELECT camera = 'Acme One' AND lens = 'Acme 35mm' AND aperture = 1.8 AND shutter_seconds = 0.004 AND iso = 100
     FROM public.photo_camera_details WHERE image_url = 'test/one'), 'a visitor reads the five details of a photo on the wall');
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT image_url FROM public.photo_camera_details WHERE image_url = 'test/none'), 'a file with no photo stays unseen');
DO $$ BEGIN
  PERFORM taken_at FROM public.photo_camera_details;
  RAISE EXCEPTION 'Assertion failed: a visitor read the date';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  INSERT INTO public.photo_camera_details (image_url) VALUES ('test/visitor');
  RAISE EXCEPTION 'Assertion failed: a visitor added a row';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  UPDATE public.photo_camera_details SET iso = 200;
  RAISE EXCEPTION 'Assertion failed: a visitor changed a row';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  DELETE FROM public.photo_camera_details;
  RAISE EXCEPTION 'Assertion failed: a visitor removed a row';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-00000000f00d", "role": "authenticated"}', true);
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.photo_camera_details), 'signed in without admin sees nothing');
RESET ROLE;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-4000-8000-00000000f0ad', 'owner@example.com');
INSERT INTO public.admin_users (user_id, email) VALUES ('00000000-0000-4000-8000-00000000f0ad', 'owner@example.com');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-00000000f0ad", "role": "authenticated"}', true);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 3 AND count(taken_at) = 2 FROM public.photo_camera_details WHERE image_url LIKE 'test/%'), 'the owner reads every row and the date');
RESET ROLE;
DELETE FROM public.photo_camera_details WHERE image_url = 'test/none';

UPDATE public.photos SET caption = 'Edited' WHERE image_url LIKE 'test/%';
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM public.photo_camera_details WHERE image_url LIKE 'test/%'), 'an edited caption keeps the details');

UPDATE public.photos SET image_url = 'test/three' WHERE image_url = 'test/one';
DELETE FROM public.photos WHERE image_url = 'test/two';
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.photo_camera_details WHERE image_url LIKE 'test/%'), 'a replaced or deleted photo takes its details with it');

ROLLBACK;
