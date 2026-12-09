-- Phase 2: Composable category rule conditions + persistent dismissed
-- suggestions (for Transaction fixes, Budget suggestions, and Insights).

ALTER TABLE "public"."finance_category_rules"
    ADD COLUMN IF NOT EXISTS "account_id" "text",
    ADD COLUMN IF NOT EXISTS "min_amount" numeric,
    ADD COLUMN IF NOT EXISTS "max_amount" numeric,
    ADD COLUMN IF NOT EXISTS "direction" "text";

ALTER TABLE "public"."finance_category_rules"
    DROP CONSTRAINT IF EXISTS "finance_category_rules_direction_check";

ALTER TABLE "public"."finance_category_rules"
    ADD CONSTRAINT "finance_category_rules_direction_check"
    CHECK ("direction" IS NULL OR "direction" IN ('spend', 'income'));

CREATE TABLE IF NOT EXISTS "public"."finance_dismissed_suggestions" (
    "id" "text" NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "fingerprint" "text" NOT NULL,
    "dismissed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "finance_dismissed_suggestions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "finance_dismissed_suggestions_profile_id_fkey"
        FOREIGN KEY ("profile_id") REFERENCES "public"."finance_profiles"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."finance_dismissed_suggestions" OWNER TO "postgres";

CREATE UNIQUE INDEX IF NOT EXISTS "idx_finance_dismissed_suggestions_profile_fingerprint"
    ON "public"."finance_dismissed_suggestions" ("profile_id", "fingerprint");

ALTER TABLE "public"."finance_dismissed_suggestions" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Only" ON "public"."finance_dismissed_suggestions";
CREATE POLICY "Admin Only" ON "public"."finance_dismissed_suggestions"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."finance_dismissed_suggestions" FROM "anon";
REVOKE ALL ON TABLE "public"."finance_dismissed_suggestions" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."finance_dismissed_suggestions" TO "authenticated";
GRANT ALL ON TABLE "public"."finance_dismissed_suggestions" TO "service_role";

COMMENT ON TABLE "public"."finance_dismissed_suggestions" IS
    'Dismissed deterministic finance suggestions (Transaction fixes, Budget rebalance proposals, Insights) keyed by profile and deterministic fingerprint.';
