-- Links a refund or friend-reimbursement inflow transaction to its parent
-- spending transaction so spending totals reflect net out-of-pocket cost
-- without mutating raw bank amounts.

CREATE TABLE IF NOT EXISTS "public"."finance_transaction_netting" (
    "id" "text" NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "parent_transaction_id" "text" NOT NULL,
    "inflow_transaction_id" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "finance_transaction_netting_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "finance_transaction_netting_profile_id_fkey"
        FOREIGN KEY ("profile_id") REFERENCES "public"."finance_profiles"("id") ON DELETE CASCADE,
    CONSTRAINT "finance_transaction_netting_profile_parent_fkey"
        FOREIGN KEY ("profile_id", "parent_transaction_id")
        REFERENCES "public"."finance_transactions"("profile_id", "id") ON DELETE CASCADE,
    CONSTRAINT "finance_transaction_netting_profile_inflow_fkey"
        FOREIGN KEY ("profile_id", "inflow_transaction_id")
        REFERENCES "public"."finance_transactions"("profile_id", "id") ON DELETE CASCADE,
    CONSTRAINT "finance_transaction_netting_distinct_legs_check"
        CHECK ("parent_transaction_id" <> "inflow_transaction_id"),
    CONSTRAINT "finance_transaction_netting_kind_check"
        CHECK ("kind" IN ('refund', 'reimbursement'))
);

ALTER TABLE "public"."finance_transaction_netting" OWNER TO "postgres";

-- One inflow nets against at most one parent spend; multiple friend
-- reimbursements may net against the same parent spend.
CREATE UNIQUE INDEX IF NOT EXISTS "idx_finance_transaction_netting_profile_inflow"
    ON "public"."finance_transaction_netting" ("profile_id", "inflow_transaction_id");

CREATE INDEX IF NOT EXISTS "idx_finance_transaction_netting_profile_parent"
    ON "public"."finance_transaction_netting" ("profile_id", "parent_transaction_id");

ALTER TABLE "public"."finance_transaction_netting" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Only" ON "public"."finance_transaction_netting";
CREATE POLICY "Admin Only" ON "public"."finance_transaction_netting"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."finance_transaction_netting" FROM "anon";
REVOKE ALL ON TABLE "public"."finance_transaction_netting" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."finance_transaction_netting" TO "authenticated";
GRANT ALL ON TABLE "public"."finance_transaction_netting" TO "service_role";

COMMENT ON TABLE "public"."finance_transaction_netting" IS
    'Links a refund or friend-reimbursement inflow to a parent spending transaction so spending totals reflect net out-of-pocket cost without mutating raw bank amounts.';
