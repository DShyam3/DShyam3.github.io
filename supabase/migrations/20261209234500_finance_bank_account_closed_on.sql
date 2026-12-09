-- Allow accounts and cards to be marked closed (hidden from active lists)
-- without deleting historical transactions or distorting net worth history.
ALTER TABLE public.finance_bank_accounts
  ADD COLUMN IF NOT EXISTS closed_on date;

COMMENT ON COLUMN public.finance_bank_accounts.closed_on IS
  'YYYY-MM-DD date the account or card was closed. When non-null, the account is hidden from active account lists while keeping linked transactions and historical net worth intact.';
