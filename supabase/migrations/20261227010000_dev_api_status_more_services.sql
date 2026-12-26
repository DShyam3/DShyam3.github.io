-- The board has 13 services and get_api_status refused more than 12, so every
-- card read as unavailable. Grants and the admin check are unchanged.
-- Each Dev card supplies its providers. Take the newest 50 per provider
-- using the provider/time index, then the newest 50 across each card.
-- The bounds stop a runaway request; api-status.test.ts fails if the cards outgrow them.
CREATE OR REPLACE FUNCTION "public"."get_api_status"("p_groups" jsonb)
    RETURNS TABLE (
        id bigint, occurred_at timestamptz, provider text, endpoint text, source text,
        status_code integer, outcome text, duration_ms integer, request_count integer
    )
    LANGUAGE plpgsql STABLE SECURITY INVOKER
    SET search_path = ''
    AS $$
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(p_groups) IS DISTINCT FROM 'array' OR jsonb_array_length(p_groups) > 32
        OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(p_groups) AS g(providers)
            WHERE jsonb_typeof(g.providers) <> 'array' OR jsonb_array_length(g.providers) > 12
        ) THEN
        RAISE EXCEPTION 'Invalid service groups' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT card.*
    FROM jsonb_array_elements(p_groups) AS g(providers)
    CROSS JOIN LATERAL (
        SELECT recent.*
        FROM jsonb_array_elements_text(g.providers) AS p(name)
        CROSS JOIN LATERAL (
            SELECT e.id, e.occurred_at, e.provider, e.endpoint, e.source,
                   e.status_code, e.outcome, e.duration_ms, e.request_count
            FROM public.api_usage_events e
            WHERE e.provider = p.name
            ORDER BY e.occurred_at DESC, e.id DESC
            LIMIT 50
        ) recent
        ORDER BY recent.occurred_at DESC, recent.id DESC
        LIMIT 50
    ) card
    ORDER BY card.occurred_at DESC, card.id DESC;
END;
$$;

ALTER FUNCTION "public"."get_api_status"(jsonb) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."get_api_status"(jsonb) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."get_api_status"(jsonb) TO "authenticated";
