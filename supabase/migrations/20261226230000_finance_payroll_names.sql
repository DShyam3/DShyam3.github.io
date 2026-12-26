-- ABO-B4, step 1 of 2: a private table for the names payslips are matched to a
-- role by, filled from the roles. Mirrors supabase/schemas/40_finance.sql.
-- Removes nothing, so the site live before this one keeps matching. Apply it
-- before publishing the site that reads the table.

CREATE TABLE IF NOT EXISTS "public"."finance_payroll_names" (
    "role_key" "text" NOT NULL,
    "names" "text"[] NOT NULL,
    CONSTRAINT "finance_payroll_names_pkey" PRIMARY KEY ("role_key"),
    CONSTRAINT "finance_payroll_names_role_key_fkey"
        FOREIGN KEY ("role_key") REFERENCES "public"."site_content"("key") ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT "finance_payroll_names_not_empty" CHECK (cardinality("names") > 0)
);

ALTER TABLE "public"."finance_payroll_names" OWNER TO "postgres";

ALTER TABLE "public"."finance_payroll_names" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."finance_payroll_names"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."finance_payroll_names" FROM "anon";
REVOKE ALL ON TABLE "public"."finance_payroll_names" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."finance_payroll_names" TO "authenticated";
GRANT ALL ON TABLE "public"."finance_payroll_names" TO "service_role";

COMMENT ON TABLE "public"."finance_payroll_names" IS
    'The names a role on the About page is paid under, where payslips carry a different one. Admin only: site_content, which holds the role, is public.';

INSERT INTO "public"."finance_payroll_names" ("role_key", "names")
SELECT "key", ARRAY(SELECT jsonb_array_elements_text("metadata" -> 'aliases'))
FROM "public"."site_content"
WHERE jsonb_typeof("metadata" -> 'aliases') = 'array' AND "metadata" -> 'aliases' <> '[]'::jsonb
ON CONFLICT ("role_key") DO NOTHING;
