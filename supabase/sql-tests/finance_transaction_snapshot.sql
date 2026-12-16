-- Run in an isolated, migrated local database.
BEGIN;
CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated;

SELECT pg_temp.assert_true(
  NOT has_function_privilege('anon', 'public.finance_transaction_snapshot(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.finance_transaction_snapshot(uuid)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.finance_transaction_snapshot(uuid)', 'EXECUTE'),
  'only authenticated API users can call the snapshot');
SELECT pg_temp.assert_true(
  (SELECT NOT prosecdef AND provolatile = 's' FROM pg_proc
   WHERE oid = 'public.finance_transaction_snapshot(uuid)'::regprocedure),
  'the snapshot is stable and uses the caller’s privileges');

INSERT INTO auth.users (id) VALUES
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');
INSERT INTO public.admin_users (user_id, email)
  VALUES ('10000000-0000-4000-8000-000000000001', 'ledger-test@example.invalid');
INSERT INTO public.finance_profiles (id, name) VALUES
  ('20000000-0000-4000-8000-000000000001', 'Test ledger'),
  ('20000000-0000-4000-8000-000000000002', 'Other ledger');
INSERT INTO public.finance_transactions
  (id, profile_id, name, merchant, provider_category, category, amount, date, is_reviewed, notes, tags, is_recurring)
VALUES
  ('test-b', '20000000-0000-4000-8000-000000000001', 'Second', NULL, NULL, NULL, 0, '2026-01-01', false, NULL, NULL, false),
  ('test-a', '20000000-0000-4000-8000-000000000001', 'First', 'Shop', 'bank', 'food', -1.23, '2026-01-01', true, 'Note', '{a,b}', NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SELECT pg_temp.assert_true(public.finance_transaction_snapshot('20000000-0000-4000-8000-000000000001') IS NULL,
  'a non-admin gets no data');

SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SELECT pg_temp.assert_true(public.finance_transaction_snapshot('20000000-0000-4000-8000-000000000003') IS NULL,
  'a missing profile cannot be mistaken for an empty ledger');
SELECT pg_temp.assert_true(public.finance_transaction_snapshot('20000000-0000-4000-8000-000000000002')::jsonb =
  '{"profile_id":"20000000-0000-4000-8000-000000000002","count":0,"rows":[]}'::jsonb,
  'an empty profile excludes the other profile’s transactions');

RESET ROLE;
INSERT INTO public.finance_transactions (id, profile_id, name, date)
SELECT 'row-' || n, '20000000-0000-4000-8000-000000000001', 'Fixture', '2026-01-02'
FROM generate_series(1, 19998) n;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  ledger jsonb := public.finance_transaction_snapshot('20000000-0000-4000-8000-000000000001')::jsonb;
BEGIN
  PERFORM pg_temp.assert_true(ledger->>'count' = '20000' AND jsonb_array_length(ledger->'rows') = 20000,
    'the full ledger fits at the ceiling, beyond one Data API page');
  PERFORM pg_temp.assert_true(ledger #> '{rows,0}' =
    '["test-a","First","Shop","bank","food",-1.23,"2026-01-01",true,null,null,null,"Note",["a","b"],null]'::jsonb
    AND ledger #>> '{rows,1,0}' = 'test-b', 'dates sort first, then IDs, with typed values in client order');
END $$;

INSERT INTO public.finance_transactions (id, profile_id, name, date)
VALUES ('overflow', '20000000-0000-4000-8000-000000000001', 'Fixture', '2026-01-03');
SELECT pg_temp.assert_true(public.finance_transaction_snapshot('20000000-0000-4000-8000-000000000001')::jsonb =
  '{"profile_id":"20000000-0000-4000-8000-000000000001","oversized":true}'::jsonb,
  'an oversized ledger returns only its profile ID and the pagination marker');
ROLLBACK;
