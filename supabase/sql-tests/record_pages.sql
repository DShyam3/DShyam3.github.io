-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO anon, authenticated;

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.thoughts', 'INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_table_privilege('anon', 'public.project_pictures', 'INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_table_privilege('authenticated', 'public.project_pictures', 'TRUNCATE')
  AND NOT has_function_privilege('anon', 'public.set_slug()', 'EXECUTE'), 'grants');

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;

-- As the site already live writes them: neither slug nor published_at.
DO $$
DECLARE
  got text;
  pair text[];
BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['Zzexample Title', 'zzexample-title'],
    ['Zzexample Title', 'zzexample-title-2'],
    ['  Zzexample -- TITLE!! ', 'zzexample-title-3'],
    ['Zzéxample Çrème Brûlée à côté', 'zzexample-creme-brulee-a-cote'],
    ['!!! ??? ***', 'untitled'],
    ['***', 'untitled-2']
  ] LOOP
    INSERT INTO public.thoughts (title, category, excerpt, body, image_url)
    VALUES (pair[1], 'essay', NULL, NULL, NULL) RETURNING slug INTO got;
    PERFORM pg_temp.assert_true(got = pair[2], format('slug of %s was %s', pair[1], got));
  END LOOP;
  -- Both words are pages of their own.
  INSERT INTO public.thoughts (title) VALUES ('Money Hub') RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = 'money-hub-2', 'money-hub is taken: ' || got);
  INSERT INTO public.thoughts (title, slug) VALUES ('Year in hours', '') RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = 'year-in-hours-2', 'year-in-hours is taken: ' || got);
  -- Projects have no reserved words, and their own numbering.
  INSERT INTO public.projects (title, status, summary, url, skills, image)
  VALUES ('Money Hub', 'done', NULL, NULL, NULL, NULL) RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = 'money-hub', 'a project may be money-hub: ' || got);
  INSERT INTO public.projects (title) VALUES ('Zzexample Title') RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = 'zzexample-title', 'numbered by table: ' || got);

  -- Very long: 80 at most, no trailing hyphen, and the number fits inside.
  INSERT INTO public.thoughts (title) VALUES (repeat('z', 200)) RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = repeat('z', 80), 'cut to 80');
  INSERT INTO public.thoughts (title) VALUES (repeat('z', 200)) RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = repeat('z', 78) || '-2', 'numbered within 80');
  INSERT INTO public.thoughts (title) VALUES (repeat('y', 79) || ' tail') RETURNING slug INTO got;
  PERFORM pg_temp.assert_true(got = repeat('y', 79), 'no trailing hyphen');

  -- Several in one statement still differ.
  INSERT INTO public.thoughts (title) VALUES ('Zzbatch'), ('Zzbatch');
  PERFORM pg_temp.assert_true((SELECT array_agg(slug ORDER BY slug) = ARRAY['zzbatch', 'zzbatch-2'] FROM public.thoughts WHERE title = 'Zzbatch'), 'one statement');
END $$;

UPDATE public.thoughts SET title = 'Zzrenamed' WHERE slug = 'zzexample-title';
SELECT pg_temp.assert_true((SELECT title = 'Zzrenamed' FROM public.thoughts WHERE slug = 'zzexample-title'), 'the slug stays when the title changes');

DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['Upper', '-a', 'a-', 'a--b', 'a b', 'é', '', 'money-hub', 'year-in-hours'] LOOP
    BEGIN
      UPDATE public.thoughts SET slug = bad WHERE slug = 'zzexample-title';
      RAISE EXCEPTION 'Assertion failed: accepted slug %', quote_literal(bad);
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
  BEGIN
    INSERT INTO public.thoughts (title, slug) VALUES ('Own address', 'zzexample-title');
    RAISE EXCEPTION 'Assertion failed: a slug twice';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE public.thoughts SET slug = NULL WHERE slug = 'zzexample-title';
    RAISE EXCEPTION 'Assertion failed: a row without a slug';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
END $$;

SELECT pg_temp.assert_true((SELECT published_at IS NULL FROM public.thoughts WHERE slug = 'zzexample-title'), 'an insert that says nothing is a draft');
INSERT INTO public.projects (title) VALUES ('Zz it''s Ann’s');
SELECT pg_temp.assert_true((SELECT slug = 'zz-its-anns' FROM public.projects WHERE title LIKE 'Zz it%'), 'an apostrophe leaves no gap');
UPDATE public.thoughts SET published_at = now() WHERE slug LIKE 'zz%';
INSERT INTO public.thoughts (title, published_at) VALUES ('Zzdraft', NULL), ('Zzlater', now() + interval '1 day');
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM public.thoughts WHERE title IN ('Zzdraft', 'Zzlater')), 'the owner reads drafts and later ones');

INSERT INTO public.projects (id, title, problem, approach, made_of, learned)
VALUES ('00000000-0000-4000-8000-00000000a001', 'Zzproject', 'A', 'B', 'C', 'D');
INSERT INTO public.project_pictures (project_id, image_url) VALUES ('00000000-0000-4000-8000-00000000a001', 'https://example.com/one.jpg');
SELECT pg_temp.assert_true((SELECT position = 0 AND caption IS NULL FROM public.project_pictures WHERE project_id = '00000000-0000-4000-8000-00000000a001'), 'defaults');
DO $$ BEGIN
  INSERT INTO public.project_pictures (project_id) VALUES ('00000000-0000-4000-8000-00000000a001');
  RAISE EXCEPTION 'Assertion failed: a picture without an address';
EXCEPTION WHEN not_null_violation THEN NULL; END $$;
RESET ROLE;

-- Signed out, then signed in without admin: the same view of drafts.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE anon;
SELECT pg_temp.assert_true(EXISTS (SELECT 1 FROM public.thoughts WHERE slug = 'zzexample-title'), 'signed out reads a published one');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.thoughts WHERE title IN ('Zzdraft', 'Zzlater')), 'signed out sees no draft or later one');
SELECT pg_temp.assert_true(EXISTS (SELECT 1 FROM public.project_pictures WHERE project_id = '00000000-0000-4000-8000-00000000a001'), 'signed out reads pictures');
DO $$
DECLARE call text;
BEGIN
  FOREACH call IN ARRAY ARRAY[
    $q$INSERT INTO public.thoughts (title) VALUES ('Nope')$q$, $q$UPDATE public.thoughts SET published_at = now()$q$,
    $q$DELETE FROM public.thoughts$q$, $q$DELETE FROM public.project_pictures$q$
  ] LOOP
    BEGIN
      EXECUTE call;
      RAISE EXCEPTION 'Assertion failed: signed out ran %', call;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(EXISTS (SELECT 1 FROM public.thoughts WHERE slug = 'zzexample-title'), 'a stranger reads a published one');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.thoughts WHERE title IN ('Zzdraft', 'Zzlater')), 'a stranger sees no draft or later one');
DO $$
DECLARE
  call text;
  n integer;
BEGIN
  FOREACH call IN ARRAY ARRAY[
    $q$INSERT INTO public.thoughts (title) VALUES ('Nope')$q$,
    $q$INSERT INTO public.projects (title) VALUES ('Nope')$q$,
    $q$INSERT INTO public.project_pictures (project_id, image_url) VALUES ('00000000-0000-4000-8000-00000000a001', 'x')$q$
  ] LOOP
    BEGIN
      EXECUTE call;
      RAISE EXCEPTION 'Assertion failed: a stranger ran %', call;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  FOREACH call IN ARRAY ARRAY[
    $q$UPDATE public.thoughts SET published_at = now()$q$, $q$DELETE FROM public.thoughts$q$,
    $q$UPDATE public.project_pictures SET caption = 'x'$q$, $q$DELETE FROM public.project_pictures$q$
  ] LOOP
    EXECUTE call;
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.assert_true(n = 0, 'a stranger changed rows: ' || call);
  END LOOP;
END $$;
RESET ROLE;

DELETE FROM public.projects WHERE id = '00000000-0000-4000-8000-00000000a001';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.project_pictures WHERE project_id = '00000000-0000-4000-8000-00000000a001'), 'pictures go with their project');

ROLLBACK;
