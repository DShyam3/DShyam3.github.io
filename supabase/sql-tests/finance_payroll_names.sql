-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.finance_payroll_names', 'SELECT'), 'anon cannot read');

INSERT INTO public.site_content (key, section, metadata) VALUES ('exp_test', 'experience', '{"company": "Apex Aerospace"}');
INSERT INTO public.finance_payroll_names (role_key, names) VALUES ('exp_test', '{Beacon Staffing}');

GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.finance_payroll_names), 'signed in without admin sees nothing');
RESET ROLE;

DO $$ BEGIN
  UPDATE public.site_content SET metadata = metadata || '{"aliases": ["Beacon Staffing"]}' WHERE key = 'exp_test';
  RAISE EXCEPTION 'Assertion failed: a public role took the names back';
EXCEPTION WHEN check_violation THEN NULL; END $$;

DELETE FROM public.site_content WHERE key = 'exp_test';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.finance_payroll_names WHERE role_key = 'exp_test'), 'names go with their role');

ROLLBACK;
