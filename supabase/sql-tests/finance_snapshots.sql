-- Use the local stack. All test fixtures and snapshots roll back.
BEGIN;

INSERT INTO public.finance_profiles (id, name) VALUES ('20000000-0000-4000-8000-0000000000f1', 'Snapshot test');
INSERT INTO public.finance_profiles (id, name) VALUES ('20000000-0000-4000-8000-0000000000f2', 'No holdings test');
INSERT INTO public.finance_bank_accounts (id, profile_id, name, type, balance) VALUES
  ('snap-test-only-bank', '20000000-0000-4000-8000-0000000000f2', 'Current', 'current', 55),
  ('snap-test-current', '20000000-0000-4000-8000-0000000000f1', 'Current', 'current', 100),
  ('snap-test-card', '20000000-0000-4000-8000-0000000000f1', 'Card', 'credit', -40);
INSERT INTO public.finance_debts (id, profile_id, name, type, balance) VALUES
  ('snap-test-loan', '20000000-0000-4000-8000-0000000000f1', 'Loan', 'personal', 30);
INSERT INTO public.finance_investment_holdings
    (id, profile_id, name, shares, avg_price, current_price, current_price_known, category) VALUES
  ('snap-test-priced', '20000000-0000-4000-8000-0000000000f1', 'Priced fund', 2, 40, 50, true, 'ETF'),
  ('snap-test-unpriced', '20000000-0000-4000-8000-0000000000f1', 'Unpriced fund', 10, 99, 99, false, 'ETF');

DO $$
DECLARE
  snap record;
BEGIN
  IF has_function_privilege('anon', 'public.capture_finance_snapshots()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.capture_finance_snapshots()', 'EXECUTE') THEN
    RAISE EXCEPTION 'a signed-in or visiting role can capture snapshots';
  END IF;

  PERFORM public.capture_finance_snapshots();
  SELECT assets, liabilities, net_worth INTO snap
    FROM public.finance_net_worth_snapshots
   WHERE profile_id = '20000000-0000-4000-8000-0000000000f1' AND captured_on = CURRENT_DATE;
  -- 100 in the bank plus 2 x 50 priced; the unpriced holding adds nothing.
  -- Liabilities: the 40 overdrawn card plus the 30 loan.
  IF snap.assets IS DISTINCT FROM 200 OR snap.liabilities IS DISTINCT FROM 70
     OR snap.net_worth IS DISTINCT FROM 130 THEN
    RAISE EXCEPTION 'wrong snapshot: assets %, liabilities %, net worth %',
      snap.assets, snap.liabilities, snap.net_worth;
  END IF;
  -- A profile with no holdings: its bank balance alone.
  SELECT assets, liabilities, net_worth INTO snap
    FROM public.finance_net_worth_snapshots
   WHERE profile_id = '20000000-0000-4000-8000-0000000000f2' AND captured_on = CURRENT_DATE;
  IF snap.assets IS DISTINCT FROM 55 OR snap.liabilities IS DISTINCT FROM 0 OR snap.net_worth IS DISTINCT FROM 55 THEN
    RAISE EXCEPTION 'wrong snapshot without holdings: assets %, liabilities %, net worth %',
      snap.assets, snap.liabilities, snap.net_worth;
  END IF;
END;
$$;

ROLLBACK;
