-- Keep durable allowances out of rate_limits, whose sweep removes old rows.
-- Streaming starts disabled. Seed its current UTC billing start and used count
-- from the provider before enabling the sync. A missing row never grants calls.
CREATE TABLE public.api_request_budgets (
    provider text PRIMARY KEY CHECK (provider IN ('omdb', 'streaming_availability')),
    period_start timestamptz NOT NULL CHECK (isfinite(period_start)),
    reserved integer NOT NULL CHECK (reserved BETWEEN 0 AND 900),
    reported_used integer CHECK (reported_used BETWEEN 0 AND 1000),
    reported_at timestamptz,
    CHECK ((reported_used IS NULL) = (reported_at IS NULL)),
    CHECK (reported_at IS NULL OR (provider = 'streaming_availability'
        AND reported_at >= period_start AND isfinite(reported_at))),
    CHECK (CASE WHEN provider = 'omdb'
        THEN (period_start AT TIME ZONE 'UTC')::time = time '00:00'
        ELSE extract(day FROM period_start AT TIME ZONE 'UTC') <= 28 END)
);

CREATE TABLE public.streaming_link_checks (
    imdb_id text PRIMARY KEY CHECK (imdb_id ~ '^tt[0-9]{7,10}$'),
    checked_at timestamptz NOT NULL,
    retry_at timestamptz NOT NULL
);

-- Only the service role can claim or defer work. Admins see aggregate counts
-- through get_active_rate_limits, never the list of titles.
ALTER TABLE public.api_request_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.streaming_link_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_request_budgets, public.streaming_link_checks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.api_request_budgets, public.streaming_link_checks TO service_role;

-- Shift the billing anniversary to the first of the month before truncating.
-- The anchor is valid in every month, including February.
CREATE OR REPLACE FUNCTION public.api_budget_windows(p_at timestamptz)
RETURNS TABLE (provider text, window_start timestamptz, resets_at timestamptz, reserved integer)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
SET timezone = 'UTC'
AS $$
    WITH periods AS (
        SELECT b.*, b.period_start - date_trunc('month', b.period_start) AS anchor
        FROM public.api_request_budgets b WHERE b.period_start <= p_at
    ), active AS (
        SELECT p.*, CASE WHEN p.provider = 'omdb' THEN date_trunc('day', p_at)
            ELSE date_trunc('month', p_at - p.anchor) + p.anchor END AS starts_at
        FROM periods p
    )
    SELECT a.provider, a.starts_at,
        a.starts_at + CASE WHEN a.provider = 'omdb' THEN interval '1 day' ELSE interval '1 month' END,
        CASE WHEN a.starts_at = a.period_start THEN a.reserved ELSE 0 END
    FROM active a;
$$;
REVOKE ALL ON FUNCTION public.api_budget_windows(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_budget_windows(timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_api_requests(p_provider text, p_requested integer)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
    v_now timestamptz;
    v_day timestamptz;
    v_budget record;
    v_granted integer;
BEGIN
    IF p_requested IS NULL OR p_requested <= 0 THEN RETURN 0; END IF;
    IF p_provider = 'omdb' AND NOT EXISTS (
        SELECT FROM public.api_request_budgets WHERE provider = 'omdb'
    ) THEN
        -- Include calls from before deployment when first used mid-day.
        v_day := date_trunc('day', clock_timestamp());
        INSERT INTO public.api_request_budgets (provider, period_start, reserved)
        SELECT 'omdb', v_day, least(900, coalesce(sum(request_count), 0))
        FROM public.api_usage_events
        WHERE provider = 'omdb' AND source IN ('cron', 'edge')
          AND occurred_at >= v_day AND occurred_at < v_day + interval '1 day'
        ON CONFLICT (provider) DO NOTHING;
    END IF;

    PERFORM FROM public.api_request_budgets WHERE provider = p_provider FOR UPDATE;
    IF NOT FOUND THEN RETURN 0; END IF;
    v_now := clock_timestamp();
    SELECT * INTO v_budget FROM public.api_budget_windows(v_now) WHERE provider = p_provider;
    -- A batch can take up to 100 seconds. Do not spend it across a reset.
    IF NOT FOUND OR v_budget.resets_at <= v_now + interval '2 minutes' THEN RETURN 0; END IF;
    v_granted := least(p_requested, 900 - v_budget.reserved);
    IF v_granted > 0 THEN
        UPDATE public.api_request_budgets
        SET period_start = v_budget.window_start, reserved = v_budget.reserved + v_granted,
            reported_used = CASE WHEN period_start = v_budget.window_start THEN reported_used END,
            reported_at = CASE WHEN period_start = v_budget.window_start THEN reported_at END
        WHERE provider = p_provider;
    END IF;
    RETURN v_granted;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_api_requests(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_api_requests(text, integer) TO service_role;

-- A response may include calls made outside the site, but cannot release
-- requests that another worker reserved and has yet to send.
CREATE OR REPLACE FUNCTION public.report_streaming_usage(p_used integer, p_observed_at timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_now timestamptz;
    v_budget record;
BEGIN
    IF p_used IS NULL OR p_used NOT BETWEEN 0 AND 1000 OR p_observed_at IS NULL THEN RETURN false; END IF;
    PERFORM FROM public.api_request_budgets WHERE provider = 'streaming_availability' FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
    v_now := clock_timestamp();
    SELECT * INTO v_budget FROM public.api_budget_windows(v_now) WHERE provider = 'streaming_availability';
    IF NOT FOUND OR p_observed_at < v_budget.window_start OR p_observed_at > v_now THEN RETURN false; END IF;

    UPDATE public.api_request_budgets
    SET period_start = v_budget.window_start, reserved = greatest(v_budget.reserved, least(900, p_used)),
        reported_used = p_used, reported_at = p_observed_at
    WHERE provider = 'streaming_availability'
      AND (period_start < v_budget.window_start OR reported_at IS NULL
           OR (reported_at < p_observed_at AND reported_used <= p_used));
    RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.report_streaming_usage(integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_streaming_usage(integer, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_streaming_lookups(p_candidates text[], p_max integer)
RETURNS text[]
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
    v_now timestamptz;
    v_budget record;
    v_slots integer;
    v_limit integer;
    v_ids text[];
    v_granted integer;
BEGIN
    IF p_max IS NULL OR p_max <= 0 OR coalesce(cardinality(p_candidates), 0) = 0 THEN RETURN '{}'; END IF;
    -- Serialize candidate selection as well as spending so concurrent runs
    -- see one another's claims before selecting the next batch.
    PERFORM FROM public.api_request_budgets WHERE provider = 'streaming_availability' FOR UPDATE;
    IF NOT FOUND THEN RETURN '{}'; END IF;
    v_now := clock_timestamp();
    SELECT * INTO v_budget FROM public.api_budget_windows(v_now) WHERE provider = 'streaming_availability';
    IF NOT FOUND OR v_budget.reserved >= 900 THEN RETURN '{}'; END IF;

    -- A worker can dispatch for 100 seconds. Keep manual and scheduled batches apart.
    IF EXISTS (
        SELECT FROM public.streaming_link_checks WHERE checked_at > v_now - interval '110 seconds'
    ) THEN RETURN '{}'; END IF;

    -- Share unused capacity across the remaining 06:00, 06:10 and 06:20 runs.
    SELECT count(*) INTO v_slots
    FROM generate_series(date_trunc('day', v_now), v_budget.resets_at, interval '1 day') d(day_start)
    CROSS JOIN (VALUES (interval '6 hours'), (interval '6 hours 10 minutes'), (interval '6 hours 20 minutes')) s(at_time)
    WHERE d.day_start + s.at_time > v_now - interval '10 minutes'
      AND d.day_start + s.at_time < v_budget.resets_at - interval '2 minutes';
    v_limit := least(p_max, 20, ceil((900 - v_budget.reserved)::numeric / greatest(1, v_slots))::integer);

    v_ids := ARRAY(
        SELECT c.imdb_id
        FROM unnest(p_candidates) WITH ORDINALITY AS c(imdb_id, position)
        LEFT JOIN public.streaming_link_checks l ON l.imdb_id = c.imdb_id
        WHERE c.imdb_id ~ '^tt[0-9]{7,10}$' AND (l.retry_at IS NULL OR l.retry_at <= v_now)
        GROUP BY c.imdb_id, l.checked_at
        ORDER BY l.checked_at NULLS FIRST, min(c.position)
        LIMIT v_limit
    );
    v_granted := public.reserve_api_requests('streaming_availability', cardinality(v_ids));
    IF v_granted = 0 THEN RETURN '{}'; END IF;
    v_ids := v_ids[1:v_granted];
    INSERT INTO public.streaming_link_checks (imdb_id, checked_at, retry_at)
    SELECT id, v_now, v_now + interval '15 minutes' FROM unnest(v_ids) AS ids(id)
    ON CONFLICT (imdb_id) DO UPDATE SET checked_at = excluded.checked_at, retry_at = excluded.retry_at;
    RETURN v_ids;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_streaming_lookups(text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_streaming_lookups(text[], integer) TO service_role;

-- Admins see recent rate windows and current provider allowances in one call.
CREATE OR REPLACE FUNCTION "public"."get_active_rate_limits"()
    RETURNS TABLE (
        "key" "text",
        "window_start" timestamp with time zone,
        "count" integer
    )
    LANGUAGE "plpgsql"
    SECURITY DEFINER
    SET search_path = ''
    AS $$
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT rl.key, rl.window_start, rl.count
    FROM public.rate_limits rl
    WHERE rl.window_start >= now() - interval '5 minutes'
       OR (rl.window_start >= now() - interval '10 minutes'
           AND (rl.key LIKE 'tmdb-proxy:%:film-universes' OR rl.key LIKE 'tmdb-proxy:%:tv-spinoffs'))
    ORDER BY rl.window_start DESC, rl.count DESC;

    RETURN QUERY
    WITH budgets AS (SELECT * FROM public.api_budget_windows(now()))
    SELECT 'budget:' || b.provider, b.window_start, b.reserved FROM budgets b
    UNION ALL
    SELECT 'provider:' || b.provider, r.reported_at, r.reported_used
    FROM budgets b
    JOIN public.api_request_budgets r ON r.provider = b.provider AND r.period_start = b.window_start
    WHERE r.reported_at IS NOT NULL
    UNION ALL
    -- A longer window can already have lost its first raw events to rollup.
    SELECT 'recorded:' || b.provider, b.window_start, coalesce(sum(e.request_count), 0)::integer
    FROM budgets b
    LEFT JOIN public.api_usage_events e ON e.provider = b.provider AND e.source IN ('cron', 'edge')
        AND e.occurred_at >= b.window_start AND e.occurred_at <= now()
    WHERE b.window_start >= (((now() AT TIME ZONE 'Europe/London')::date - 30)::timestamp AT TIME ZONE 'Europe/London')
    GROUP BY b.provider, b.window_start;
END;
$$;

ALTER FUNCTION "public"."get_active_rate_limits"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."get_active_rate_limits"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."get_active_rate_limits"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."get_active_rate_limits"() FROM "authenticated";
GRANT EXECUTE ON FUNCTION "public"."get_active_rate_limits"() TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."get_active_rate_limits"() TO "service_role";
