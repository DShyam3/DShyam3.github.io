-- How often a budget line is paid, when it is not monthly. Existing rows stay empty.

ALTER TABLE "public"."finance_budget_items"
    ADD COLUMN IF NOT EXISTS "every_weeks" smallint
        CONSTRAINT "finance_budget_items_every_weeks_check"
        CHECK ("every_weeks" BETWEEN 1 AND 52);

COMMENT ON COLUMN "public"."finance_budget_items"."every_weeks" IS
    'Weeks between payments of this line, e.g. 8 for a haircut every 8 weeks; NULL is every month. "spent" stays the cost a month, so the cost each time is worked out from the two and never stored.';
