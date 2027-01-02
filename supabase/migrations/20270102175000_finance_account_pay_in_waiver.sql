-- Monthly pay-in target and fee-waiver fields on finance_bank_accounts.
-- Used for UK current accounts (such as reward/club accounts) whose monthly fee
-- is waived when a minimum amount is paid into the account each calendar month.
-- Nullable for accounts without a pay-in waiver requirement.

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "monthly_pay_in_target" numeric,
    ADD COLUMN IF NOT EXISTS "monthly_fee" numeric;

ALTER TABLE ONLY "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_monthly_pay_in_target_check",
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_monthly_fee_check";

ALTER TABLE ONLY "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_monthly_pay_in_target_check"
    CHECK (("monthly_pay_in_target" IS NULL) OR ("monthly_pay_in_target" > (0)::numeric)),
    ADD CONSTRAINT "finance_bank_accounts_monthly_fee_check"
    CHECK (("monthly_fee" IS NULL) OR ("monthly_fee" >= (0)::numeric));

COMMENT ON COLUMN "public"."finance_bank_accounts"."monthly_pay_in_target" IS
    'Minimum GBP to pay into a current account each calendar month to waive its monthly fee or unlock perks. NULL when the account has no monthly pay-in requirement.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."monthly_fee" IS
    'Monthly fee in GBP charged if monthly_pay_in_target is missed. NULL when not applicable.';
