-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated, service_role;

CREATE FUNCTION pg_temp.remembered(payment text) RETURNS bigint
LANGUAGE sql AS $$
  SELECT count(*) FROM public.finance_deleted_bank_payments WHERE provider_transaction_id = payment
$$;
GRANT EXECUTE ON FUNCTION pg_temp.remembered(text) TO authenticated, service_role;

SELECT pg_temp.assert_true(
  NOT has_table_privilege('anon', 'public.finance_deleted_bank_payments', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  AND NOT has_table_privilege('authenticated', 'public.finance_deleted_bank_payments', 'UPDATE, TRUNCATE, REFERENCES, TRIGGER')
  AND has_table_privilege('authenticated', 'public.finance_deleted_bank_payments', 'SELECT')
  AND has_table_privilege('authenticated', 'public.finance_deleted_bank_payments', 'INSERT')
  AND has_table_privilege('authenticated', 'public.finance_deleted_bank_payments', 'DELETE')
  AND has_table_privilege('service_role', 'public.finance_deleted_bank_payments', 'SELECT')
  AND NOT has_function_privilege('anon', 'public.finance_remember_deleted_payments()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.finance_remember_deleted_payments()', 'EXECUTE'),
  'grants');

INSERT INTO auth.users (id, email) VALUES ('10000000-0000-4000-8000-0000000000da', 'deleted-admin@example.test');
INSERT INTO public.admin_users (user_id, email, note) VALUES
  ('10000000-0000-4000-8000-0000000000da', 'deleted-admin@example.test', 'deleted payment test');
INSERT INTO public.finance_profiles (id, name) VALUES
  ('20000000-0000-4000-8000-0000000000da', 'Deleted payment test');
INSERT INTO public.finance_bank_accounts (id, profile_id, name, type, issuer, balance) VALUES
  ('tl_acc_dp_main', '20000000-0000-4000-8000-0000000000da', 'Everyday', 'current', 'Example Bank', 900);
INSERT INTO public.finance_transactions (id, profile_id, account_id, provider_transaction_id, name, amount, date) VALUES
  ('dp-bank', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', 'dp-p1', 'Corner shop', -4, CURRENT_DATE - 4),
  ('dp-hand', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', NULL, 'Market stall', -6, CURRENT_DATE - 4),
  ('dp-move', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', 'dp-p2', 'To Rainy Day account', 120, CURRENT_DATE - 3),
  ('dp-stays', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', 'dp-p3', 'To Rainy Day account', 30, CURRENT_DATE - 2),
  ('dp-loose', '20000000-0000-4000-8000-0000000000da', NULL, 'dp-p5', 'Kiosk', -2, CURRENT_DATE - 2),
  ('dp-last', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', 'dp-p4', 'Bakery', -3, CURRENT_DATE - 2);
INSERT INTO public.finance_bank_accounts
    (id, profile_id, name, type, issuer, balance, balance_typed, balance_typed_on) VALUES
  ('dp-rainy', '20000000-0000-4000-8000-0000000000da', 'Rainy Day Saver', 'savings', 'Example Bank', 500, 500, CURRENT_DATE - 10);

-- A signed-in administrator, under row level security.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000da","role":"authenticated"}', true);

DELETE FROM public.finance_transactions WHERE id IN ('dp-bank', 'dp-hand');
SELECT pg_temp.assert_true(pg_temp.remembered('dp-p1') = 1, 'a deleted bank payment is remembered');
SELECT pg_temp.assert_true(
  (SELECT count(*) = 1 FROM public.finance_deleted_bank_payments
    WHERE profile_id = '20000000-0000-4000-8000-0000000000da'),
  'a hand-added payment is not remembered');

DELETE FROM public.finance_transactions WHERE id = 'dp-loose';
SELECT pg_temp.assert_true(
  (SELECT transaction_id = 'dp-loose' AND account_id IS NULL FROM public.finance_deleted_bank_payments
    WHERE provider_transaction_id = 'dp-p5'),
  'one whose account is gone is remembered by its row id');

INSERT INTO public.finance_transactions (id, profile_id, account_id, provider_transaction_id, name, amount, date) VALUES
  ('dp-bank', '20000000-0000-4000-8000-0000000000da', 'tl_acc_dp_main', 'dp-p1', 'Corner shop', -4, CURRENT_DATE - 4);
DELETE FROM public.finance_transactions WHERE id = 'dp-bank';
SELECT pg_temp.assert_true(pg_temp.remembered('dp-p1') = 1, 'deleting the same payment twice');

SELECT pg_temp.assert_true(
  (SELECT balance = 650 FROM public.finance_bank_accounts WHERE id = 'dp-rainy'), 'the balance before');
DELETE FROM public.finance_transactions WHERE id = 'dp-move';
SELECT pg_temp.assert_true(
  (SELECT balance = 530 FROM public.finance_bank_accounts WHERE id = 'dp-rainy'),
  'a followed savings balance is still recomputed');
SELECT pg_temp.assert_true(pg_temp.remembered('dp-p2') = 1, 'and the payment is remembered');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
DELETE FROM public.finance_transactions WHERE id = 'dp-last';
SELECT pg_temp.assert_true(pg_temp.remembered('dp-p4') = 1, 'service_role deletes are remembered');
RESET ROLE;

-- A signed-in user who is not an administrator sees nothing.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000db","role":"authenticated"}', true);
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.finance_deleted_bank_payments), 'hidden from others');

-- The administrator deletes the whole profile, payments still in it.
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000da","role":"authenticated"}', true);
DELETE FROM public.finance_profiles WHERE id = '20000000-0000-4000-8000-0000000000da';
RESET ROLE;
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.finance_transactions WHERE profile_id = '20000000-0000-4000-8000-0000000000da')
  AND NOT EXISTS (SELECT 1 FROM public.finance_deleted_bank_payments WHERE profile_id = '20000000-0000-4000-8000-0000000000da'),
  'deleting a profile leaves nothing');

SELECT 'finance_deleted_bank_payments passed' AS result;
ROLLBACK;
