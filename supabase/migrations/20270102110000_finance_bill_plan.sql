-- What a subscription's plan gives, its next price, its tickets and how full its storage is, as typed.
-- Existing rows stay empty. The table's own row security and grants already cover the column.

ALTER TABLE "public"."finance_recurring_bills"
    ADD COLUMN IF NOT EXISTS "plan" "jsonb";

ALTER TABLE "public"."finance_recurring_bills"
    DROP CONSTRAINT IF EXISTS "finance_recurring_bills_plan_check";
ALTER TABLE "public"."finance_recurring_bills"
    ADD CONSTRAINT "finance_recurring_bills_plan_check" CHECK ("jsonb_typeof"("plan") = 'object');

COMMENT ON COLUMN "public"."finance_recurring_bills"."plan" IS
    'What the owner typed about a subscription: which known plan it is, a price change with its date, what else it gives, tickets with their last day, and storage readings. NULL when nothing was. Read by asBillPlan in src/lib/finance/bill-plan.ts.';
