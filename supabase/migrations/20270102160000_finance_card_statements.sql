-- Credit card statement and pending fields on finance_bank_accounts.
-- Populated by truelayer-sync when the bank returns them on /cards/:id/balance,
-- or entered manually by the owner. Full statement balance only (not minimum
-- payment); nullable for non-credit accounts and cards without a known statement.

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "statement_balance" numeric,
    ADD COLUMN IF NOT EXISTS "statement_date" "date",
    ADD COLUMN IF NOT EXISTS "statement_due_date" "date",
    ADD COLUMN IF NOT EXISTS "pending_balance" numeric;

ALTER TABLE ONLY "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_statement_balance_check",
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_statement_dates_check",
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_pending_balance_check";

ALTER TABLE ONLY "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_statement_balance_check"
    CHECK (("statement_balance" IS NULL) OR ("statement_balance" >= (0)::numeric)),
    ADD CONSTRAINT "finance_bank_accounts_statement_dates_check"
    CHECK (("statement_date" IS NULL) OR ("statement_due_date" IS NULL) OR ("statement_due_date" >= "statement_date")),
    ADD CONSTRAINT "finance_bank_accounts_pending_balance_check"
    CHECK (("pending_balance" IS NULL) OR ("pending_balance" >= (0)::numeric));

COMMENT ON COLUMN "public"."finance_bank_accounts"."statement_balance" IS
    'The full balance on the card''s latest statement in GBP (never the minimum payment). Populated from TrueLayer last_statement_balance when the bank returns one, or entered by the owner. NULL when unknown. Meaningful only for type ''credit''.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."statement_date" IS
    'YYYY-MM-DD date the card''s latest statement closed, when known from TrueLayer last_statement_date or entered by the owner. NULL when unknown.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."statement_due_date" IS
    'YYYY-MM-DD date the card''s latest statement is due, from TrueLayer payment_due_date or entered by the owner. NULL when unknown.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."pending_balance" IS
    'Pending (unsettled) card spending in GBP, derived by truelayer-sync from credit_limit - available - current on /cards/:id/balance. Included in open-cycle next-statement estimates without mutating settled balances. NULL when unknown.';
