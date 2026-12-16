-- Only an explicit overflow marker permits pagination. NULL indicates no access or a missing profile.
CREATE OR REPLACE FUNCTION "public"."finance_transaction_snapshot"("p_profile_id" uuid)
    RETURNS json
    LANGUAGE sql STABLE SECURITY INVOKER
    SET search_path = ''
    AS $$
SELECT CASE
    WHEN (SELECT public.is_admin()) IS NOT TRUE THEN NULL
    WHEN NOT EXISTS (SELECT 1 FROM public.finance_profiles WHERE id = p_profile_id) THEN NULL
    WHEN EXISTS (
        SELECT 1 FROM public.finance_transactions
        WHERE profile_id = p_profile_id OFFSET 20000
    ) THEN json_build_object('profile_id', p_profile_id, 'oversized', true)
    ELSE (
        SELECT json_build_object(
            'profile_id', p_profile_id,
            'count', count(*),
            'rows', coalesce(json_agg(json_build_array(
                id, name, merchant, provider_category, category, amount, date, is_reviewed,
                account_id, bank_account_id, goal_id, notes, tags, is_recurring
            )), '[]'::json)
        )
        FROM (
            SELECT id, name, merchant, provider_category, category, amount, date, is_reviewed,
                   account_id, bank_account_id, goal_id, notes, tags, is_recurring
            FROM public.finance_transactions
            WHERE profile_id = p_profile_id
            ORDER BY date, id
        ) AS ledger
    )
END;
$$;

ALTER FUNCTION "public"."finance_transaction_snapshot"(uuid) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."finance_transaction_snapshot"(uuid) FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."finance_transaction_snapshot"(uuid) TO "authenticated";
