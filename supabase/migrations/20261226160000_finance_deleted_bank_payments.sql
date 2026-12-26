-- FIN-B12: a bank payment the owner deletes would be inserted again by the next
-- sync, which finds no row. Each such delete is remembered here.
-- Mirrors supabase/schemas/40_finance.sql. Changes no data: payments deleted
-- before this is applied are not known.
CREATE TABLE IF NOT EXISTS "public"."finance_deleted_bank_payments" (
    "profile_id" "uuid" NOT NULL,
    "transaction_id" "text" NOT NULL,
    -- The account the row was under, which is not always the one its bank sent it
    -- from. No foreign key: a linked account can be removed and come back under the same id.
    "account_id" "text",
    "provider_transaction_id" "text" NOT NULL,
    "deleted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "finance_deleted_bank_payments_pkey"
        PRIMARY KEY ("profile_id", "transaction_id"),
    CONSTRAINT "finance_deleted_bank_payments_profile_id_fkey"
        FOREIGN KEY ("profile_id") REFERENCES "public"."finance_profiles"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."finance_deleted_bank_payments" OWNER TO "postgres";

ALTER TABLE "public"."finance_deleted_bank_payments" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Only" ON "public"."finance_deleted_bank_payments";
CREATE POLICY "Admin Only" ON "public"."finance_deleted_bank_payments"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."finance_deleted_bank_payments" FROM "anon";
REVOKE ALL ON TABLE "public"."finance_deleted_bank_payments" FROM "authenticated";
GRANT SELECT, INSERT, DELETE ON TABLE "public"."finance_deleted_bank_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."finance_deleted_bank_payments" TO "service_role";

COMMENT ON TABLE "public"."finance_deleted_bank_payments" IS
    'Bank payments the owner deleted, by row id and as the bank names them, so a sync does not insert them again.';

CREATE OR REPLACE FUNCTION "public"."finance_remember_deleted_payments"()
    RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
BEGIN
    INSERT INTO public.finance_deleted_bank_payments (profile_id, transaction_id, account_id, provider_transaction_id)
    SELECT d.profile_id, d.id, d.account_id, d.provider_transaction_id
    FROM old_rows AS d
    WHERE d.provider_transaction_id IS NOT NULL
      -- Deleting a profile cascades to its payments, and its row is already gone.
      AND EXISTS (SELECT 1 FROM public.finance_profiles AS p WHERE p.id = d.profile_id)
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."finance_remember_deleted_payments"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."finance_remember_deleted_payments"() FROM PUBLIC, "anon", "authenticated", "service_role";

DROP TRIGGER IF EXISTS "tr_finance_transactions_remember_deleted" ON "public"."finance_transactions";
CREATE TRIGGER "tr_finance_transactions_remember_deleted"
    AFTER DELETE ON "public"."finance_transactions"
    REFERENCING OLD TABLE AS old_rows
    FOR EACH STATEMENT EXECUTE FUNCTION "public"."finance_remember_deleted_payments"();
