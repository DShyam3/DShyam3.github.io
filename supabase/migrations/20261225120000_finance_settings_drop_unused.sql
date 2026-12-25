-- Drop two settings columns that nothing reads: the tax year comes from the
-- calendar, and savings types left the settings card.
--
-- ORDER MATTERS: the live site still writes tax_year when settings are saved.
-- Publish the new site build before applying this to hosted, or saving
-- settings fails.

ALTER TABLE "public"."finance_settings"
    DROP COLUMN IF EXISTS "tax_year",
    DROP COLUMN IF EXISTS "active_savings_types";

COMMENT ON COLUMN "public"."finance_recurring_bills"."detection_key" IS
    'The bank names of one bill, each a name and account, with a price in pence when only that price counts. Several are joined as a JSON list; one starting with "!" was taken off by hand.';
