-- Let a recurring bill record which credit card account it pays off.
-- Optional: NULL means the bill pays no card. Plain text with no foreign key,
-- the same as the sibling linked_account_id.
BEGIN;

ALTER TABLE "public"."finance_recurring_bills"
    ADD COLUMN IF NOT EXISTS "pays_account_id" text;

COMMENT ON COLUMN "public"."finance_recurring_bills"."pays_account_id" IS
    'The id of the credit card account this bill pays off. NULL when it pays no card.';

COMMIT;
