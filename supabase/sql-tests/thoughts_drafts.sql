-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

-- Passes only if the statement fails with the expected SQLSTATE.
CREATE FUNCTION pg_temp.assert_refused(statement text, expected text, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  BEGIN
    EXECUTE statement;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = expected THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Assertion failed: %', description;
END $$;

-- New functions are not executable by these roles by default.
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text), pg_temp.assert_refused(text, text, text) TO anon, authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-0000000000b1', 'thoughts-admin@example.invalid'),
  ('10000000-0000-4000-8000-0000000000b2', 'thoughts-visitor@example.invalid');
INSERT INTO public.admin_users (user_id, email, note) VALUES
  ('10000000-0000-4000-8000-0000000000b1', 'thoughts-admin@example.invalid', 'transactional test');

INSERT INTO public.thoughts (title, slug, published_on) VALUES
  ('Published', 'test-published', (now() AT TIME ZONE 'Europe/London')::date),
  ('Future', 'test-future', (now() AT TIME ZONE 'Europe/London')::date + 1);
INSERT INTO public.thoughts (title, slug) VALUES ('Draft', 'test-draft');

SELECT pg_temp.assert_true(
  (SELECT published_on IS NULL FROM public.thoughts WHERE slug = 'test-draft'), 'a new piece is a draft');

SELECT pg_temp.assert_refused($$INSERT INTO public.thoughts (title, slug) VALUES ('x', 'test-draft')$$, '23505', 'duplicate slug');
SELECT pg_temp.assert_refused(format($$INSERT INTO public.thoughts (title, slug) VALUES ('x', %L)$$, bad), '23514', 'refused slug: ' || bad)
FROM unnest(ARRAY['', 'Upper', 'two--hyphens', '-leading', 'trailing-', 'a space', E'line\n', repeat('a', 101), 'money-hub', 'year-in-hours']) AS bad;
SELECT pg_temp.assert_refused($$INSERT INTO public.thoughts (title) VALUES ('x')$$, '23502', 'slug is required');

-- A caller-chosen time zone must not bring tomorrow forward.
SET LOCAL TimeZone = 'Pacific/Kiritimati';

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT pg_temp.assert_true(
  (SELECT array_agg(slug) = ARRAY['test-published'] FROM public.thoughts WHERE slug LIKE 'test-%'), 'anon sees only the published piece');
SELECT pg_temp.assert_refused($$INSERT INTO public.thoughts (title, slug) VALUES ('x', 'test-x')$$, '42501', 'anon insert');
SELECT pg_temp.assert_refused($$UPDATE public.thoughts SET title = 'x'$$, '42501', 'anon update');
SELECT pg_temp.assert_refused($$DELETE FROM public.thoughts$$, '42501', 'anon delete');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
SELECT pg_temp.assert_true(
  (SELECT array_agg(slug) = ARRAY['test-published'] FROM public.thoughts WHERE slug LIKE 'test-%'), 'a non-admin sees only the published piece');
SELECT pg_temp.assert_refused($$INSERT INTO public.thoughts (title, slug) VALUES ('x', 'test-x')$$, '42501', 'non-admin insert');
WITH changed AS (UPDATE public.thoughts SET title = 'x' WHERE slug LIKE 'test-%' RETURNING 1)
SELECT pg_temp.assert_true((SELECT count(*) = 0 FROM changed), 'non-admin update changes nothing');
WITH gone AS (DELETE FROM public.thoughts WHERE slug LIKE 'test-%' RETURNING 1)
SELECT pg_temp.assert_true((SELECT count(*) = 0 FROM gone), 'non-admin delete removes nothing');

SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
SELECT pg_temp.assert_true(
  (SELECT count(*) = 3 FROM public.thoughts WHERE slug LIKE 'test-%'), 'the admin sees all three');
WITH changed AS (UPDATE public.thoughts SET published_on = NULL WHERE slug = 'test-published' RETURNING 1)
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM changed), 'the admin can unpublish');
RESET ROLE;

ROLLBACK;
