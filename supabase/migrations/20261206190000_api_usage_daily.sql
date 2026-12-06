-- Keep every API-usage count forever while capping the raw table: raw rows 30
-- days (plus each provider's newest 50), daily totals forever. Mirrors
-- supabase/schemas/03_api_usage.sql; the cron schedule lives only here.

-- Daily roll-up of api_usage_events. Raw rows are kept 30 days, plus each
-- provider's newest 50 whatever their age: the /dev status cards read those, and
-- the bank holiday feed is called four times a year. Daily totals are kept forever.
-- rollup_api_usage() runs nightly from pg_cron (scheduled in the migration).
--
-- duration_total_ms / timed_requests are stored as a sum and a count rather than
-- an average so days can be re-merged exactly; avg = total / timed.
CREATE TABLE IF NOT EXISTS "public"."api_usage_daily" (
    "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    "day" date NOT NULL,
    "provider" "text" NOT NULL,
    "source" "text" NOT NULL,
    "endpoint" "text" NOT NULL,
    "outcome" "text" NOT NULL,
    "status_code" integer,
    "requests" bigint NOT NULL,
    "duration_total_ms" bigint DEFAULT 0 NOT NULL,
    "timed_requests" bigint DEFAULT 0 NOT NULL,
    "last_at" timestamp with time zone NOT NULL,
    "rolled_up_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "api_usage_daily_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "api_usage_daily_outcome_check" CHECK (("outcome" = ANY (ARRAY['ok'::"text", 'rate_limited'::"text", 'error'::"text"]))),
    CONSTRAINT "api_usage_daily_requests_check" CHECK (("requests" >= 1)),
    CONSTRAINT "api_usage_daily_key" UNIQUE NULLS NOT DISTINCT ("day", "provider", "source", "endpoint", "outcome", "status_code")
);

ALTER TABLE "public"."api_usage_daily" OWNER TO "postgres";

CREATE INDEX IF NOT EXISTS "api_usage_daily_provider_day_idx"
    ON "public"."api_usage_daily" USING btree ("provider", "day" DESC);

ALTER TABLE "public"."api_usage_daily" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can read api_usage_daily" ON "public"."api_usage_daily"
    FOR SELECT
    USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."api_usage_daily" FROM "anon";
REVOKE ALL ON TABLE "public"."api_usage_daily" FROM "authenticated";

GRANT SELECT ON TABLE "public"."api_usage_daily" TO "authenticated";
GRANT ALL ON TABLE "public"."api_usage_daily" TO "service_role";

-- Folds raw days before today (Europe/London) into api_usage_daily, then deletes
-- raw rows older than p_keep_raw_days except each provider's newest p_keep_latest.
CREATE OR REPLACE FUNCTION "public"."rollup_api_usage"("p_keep_raw_days" integer DEFAULT 30, "p_keep_latest" integer DEFAULT 50)
    RETURNS void
    LANGUAGE "plpgsql"
    SECURITY INVOKER
    SET "search_path" = ''
    AS $$
DECLARE
    v_today date;
    v_today_start timestamptz;
    v_cutoff timestamptz;
BEGIN
    IF p_keep_raw_days < 1 OR p_keep_latest < 0 THEN
        RAISE EXCEPTION 'p_keep_raw_days must be >= 1 and p_keep_latest >= 0';
    END IF;

    v_today := (now() AT TIME ZONE 'Europe/London')::date;
    v_today_start := v_today::timestamp AT TIME ZONE 'Europe/London';
    -- Date arithmetic, so a DST change cannot shift the boundary.
    v_cutoff := (v_today - p_keep_raw_days)::timestamp AT TIME ZONE 'Europe/London';

    -- Days inside the window are wholly in raw: recompute them whole (replace, not
    -- add), so reruns are idempotent and late-arriving rows self-heal.
    INSERT INTO public.api_usage_daily
        (day, provider, source, endpoint, outcome, status_code, requests, duration_total_ms, timed_requests, last_at)
    SELECT (e.occurred_at AT TIME ZONE 'Europe/London')::date,
           e.provider, e.source, e.endpoint, e.outcome, e.status_code,
           sum(e.request_count),
           coalesce(sum(e.duration_ms::bigint * e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0),
           coalesce(sum(e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0),
           max(e.occurred_at)
    FROM public.api_usage_events e
    WHERE e.occurred_at >= v_cutoff AND e.occurred_at < v_today_start
    GROUP BY 1, 2, 3, 4, 5, 6
    ON CONFLICT ON CONSTRAINT api_usage_daily_key DO UPDATE
        SET requests = EXCLUDED.requests,
            duration_total_ms = EXCLUDED.duration_total_ms,
            timed_requests = EXCLUDED.timed_requests,
            last_at = EXCLUDED.last_at,
            rolled_up_at = now()
        WHERE (public.api_usage_daily.requests, public.api_usage_daily.duration_total_ms,
               public.api_usage_daily.timed_requests, public.api_usage_daily.last_at)
              IS DISTINCT FROM (EXCLUDED.requests, EXCLUDED.duration_total_ms, EXCLUDED.timed_requests, EXCLUDED.last_at);

    -- Older raw rows are the kept newest-per-provider (already counted) or days a
    -- missed run never folded: they may fill a missing total, never overwrite one.
    INSERT INTO public.api_usage_daily
        (day, provider, source, endpoint, outcome, status_code, requests, duration_total_ms, timed_requests, last_at)
    SELECT (e.occurred_at AT TIME ZONE 'Europe/London')::date,
           e.provider, e.source, e.endpoint, e.outcome, e.status_code,
           sum(e.request_count),
           coalesce(sum(e.duration_ms::bigint * e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0),
           coalesce(sum(e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0),
           max(e.occurred_at)
    FROM public.api_usage_events e
    WHERE e.occurred_at < v_cutoff
    GROUP BY 1, 2, 3, 4, 5, 6
    ON CONFLICT ON CONSTRAINT api_usage_daily_key DO NOTHING;

    DELETE FROM public.api_usage_events e
    USING (
        SELECT id, row_number() OVER (PARTITION BY provider ORDER BY occurred_at DESC, id DESC) AS rn
        FROM public.api_usage_events
    ) ranked
    WHERE e.id = ranked.id
      AND ranked.rn > p_keep_latest
      AND e.occurred_at < v_cutoff;
END;
$$;

ALTER FUNCTION "public"."rollup_api_usage"(integer, integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."rollup_api_usage"(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."rollup_api_usage"(integer, integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."rollup_api_usage"(integer, integer) FROM "authenticated";
GRANT EXECUTE ON FUNCTION "public"."rollup_api_usage"(integer, integer) TO "service_role";

-- Rolled-up days plus the days not yet rolled up (today, and yesterday before the
-- night job) read live from raw. security_invoker so the admin-only RLS on both
-- tables still applies to the caller.
CREATE OR REPLACE VIEW "public"."api_usage_by_day" WITH (security_invoker = true) AS
SELECT d.day, d.provider, d.source, d.endpoint, d.outcome, d.status_code,
       d.requests, d.duration_total_ms, d.timed_requests, d.last_at
FROM public.api_usage_daily d
UNION ALL
SELECT (e.occurred_at AT TIME ZONE 'Europe/London')::date,
       e.provider, e.source, e.endpoint, e.outcome, e.status_code,
       sum(e.request_count)::bigint,
       coalesce(sum(e.duration_ms::bigint * e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0)::bigint,
       coalesce(sum(e.request_count) FILTER (WHERE e.duration_ms IS NOT NULL), 0)::bigint,
       max(e.occurred_at)
FROM public.api_usage_events e
WHERE e.occurred_at >= coalesce(
    (((SELECT max(day) FROM public.api_usage_daily) + 1)::timestamp AT TIME ZONE 'Europe/London'),
    '-infinity'::timestamptz)
GROUP BY 1, 2, 3, 4, 5, 6;

ALTER VIEW "public"."api_usage_by_day" OWNER TO "postgres";

REVOKE ALL ON TABLE "public"."api_usage_by_day" FROM "anon";
REVOKE ALL ON TABLE "public"."api_usage_by_day" FROM "authenticated";
GRANT SELECT ON TABLE "public"."api_usage_by_day" TO "authenticated";
GRANT ALL ON TABLE "public"."api_usage_by_day" TO "service_role";

-- Nightly roll-up at 03:30 UTC.
SELECT cron.unschedule('api-usage-rollup')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'api-usage-rollup');

SELECT cron.schedule('api-usage-rollup', '30 3 * * *', $job$SELECT public.rollup_api_usage();$job$);

-- Backfill once.
SELECT public.rollup_api_usage();
