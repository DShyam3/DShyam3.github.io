-- Let the owner record an account's interest rate (AER, percent a year).
-- Optional: NULL means not stated.
BEGIN;

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "interest_rate" numeric;

ALTER TABLE ONLY "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_interest_rate_check";
ALTER TABLE ONLY "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_interest_rate_check"
    CHECK (("interest_rate" IS NULL) OR (("interest_rate" >= (0)::numeric) AND ("interest_rate" <= (100)::numeric)));

COMMENT ON COLUMN "public"."finance_bank_accounts"."interest_rate" IS
    'The account''s interest rate as AER, in percent a year (4.5 means 4.5%). Entered by the owner. NULL means not stated, not zero. Between 0 and 100 inclusive.';

COMMIT;
