-- ABO-B4, step 2 of 2: the roles stop carrying the names finance_payroll_names
-- now holds. Apply it only once the site that reads that table is live.

-- Again, joined to what step 1 copied, for a name added since.
INSERT INTO "public"."finance_payroll_names" AS "kept" ("role_key", "names")
SELECT "key", ARRAY(SELECT jsonb_array_elements_text("metadata" -> 'aliases'))
FROM "public"."site_content"
WHERE jsonb_typeof("metadata" -> 'aliases') = 'array' AND "metadata" -> 'aliases' <> '[]'::jsonb
ON CONFLICT ("role_key") DO UPDATE
    SET "names" = ARRAY(SELECT DISTINCT unnest("kept"."names" || EXCLUDED."names"));

-- Only lists were copied, so anything else stops the migration rather than being lost.
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM "public"."site_content"
        WHERE jsonb_typeof("metadata" -> 'aliases') NOT IN ('array', 'null')
    ) THEN
        RAISE EXCEPTION 'A role holds payroll names that are not a list. Copy them first.';
    END IF;
END $$;

UPDATE "public"."site_content" SET "metadata" = "metadata" - 'aliases' WHERE "metadata" ? 'aliases';

-- A page left open from before would write them back when a role is saved.
ALTER TABLE "public"."site_content"
    ADD CONSTRAINT "site_content_no_payroll_names" CHECK (NOT ("metadata" ? 'aliases'));
