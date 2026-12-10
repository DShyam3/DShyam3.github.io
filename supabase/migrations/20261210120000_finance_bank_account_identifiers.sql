-- Let the owner tell apart accounts that share a name: UK sort code plus the
-- last 4 digits of the account (or card) number. Last 4 only, never the full
-- number (data minimisation).
BEGIN;

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "sort_code" text,
    ADD COLUMN IF NOT EXISTS "account_number_last4" text;

ALTER TABLE ONLY "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_sort_code_check";
ALTER TABLE ONLY "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_sort_code_check"
    CHECK (("sort_code" IS NULL) OR ("sort_code" ~ '^[0-9]{6}$'));

ALTER TABLE ONLY "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_account_number_last4_check";
ALTER TABLE ONLY "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_account_number_last4_check"
    CHECK (("account_number_last4" IS NULL) OR ("account_number_last4" ~ '^[0-9]{4}$'));

COMMENT ON COLUMN "public"."finance_bank_accounts"."sort_code" IS
    'UK sort code as exactly 6 digits, no dashes. truelayer-sync writes it from TrueLayer''s `account_number.sort_code`; otherwise the owner can enter it by hand. NULL means unknown. Never sent to a model -- the Ask Your Money projection is an allowlist and does not include it.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."account_number_last4" IS
    'Last 4 digits of the account number (or of the card number for credit cards) -- deliberately not the full number, so sort code plus last 4 is enough to tell same-named accounts apart. truelayer-sync writes it from the last 4 of TrueLayer''s `account_number.number`, or from a card''s `partial_card_number`; otherwise the owner can enter it by hand. NULL means unknown. Never sent to a model -- the Ask Your Money projection is an allowlist and does not include it.';

COMMIT;
