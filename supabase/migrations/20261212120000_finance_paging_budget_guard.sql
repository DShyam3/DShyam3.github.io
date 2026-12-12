CREATE INDEX IF NOT EXISTS "idx_finance_transactions_profile_date_id"
    ON "public"."finance_transactions" ("profile_id", "date", "id");

ALTER TABLE ONLY "public"."finance_budget_items"
    DROP CONSTRAINT "finance_budget_items_category_id_fkey";

-- A concurrent child blocks a category delete. A profile still deletes both
-- tables together, so check the relationship at the end of the transaction.
ALTER TABLE ONLY "public"."finance_budget_items"
    ADD CONSTRAINT "finance_budget_items_category_id_fkey" FOREIGN KEY ("category_id")
    REFERENCES "public"."finance_budget_categories"("id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED;
