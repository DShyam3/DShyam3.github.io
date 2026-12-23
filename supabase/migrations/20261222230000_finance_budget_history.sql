-- What each category's monthly budget was, and from when, so money left or
-- overspent in one month can be carried into the next.

ALTER TABLE "public"."finance_budget_categories"
    ADD COLUMN IF NOT EXISTS "budget_history" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL;

ALTER TABLE "public"."finance_budget_categories"
    DROP CONSTRAINT IF EXISTS "finance_budget_categories_budget_history_check";
ALTER TABLE "public"."finance_budget_categories"
    ADD CONSTRAINT "finance_budget_categories_budget_history_check"
    CHECK ("jsonb_typeof"("budget_history") = 'array');

COMMENT ON COLUMN "public"."finance_budget_categories"."budget_history" IS
    'What the monthly budget was, and from when: [{"from":"2026-12","amount":300}], oldest first. The first entry is the month carry-over starts. What carries into a month is worked out from this and the payments, never stored.';

-- Carry-over starts in December 2026, whenever this runs, from the budgets as they stand.
UPDATE "public"."finance_budget_categories"
SET "budget_history" = "jsonb_build_array"("jsonb_build_object"(
    'from', '2026-12',
    'amount', "budgeted"))
WHERE "budget_history" = '[]'::"jsonb" AND NOT "is_default" AND NOT "is_template";
