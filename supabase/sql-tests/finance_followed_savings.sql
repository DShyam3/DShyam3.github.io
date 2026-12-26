-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated, service_role;

CREATE FUNCTION pg_temp.bal(account text) RETURNS numeric
LANGUAGE sql AS $$ SELECT balance FROM public.finance_bank_accounts WHERE id = account $$;
GRANT EXECUTE ON FUNCTION pg_temp.bal(text) TO authenticated, service_role;

SELECT pg_temp.assert_true(
  NOT has_function_privilege('anon', 'public.finance_followed_balance(public.finance_bank_accounts)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.finance_pocket_name(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.finance_normalise_token(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.finance_set_followed_balance()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.finance_follow_savings_after_write()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.capture_finance_snapshots()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.capture_finance_snapshots()', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.finance_followed_balance(public.finance_bank_accounts)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.finance_followed_balance(public.finance_bank_accounts)', 'EXECUTE'),
  'function grants');

INSERT INTO auth.users (id, email) VALUES ('10000000-0000-4000-8000-0000000000fa', 'follow-admin@example.test');
INSERT INTO public.admin_users (user_id, email, note) VALUES
  ('10000000-0000-4000-8000-0000000000fa', 'follow-admin@example.test', 'follow test');
INSERT INTO public.finance_profiles (id, name) VALUES
  ('20000000-0000-4000-8000-0000000000fa', 'Follow test'),
  ('20000000-0000-4000-8000-0000000000fb', 'Other follow test');

INSERT INTO public.finance_bank_accounts (id, profile_id, name, type, issuer, balance) VALUES
  ('tl_acc_fs_main', '20000000-0000-4000-8000-0000000000fa', 'Everyday', 'current', 'Example Bank', 900),
  ('tl_acc_fs_else', '20000000-0000-4000-8000-0000000000fa', 'Elsewhere', 'current', 'Sample Union', 900),
  ('fs-hand-current', '20000000-0000-4000-8000-0000000000fa', 'Cash tin', 'current', 'Example Bank', 20),
  ('tl_acc_fs_other', '20000000-0000-4000-8000-0000000000fb', 'Everyday', 'current', 'Example Bank', 900);

-- Payments exist before the accounts are typed, so the row trigger sees them.
INSERT INTO public.finance_transactions (id, profile_id, account_id, name, amount, date) VALUES
  ('fs-in', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 120, CURRENT_DATE - 5),
  ('fs-out', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', '  FROM   rainy-day   ACCOUNT ', -45.50, CURRENT_DATE - 3),
  ('fs-typed-day', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 1000, CURRENT_DATE - 10),
  ('fs-future', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 999, CURRENT_DATE + 1),
  ('fs-pocket', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Holiday account', 7, CURRENT_DATE - 4),
  ('fs-short', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rai account', 3, CURRENT_DATE - 4),
  ('fs-part-word', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rain account', 5, CURRENT_DATE - 4),
  ('fs-bank', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_else', 'To Rainy Day account', 11, CURRENT_DATE - 4),
  ('fs-hand', '20000000-0000-4000-8000-0000000000fa', 'fs-hand-current', 'To Rainy Day account', 17, CURRENT_DATE - 4),
  ('fs-profile', '20000000-0000-4000-8000-0000000000fb', 'tl_acc_fs_other', 'To Rainy Day account', 13, CURRENT_DATE - 4);

INSERT INTO public.finance_bank_accounts
    (id, profile_id, name, type, issuer, balance, balance_typed, balance_typed_on, interest_rate, closed_on) VALUES
  ('fs-rainy', '20000000-0000-4000-8000-0000000000fa', 'Rainy Day Saver', 'savings', ' example BANK ', 500, 500, CURRENT_DATE - 10, NULL, NULL),
  ('fs-nomatch', '20000000-0000-4000-8000-0000000000fa', 'Emergency Pot', 'savings', 'Example Bank', 321, 100, CURRENT_DATE - 10, 5, NULL),
  ('fs-closed', '20000000-0000-4000-8000-0000000000fa', 'Rainy Day Old', 'savings', 'Example Bank', 44, 100, CURRENT_DATE - 10, NULL, CURRENT_DATE - 1),
  ('tl_acc_fs_save', '20000000-0000-4000-8000-0000000000fa', 'Rainy Day Linked', 'savings', 'Example Bank', 55, 100, CURRENT_DATE - 10, NULL, NULL);

SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 574.50, 'a move in and a move out after the typed day');
SELECT pg_temp.assert_true(pg_temp.bal('fs-nomatch') = 321, 'no matching payment leaves the balance alone');
SELECT pg_temp.assert_true(pg_temp.bal('fs-closed') = 44, 'a closed account is left alone');
SELECT pg_temp.assert_true(pg_temp.bal('tl_acc_fs_save') = 55, 'a linked account is left alone');

DO $$ BEGIN
  UPDATE public.finance_bank_accounts SET balance_typed_on = NULL WHERE id = 'fs-rainy';
  RAISE EXCEPTION 'a typed balance without its day was accepted';
EXCEPTION WHEN check_violation THEN NULL;
END $$;

-- Twice is the same, and a touch that changes nothing writes no row.
UPDATE public.finance_bank_accounts SET balance = balance WHERE id = 'fs-rainy';
UPDATE public.finance_bank_accounts SET balance = balance WHERE id = 'fs-rainy';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 574.50, 'running twice gives the same');
CREATE TEMP TABLE fs_before AS SELECT ctid AS place FROM public.finance_bank_accounts WHERE id = 'fs-rainy';
UPDATE public.finance_transactions SET notes = 'seen' WHERE id = 'fs-in';
SELECT pg_temp.assert_true(
  (SELECT a.ctid = b.place FROM public.finance_bank_accounts a, fs_before b WHERE a.id = 'fs-rainy'),
  'an unchanged figure is not rewritten');

-- A signed-in administrator, under row level security.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000fa","role":"authenticated"}', true);
INSERT INTO public.finance_transactions (id, profile_id, bank_account_id, name, amount, date) VALUES
  ('fs-admin', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 25.50, CURRENT_DATE);
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 600, 'admin adds a payment dated today');
UPDATE public.finance_transactions SET amount = 35.50 WHERE id = 'fs-admin';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 610, 'editing a payment recomputes');
UPDATE public.finance_transactions SET name = 'Corner shop' WHERE id = 'fs-admin';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 574.50, 'renaming a payment away recomputes');
UPDATE public.finance_transactions SET name = 'To Rainy account' WHERE id = 'fs-admin';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 610, 'the first words of the account name match');
DELETE FROM public.finance_transactions WHERE id = 'fs-admin';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 574.50, 'deleting a payment recomputes');
-- A new typed balance restarts from it: nothing before today counts.
UPDATE public.finance_bank_accounts
   SET balance = 80, balance_typed = 80, balance_typed_on = CURRENT_DATE WHERE id = 'fs-rainy';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 80, 'typing a new balance restarts from it');
UPDATE public.finance_bank_accounts
   SET balance = 10, balance_typed = 10, balance_typed_on = CURRENT_DATE - 4 WHERE id = 'fs-rainy';
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 0, 'floored at zero');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
INSERT INTO public.finance_transactions (id, profile_id, account_id, name, amount, date) VALUES
  ('fs-sync', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 100, CURRENT_DATE - 1);
-- 10 - 45.50 + 100
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 64.50, 'service_role writes a payment');
INSERT INTO public.finance_transactions (id, profile_id, account_id, name, amount, date) VALUES
  ('fs-sync', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Rainy Day account', 110, CURRENT_DATE - 1)
  ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount;
SELECT pg_temp.assert_true(pg_temp.bal('fs-rainy') = 74.50, 'a bank sync upsert');
RESET ROLE;

-- Interest, worked by hand, with f = the daily factor, AER^(1/365). A payment
-- on the typed day is already in the typed figure but makes the account one
-- that follows. A year at 4.5% AER on 2000 is 2090.
INSERT INTO public.finance_transactions (id, profile_id, account_id, name, amount, date) VALUES
  ('fs-year', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Yearly account', 1, CURRENT_DATE - 365),
  -- At 100% AER, f = 2^(1/365) = 1.0019008377. 100 doubles to 200 in 365 days.
  -- Day 366 opens on 200 and closes on 200f + 100; the 364 days left give
  -- 200f^365 + 100f^364 = 400 + 200/f = 599.62. (Closing balance would be 600.)
  ('fs-two', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Double account', 1, CURRENT_DATE - 730),
  ('fs-two-mid', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Double account', 100, CURRENT_DATE - 364),
  -- Emptied today: the opening 1000 still earns 1000 * (f - 1) = 1.90.
  -- (Closing balance would earn nothing.)
  ('fs-empty', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'From Emptied account', -1000, CURRENT_DATE),
  -- Overdrawn by the first day, then topped up: no interest on a minus.
  -- Day 1 opens on 10 and closes on 10f - 50; day 2 closes on 10f + 50 = 60.02.
  ('fs-under-out', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'From Under account', -50, CURRENT_DATE - 1),
  ('fs-under-in', '20000000-0000-4000-8000-0000000000fa', 'tl_acc_fs_main', 'To Under account', 100, CURRENT_DATE);
INSERT INTO public.finance_bank_accounts
    (id, profile_id, name, type, issuer, balance, balance_typed, balance_typed_on, interest_rate) VALUES
  ('fs-yearly', '20000000-0000-4000-8000-0000000000fa', 'Yearly', 'savings', 'Example Bank', 2000, 2000, CURRENT_DATE - 365, 4.5),
  ('fs-double', '20000000-0000-4000-8000-0000000000fa', 'Double', 'savings', 'Example Bank', 100, 100, CURRENT_DATE - 730, 100),
  ('fs-emptied', '20000000-0000-4000-8000-0000000000fa', 'Emptied', 'savings', 'Example Bank', 1000, 1000, CURRENT_DATE - 1, 100),
  ('fs-under', '20000000-0000-4000-8000-0000000000fa', 'Under', 'savings', 'Example Bank', 10, 10, CURRENT_DATE - 2, 100);
SELECT pg_temp.assert_true(pg_temp.bal('fs-yearly') = 2090.00, 'a year of interest');
SELECT pg_temp.assert_true(pg_temp.bal('fs-double') = 599.62, 'a payment earns from the next day');
SELECT pg_temp.assert_true(pg_temp.bal('fs-emptied') = 1.90, 'interest on the opening balance of an emptied account');
SELECT pg_temp.assert_true(pg_temp.bal('fs-under') = 60.02, 'no interest while overdrawn, floor only at the end');

-- The nightly capture brings a stale figure up to date before storing it.
ALTER TABLE public.finance_bank_accounts DISABLE TRIGGER tr_finance_bank_accounts_follow_savings;
UPDATE public.finance_bank_accounts SET balance = 1 WHERE id = 'fs-yearly';
ALTER TABLE public.finance_bank_accounts ENABLE TRIGGER tr_finance_bank_accounts_follow_savings;
SET LOCAL ROLE service_role;
SELECT public.capture_finance_snapshots();
RESET ROLE;
SELECT pg_temp.assert_true(pg_temp.bal('fs-yearly') = 2090.00, 'capture touches the account');
SELECT pg_temp.assert_true(
  (SELECT balance = 2090.00 FROM public.finance_account_balance_snapshots
    WHERE account_id = 'fs-yearly' AND captured_on = CURRENT_DATE),
  'the snapshot stores the followed figure');

-- Deleting a linked account, then the whole profile, still works.
DELETE FROM public.finance_bank_accounts WHERE id = 'tl_acc_fs_main';
SELECT pg_temp.assert_true(pg_temp.bal('fs-yearly') = 2090.00, 'losing the linked account leaves the figure');
DELETE FROM public.finance_profiles WHERE id = '20000000-0000-4000-8000-0000000000fa';
SELECT pg_temp.assert_true(
  NOT EXISTS (SELECT 1 FROM public.finance_bank_accounts WHERE profile_id = '20000000-0000-4000-8000-0000000000fa'),
  'the profile is deleted');

SELECT 'finance_followed_savings passed' AS result;
ROLLBACK;
