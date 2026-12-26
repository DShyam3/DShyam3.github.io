-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.photo_camera_details', 'SELECT'), 'visitors cannot read the details');
SELECT pg_temp.assert_true(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.photo_camera_details'::regclass), 'row level security is on');

INSERT INTO public.photos (image_url) VALUES ('test/one'), ('test/two');
INSERT INTO public.photo_camera_details (image_url, camera) VALUES ('test/one', 'Acme One'), ('test/two', 'Acme One');

UPDATE public.photos SET caption = 'Edited' WHERE image_url LIKE 'test/%';
SELECT pg_temp.assert_true(
  (SELECT count(*) = 2 FROM public.photo_camera_details WHERE image_url LIKE 'test/%'), 'an edited caption keeps the details');

UPDATE public.photos SET image_url = 'test/three' WHERE image_url = 'test/one';
DELETE FROM public.photos WHERE image_url = 'test/two';
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.photo_camera_details WHERE image_url LIKE 'test/%'), 'a replaced or deleted photo takes its details with it');

ROLLBACK;
