-- Storage for splitting one payment across several categories.

CREATE TABLE IF NOT EXISTS "public"."finance_transaction_splits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "transaction_id" "text" NOT NULL,
    "position" smallint NOT NULL,
    "category" "text" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "finance_transaction_splits_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "finance_transaction_splits_profile_id_fkey"
        FOREIGN KEY ("profile_id") REFERENCES "public"."finance_profiles"("id") ON DELETE CASCADE,
    CONSTRAINT "finance_transaction_splits_profile_transaction_fkey"
        FOREIGN KEY ("profile_id", "transaction_id")
        REFERENCES "public"."finance_transactions"("profile_id", "id") ON DELETE CASCADE,
    CONSTRAINT "finance_transaction_splits_position_check"
        CHECK ("position" >= 1),
    CONSTRAINT "finance_transaction_splits_category_check"
        CHECK ("btrim"("category") <> '' AND "char_length"("category") <= 120),
    CONSTRAINT "finance_transaction_splits_amount_check"
        CHECK ("amount" > 0)
);

ALTER TABLE "public"."finance_transaction_splits" OWNER TO "postgres";

CREATE UNIQUE INDEX IF NOT EXISTS "idx_finance_transaction_splits_profile_transaction_position"
    ON "public"."finance_transaction_splits" ("profile_id", "transaction_id", "position");

ALTER TABLE "public"."finance_transaction_splits" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Only" ON "public"."finance_transaction_splits";
CREATE POLICY "Admin Only" ON "public"."finance_transaction_splits"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."finance_transaction_splits" FROM "anon";
REVOKE ALL ON TABLE "public"."finance_transaction_splits" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."finance_transaction_splits" TO "authenticated";
GRANT ALL ON TABLE "public"."finance_transaction_splits" TO "service_role";

COMMENT ON TABLE "public"."finance_transaction_splits" IS
    'The parts of one payment split across categories; they add up to the payment to the penny. Bank sync writes only the payment and never touches the parts, and a part is never a transfer.';

-- Replaces one payment's parts in a single step; NULL or [] removes the split.
CREATE OR REPLACE FUNCTION "public"."save_finance_transaction_split"("p_profile_id" uuid, "p_transaction_id" text, "p_parts" jsonb)
    RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
    v_amount numeric;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    -- Locks the payment so two saves cannot interleave their parts.
    SELECT amount INTO v_amount
    FROM public.finance_transactions
    WHERE profile_id = p_profile_id AND id = p_transaction_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002';
    END IF;

    IF p_parts IS NULL OR p_parts = '[]'::jsonb THEN
        DELETE FROM public.finance_transaction_splits
        WHERE profile_id = p_profile_id AND transaction_id = p_transaction_id;
        RETURN;
    END IF;

    -- Separate IFs: each one makes the next safe to evaluate.
    IF jsonb_typeof(p_parts) <> 'array' THEN
        RAISE EXCEPTION 'Invalid split' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_parts) NOT BETWEEN 2 AND 20 THEN
        RAISE EXCEPTION 'A split needs 2 to 20 parts' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_parts) AS part(value)
        WHERE CASE
            WHEN jsonb_typeof(part.value -> 'category') IS DISTINCT FROM 'string'
              OR jsonb_typeof(part.value -> 'amount') IS DISTINCT FROM 'number' THEN true
            ELSE btrim(part.value ->> 'category') = ''
              OR char_length(btrim(part.value ->> 'category')) > 120
              OR (part.value ->> 'amount')::numeric <= 0
              OR round((part.value ->> 'amount')::numeric, 2) <> (part.value ->> 'amount')::numeric
        END
    ) THEN
        RAISE EXCEPTION 'Invalid split part' USING ERRCODE = '22023';
    END IF;
    IF v_amount <= 0 OR (
        SELECT sum((part.value ->> 'amount')::numeric) FROM jsonb_array_elements(p_parts) AS part(value)
    ) <> round(v_amount, 2) THEN
        RAISE EXCEPTION 'Parts must add up to the payment' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.finance_transaction_splits
    WHERE profile_id = p_profile_id AND transaction_id = p_transaction_id;

    INSERT INTO public.finance_transaction_splits (profile_id, transaction_id, "position", category, amount)
    SELECT p_profile_id, p_transaction_id, part.ordinality,
           btrim(part.value ->> 'category'), (part.value ->> 'amount')::numeric
    FROM jsonb_array_elements(p_parts) WITH ORDINALITY AS part(value, ordinality);
END;
$$;

ALTER FUNCTION "public"."save_finance_transaction_split"(uuid, text, jsonb) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."save_finance_transaction_split"(uuid, text, jsonb) FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."save_finance_transaction_split"(uuid, text, jsonb) TO "authenticated";
