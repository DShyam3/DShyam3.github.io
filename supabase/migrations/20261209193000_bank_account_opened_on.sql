-- Optional account/card opening date so the account inspector can show how long
-- the owner has held a card or account even when bank transaction history starts later.

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "opened_on" "date";

COMMENT ON COLUMN "public"."finance_bank_accounts"."opened_on" IS
    'Date the account or card was opened (YYYY-MM-DD). Optional; when NULL, tenure falls back to the earliest recorded transaction on the account.';
