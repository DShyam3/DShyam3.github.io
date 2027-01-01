-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO anon, authenticated;

INSERT INTO public.books (id, title, author) VALUES ('00000000-0000-4000-8000-00000000b001', 'Example Cookbook', 'A. Writer');
INSERT INTO public.recipes (id, title, style, cooked_on, tags, place_country, place_name)
VALUES ('00000000-0000-4000-8000-00000000c001', 'Example stew', 'Curry', '{oven,"no cooking"}', '{quick}', 'GB', 'Exampleshire');
INSERT INTO public.recipe_books (id, name, book_id) VALUES ('00000000-0000-4000-8000-00000000d001', 'Example Cookbook', '00000000-0000-4000-8000-00000000b001');
INSERT INTO public.recipe_book_entries (recipe_id, recipe_book_id) VALUES ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000d001');

DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY[
    $q$style = ''$q$, $q$style = repeat('a', 41)$q$,
    $q$cooked_on = '{}'$q$, $q$cooked_on = '{campfire}'$q$, $q$cooked_on = ARRAY['oven', NULL]$q$,
    $q$tags = '{}'$q$, $q$tags = ARRAY[NULL]::text[]$q$, $q$tags = '{""}'$q$, $q$tags = array_fill('a'::text, ARRAY[13])$q$,
    $q$place_country = 'gb'$q$, $q$place_country = 'GBR'$q$, $q$place_name = ''$q$,
    $q$place_country = NULL$q$
  ] LOOP
    BEGIN
      EXECUTE 'UPDATE public.recipes SET ' || bad || ' WHERE id = ''00000000-0000-4000-8000-00000000c001''';
      RAISE EXCEPTION 'Assertion failed: accepted %', bad;
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
END $$;

DO $$ BEGIN
  UPDATE public.recipe_books SET color = 'beige' WHERE id = '00000000-0000-4000-8000-00000000d001';
  RAISE EXCEPTION 'Assertion failed: an unknown colour';
EXCEPTION WHEN check_violation THEN NULL; END $$;

SET LOCAL ROLE anon;
SELECT pg_temp.assert_true(EXISTS (SELECT 1 FROM public.recipe_books WHERE id = '00000000-0000-4000-8000-00000000d001'), 'signed out reads a cookbook');
SELECT pg_temp.assert_true(EXISTS (SELECT 1 FROM public.recipe_book_entries WHERE recipe_book_id = '00000000-0000-4000-8000-00000000d001'), 'signed out reads its recipes');
DO $$ BEGIN
  INSERT INTO public.recipe_books (name) VALUES ('Nope');
  RAISE EXCEPTION 'Assertion failed: signed out wrote a cookbook';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  DELETE FROM public.recipe_book_entries;
  RAISE EXCEPTION 'Assertion failed: signed out deleted an entry';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO public.recipe_books (name) VALUES ('Nope');
  RAISE EXCEPTION 'Assertion failed: signed in without admin wrote a cookbook';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  INSERT INTO public.recipe_book_entries (recipe_id, recipe_book_id) VALUES ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000d001');
  RAISE EXCEPTION 'Assertion failed: signed in without admin wrote an entry';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

DELETE FROM public.books WHERE id = '00000000-0000-4000-8000-00000000b001';
SELECT pg_temp.assert_true((SELECT book_id IS NULL AND name = 'Example Cookbook' FROM public.recipe_books WHERE id = '00000000-0000-4000-8000-00000000d001'), 'the name outlives the book');
DELETE FROM public.recipes WHERE id = '00000000-0000-4000-8000-00000000c001';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.recipe_book_entries WHERE recipe_id = '00000000-0000-4000-8000-00000000c001'), 'entries go with their recipe');

ROLLBACK;
