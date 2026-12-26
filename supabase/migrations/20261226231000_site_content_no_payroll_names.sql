-- ABO-B4, step 2 of 2: the roles stop carrying the names finance_payroll_names
-- now holds. Apply it only once the site that reads that table is live.

-- Again, for a name added since step 1: nothing is removed before it is copied.
INSERT INTO "public"."finance_payroll_names" ("role_key", "names")
SELECT "key", ARRAY(SELECT jsonb_array_elements_text("metadata" -> 'aliases'))
FROM "public"."site_content"
WHERE jsonb_typeof("metadata" -> 'aliases') = 'array' AND "metadata" -> 'aliases' <> '[]'::jsonb
ON CONFLICT ("role_key") DO NOTHING;

UPDATE "public"."site_content" SET "metadata" = "metadata" - 'aliases' WHERE "metadata" ? 'aliases';

-- A page left open from before would write them back when a role is saved.
ALTER TABLE "public"."site_content"
    ADD CONSTRAINT "site_content_no_payroll_names" CHECK (NOT ("metadata" ? 'aliases'));
