-- Flip inverted signs on historical TrueLayer-synced credit card transactions.
-- TrueLayer's Cards API returns purchases positive and repayments/refunds negative,
-- opposite to its Accounts API. Earlier truelayer-sync negated both, storing card
-- spend as negative and card repayments ("PAYMENT RECEIVED - THANK YOU") as positive.
-- Scoped strictly to TrueLayer card rows (provider_transaction_id IS NOT NULL and
-- tl_card_* account id) so manually/statement-imported cards are untouched.

UPDATE public.finance_transactions
SET amount = -amount
WHERE is_default = false
  AND provider_transaction_id IS NOT NULL
  AND (
    account_id LIKE 'tl_card_%'
    OR bank_account_id LIKE 'tl_card_%'
  );
