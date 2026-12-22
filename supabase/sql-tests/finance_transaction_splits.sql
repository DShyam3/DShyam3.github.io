-- Use the local stack. All test fixtures roll back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('10000000-0000-4000-8000-0000000000f8', 'split-admin@example.test'),
  ('10000000-0000-4000-8000-0000000000f9', 'split-visitor@example.test');
INSERT INTO public.admin_users (user_id, email, note) VALUES
  ('10000000-0000-4000-8000-0000000000f8', 'split-admin@example.test', 'split test');
INSERT INTO public.finance_profiles (id, name) VALUES
  ('20000000-0000-4000-8000-0000000000f8', 'Split test'),
  ('20000000-0000-4000-8000-0000000000f9', 'Other split test');
INSERT INTO public.finance_transactions (id, profile_id, name, category, amount, date) VALUES
  ('split-test-shop', '20000000-0000-4000-8000-0000000000f8', 'Sample Market', 'Groceries', 61.75, '2026-12-17'),
  ('split-test-refund', '20000000-0000-4000-8000-0000000000f8', 'Sample Market', 'Groceries', -10, '2026-12-18');

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  mine constant uuid := '20000000-0000-4000-8000-0000000000f8';
  good constant jsonb := '[{"category":"Groceries","amount":41.70},{"category":" Shopping ","amount":20.05}]';
  bad record;
  code text;
  saved text;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000f8","role":"authenticated"}', true);

  PERFORM public.save_finance_transaction_split(mine, 'split-test-shop', good);

  -- Each refusal must leave the saved parts as they are.
  FOR bad IN SELECT * FROM (VALUES
    ('a penny short', mine, 'split-test-shop', '[{"category":"A","amount":41.70},{"category":"B","amount":20.04}]'::jsonb, '22023'),
    ('one part', mine, 'split-test-shop', '[{"category":"A","amount":61.75}]', '22023'),
    ('a part below zero', mine, 'split-test-shop', '[{"category":"A","amount":71.75},{"category":"B","amount":-10}]', '22023'),
    ('part of a penny', mine, 'split-test-shop', '[{"category":"A","amount":61.745},{"category":"B","amount":0.005}]', '22023'),
    ('no category', mine, 'split-test-shop', '[{"category":" ","amount":41.70},{"category":"B","amount":20.05}]', '22023'),
    ('an amount as text', mine, 'split-test-shop', '[{"category":"A","amount":"41.70"},{"category":"B","amount":20.05}]', '22023'),
    ('not a list', mine, 'split-test-shop', '{"category":"A"}', '22023'),
    ('money in', mine, 'split-test-refund', '[{"category":"A","amount":5},{"category":"B","amount":5}]', '22023'),
    ('another profile', '20000000-0000-4000-8000-0000000000f9'::uuid, 'split-test-shop', good, 'P0002')
  ) AS t(what, profile, tx, parts, expected) LOOP
    code := NULL;
    BEGIN
      PERFORM public.save_finance_transaction_split(bad.profile, bad.tx, bad.parts);
    EXCEPTION WHEN OTHERS THEN
      code := SQLSTATE;
    END;
    IF code IS DISTINCT FROM bad.expected THEN
      RAISE EXCEPTION '%: expected %, got %', bad.what, bad.expected, coalesce(code, 'saved');
    END IF;
  END LOOP;

  SELECT string_agg(category || ' ' || amount, ', ' ORDER BY "position") INTO saved
    FROM public.finance_transaction_splits WHERE profile_id = mine;
  IF saved IS DISTINCT FROM 'Groceries 41.70, Shopping 20.05' THEN
    RAISE EXCEPTION 'wrong parts: %', saved;
  END IF;

  -- Signed in, but not the admin: sees nothing and saves nothing.
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
  IF EXISTS (SELECT 1 FROM public.finance_transaction_splits) THEN
    RAISE EXCEPTION 'a visitor can read split parts';
  END IF;
  code := NULL;
  BEGIN
    PERFORM public.save_finance_transaction_split(mine, 'split-test-shop', NULL);
  EXCEPTION WHEN OTHERS THEN
    code := SQLSTATE;
  END;
  IF code IS DISTINCT FROM '42501' THEN
    RAISE EXCEPTION 'a visitor can change a split: %', coalesce(code, 'saved');
  END IF;

  -- An empty list removes the split.
  PERFORM set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-0000000000f8","role":"authenticated"}', true);
  PERFORM public.save_finance_transaction_split(mine, 'split-test-shop', '[]');
  IF EXISTS (SELECT 1 FROM public.finance_transaction_splits WHERE profile_id = mine) THEN
    RAISE EXCEPTION 'the split was not removed';
  END IF;

  -- Deleting a payment takes its parts with it.
  PERFORM public.save_finance_transaction_split(mine, 'split-test-shop', good);
  DELETE FROM public.finance_transactions WHERE profile_id = mine AND id = 'split-test-shop';
  IF EXISTS (SELECT 1 FROM public.finance_transaction_splits WHERE profile_id = mine) THEN
    RAISE EXCEPTION 'parts outlived their payment';
  END IF;
END;
$$;

RESET ROLE;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.finance_transaction_splits', 'SELECT')
     OR has_function_privilege('anon', 'public.save_finance_transaction_split(uuid, text, jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'a visitor who is not signed in can reach splits';
  END IF;
END;
$$;

ROLLBACK;
