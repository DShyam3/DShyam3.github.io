-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

CREATE FUNCTION pg_temp.is_refused(statement text) RETURNS boolean
LANGUAGE plpgsql AS $$ BEGIN
  EXECUTE statement;
  RETURN false;
EXCEPTION WHEN insufficient_privilege OR check_violation THEN RETURN true;
END $$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'beliefs-owner@example.com'),
  ('00000000-0000-4000-8000-0000000000b2', 'beliefs-other@example.com');
INSERT INTO public.admin_users (user_id, email) VALUES ('00000000-0000-4000-8000-0000000000b1', 'beliefs-owner@example.com');

-- One saved before earlier wordings were kept, one after.
INSERT INTO public.beliefs (id, quote, worded_at) VALUES ('00000000-0000-4000-8000-0000000000c1', 'Old wording', NULL);
INSERT INTO public.beliefs (id, quote, author, why, certainty) VALUES ('00000000-0000-4000-8000-0000000000c2', 'First wording', 'Ann Example', 'First reason', 'working');

-- As the owner.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated","aal":"aal2"}', true);
SET LOCAL ROLE authenticated;

UPDATE public.beliefs SET why = 'Second reason', certainty = 'firm', reviewed_at = now() WHERE id = '00000000-0000-4000-8000-0000000000c2';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.belief_revisions), 'only a new wording makes an earlier one');

UPDATE public.beliefs SET quote = 'Second wording', author = NULL, change_note = 'A long walk' WHERE id = '00000000-0000-4000-8000-0000000000c2';
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 AND bool_and(quote = 'First wording' AND author = 'Ann Example' AND why = 'Second reason' AND certainty = 'firm'
     AND change_note = 'A long walk' AND worded_at IS NOT NULL AND replaced_at IS NOT NULL)
   FROM public.belief_revisions WHERE belief_id = '00000000-0000-4000-8000-0000000000c2'), 'the earlier wording is kept with what changed it');
SELECT pg_temp.assert_true(
  (SELECT change_note IS NULL FROM public.beliefs WHERE id = '00000000-0000-4000-8000-0000000000c2'), 'what changed it does not stay on the belief');

UPDATE public.beliefs SET quote = 'New wording' WHERE id = '00000000-0000-4000-8000-0000000000c1';
SELECT pg_temp.assert_true(
  (SELECT worded_at IS NULL AND change_note IS NULL FROM public.belief_revisions WHERE belief_id = '00000000-0000-4000-8000-0000000000c1'), 'no date is made up for a wording that has none');
SELECT pg_temp.assert_true(
  (SELECT worded_at IS NOT NULL FROM public.beliefs WHERE id = '00000000-0000-4000-8000-0000000000c1'), 'the new wording has its date');

SELECT pg_temp.assert_true(pg_temp.is_refused('UPDATE public.belief_revisions SET quote = ''x'''), 'an earlier wording cannot be changed');
SELECT pg_temp.assert_true(pg_temp.is_refused('DELETE FROM public.belief_revisions'), 'an earlier wording cannot be deleted by itself');
SELECT pg_temp.assert_true(pg_temp.is_refused('UPDATE public.beliefs SET change_note = ''x'''), 'a note without a new wording is refused, not dropped');
SELECT pg_temp.assert_true(pg_temp.is_refused('INSERT INTO public.beliefs (quote, change_note) VALUES (''x'', ''x'')'), 'nor kept on a new belief');
SELECT pg_temp.assert_true(pg_temp.is_refused('UPDATE public.beliefs SET certainty = ''maybe'''), 'only the three answers are taken');

-- If the earlier wording cannot be kept, the new one is not saved either.
RESET ROLE;
REVOKE INSERT ON public.belief_revisions FROM authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(pg_temp.is_refused('UPDATE public.beliefs SET quote = ''Lost'''), 'a change that cannot keep the old wording fails');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.beliefs WHERE quote = 'Lost'), 'and leaves the belief as it was');
RESET ROLE;
GRANT INSERT ON public.belief_revisions TO authenticated;

-- Signed in, but not the owner.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated","aal":"aal2"}', true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.beliefs) AND NOT EXISTS (SELECT 1 FROM public.belief_revisions), 'another account reads nothing');
SELECT pg_temp.assert_true(pg_temp.is_refused(
  'INSERT INTO public.belief_revisions (belief_id, quote) VALUES (''00000000-0000-4000-8000-0000000000c1'', ''x'')'), 'another account writes nothing');
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.assert_true(pg_temp.is_refused('SELECT 1 FROM public.beliefs') AND pg_temp.is_refused('SELECT 1 FROM public.belief_revisions'), 'a visitor is refused');
RESET ROLE;

DELETE FROM public.beliefs WHERE id = '00000000-0000-4000-8000-0000000000c2';
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.belief_revisions WHERE belief_id = '00000000-0000-4000-8000-0000000000c2'), 'a deleted belief takes its earlier wordings with it');

ROLLBACK;
