-- Owner-only reads and one action for the /dev page: the scheduled jobs, running
-- one now, and how much room is left. The pg_cron schedules live in migrations.
--
-- All three are SECURITY DEFINER, because the cron, net and storage schemas are
-- not reachable otherwise, so each checks is_admin() itself. They return an
-- allowlist: never a job's command, a reply's body or a stored error message,
-- any of which can hold keys or private text.

-- Every scheduled job and how its latest run went. pg_cron only knows that an
-- HTTP job's request was sent, so the outcome comes from what the function
-- recorded, or failing that the status code of its answer (kept six hours).
CREATE OR REPLACE FUNCTION "public"."get_scheduled_jobs"()
    RETURNS TABLE (
        job text, schedule text, active boolean, started_at timestamptz,
        outcome text, evidence text, duration_ms integer, items integer
    )
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
    -- How long after a run starts its record or answer can still belong to it.
    c_window constant interval := interval '15 minutes';
    v_job record;
    v_run record;
    v_until timestamptz;
    v_status text;
    v_code integer;
    v_http boolean;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    FOR v_job IN SELECT j.jobid, j.jobname, j.schedule, j.active, j.command FROM cron.job j ORDER BY j.jobname LOOP
        job := v_job.jobname;
        schedule := v_job.schedule;
        active := v_job.active;
        started_at := NULL; outcome := NULL; evidence := NULL; duration_ms := NULL; items := NULL;

        SELECT d.status, d.start_time, d.end_time INTO v_run
        FROM cron.job_run_details d
        WHERE d.jobid = v_job.jobid AND d.start_time IS NOT NULL
        ORDER BY d.start_time DESC LIMIT 1;

        IF NOT FOUND THEN
            RETURN NEXT;
            CONTINUE;
        END IF;

        started_at := v_run.start_time;
        v_until := v_run.start_time + c_window;
        v_http := v_job.command ILIKE '%net.http_post%';

        IF v_run.status <> 'succeeded' THEN
            outcome := CASE WHEN v_run.status = 'failed' THEN 'failed' ELSE 'running' END;
            evidence := 'scheduler';
        ELSIF NOT v_http THEN
            outcome := 'worked';
            evidence := 'scheduler';
            duration_ms := round(extract(epoch FROM v_run.end_time - v_run.start_time) * 1000);
        ELSIF v_job.jobname = 'truelayer-daily-sync' THEN
            SELECT l.status, l.duration_ms, l.transactions_new INTO v_status, duration_ms, items
            FROM public.finance_sync_log l
            WHERE l.trigger = 'scheduled' AND l.synced_at >= started_at AND l.synced_at < v_until
            ORDER BY l.synced_at LIMIT 1;
            IF FOUND THEN
                outcome := CASE v_status WHEN 'success' THEN 'worked' WHEN 'partial' THEN 'partly' ELSE 'failed' END;
                evidence := 'record';
            END IF;
        ELSIF v_job.jobname ~ '^watchlist-daily-sync-[0-9]$' THEN
            SELECT l.status, l.duration_ms, l.items_synced INTO v_status, duration_ms, items
            FROM public.sync_log l
            WHERE l.sync_type = 'auto' AND l.shard = right(v_job.jobname, 1)::smallint
              AND l.synced_at >= started_at AND l.synced_at < v_until
            ORDER BY l.synced_at LIMIT 1;
            IF FOUND THEN
                -- 'error' covers one title failing among many that synced.
                outcome := CASE WHEN v_status = 'success' THEN 'worked' WHEN items > 0 THEN 'partly' ELSE 'failed' END;
                evidence := 'record';
            END IF;
        ELSIF v_job.jobname = 'news-sync' THEN
            SELECT count(*) INTO items FROM public.news_sync_status s
            WHERE s.synced_at >= started_at AND s.synced_at < v_until;
        ELSIF v_job.jobname = 'links-daily-check' THEN
            SELECT count(*) INTO items FROM public.link_checks c
            WHERE c.checked_at >= started_at AND c.checked_at < v_until;
        ELSIF v_job.jobname = 'uk-bank-holidays-quarterly-sync' THEN
            SELECT count(*) INTO items FROM public.uk_bank_holidays h
            WHERE h.updated_at >= started_at AND h.updated_at < v_until;
        END IF;

        -- These three record only what succeeded, so none means nothing yet.
        IF outcome IS NULL AND items > 0 THEN
            outcome := 'worked';
            evidence := 'record';
        END IF;

        -- No record: the answer's status code, but only when it can be no other
        -- job's (no other HTTP job started close by, and there is just one).
        IF outcome IS NULL AND NOT EXISTS (
            SELECT 1 FROM cron.job_run_details o JOIN cron.job oj ON oj.jobid = o.jobid
            WHERE o.jobid <> v_job.jobid AND oj.command ILIKE '%net.http_post%'
              AND o.start_time > started_at - interval '3 minutes'
              AND o.start_time < started_at + interval '3 minutes'
        ) THEN
            SELECT CASE WHEN count(*) = 1 THEN coalesce(max(r.status_code), 0) END INTO v_code
            FROM net._http_response r
            WHERE r.created >= started_at AND r.created < started_at + interval '3 minutes';
            IF v_code IS NOT NULL THEN
                outcome := CASE WHEN v_code BETWEEN 200 AND 299 THEN 'worked' ELSE 'failed' END;
                evidence := 'answer';
            END IF;
        END IF;

        IF outcome IS NULL THEN
            outcome := CASE WHEN now() < v_until THEN 'running' ELSE 'unknown' END;
        END IF;
        RETURN NEXT;
    END LOOP;
END;
$$;

ALTER FUNCTION "public"."get_scheduled_jobs"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."get_scheduled_jobs"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."get_scheduled_jobs"() TO "authenticated";

-- Runs one named job's own scheduled command, so the page sends a name and never
-- an address. Returns 0 when started, else the seconds still to wait.
-- truelayer-daily-sync is left out on purpose: run this way it counts as an
-- unattended bank read, which banks limit each day. Finance's Sync button is the
-- way to do that one. A cooldown over an hour would not survive the sweep of
-- rate_limits.
CREATE OR REPLACE FUNCTION "public"."run_scheduled_job"("p_job" text)
    RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
    v_cooldown integer;
    v_command text;
    v_key text := 'run-job:' || p_job;
    v_last timestamptz;
    v_wait integer;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    v_cooldown := CASE p_job
        WHEN 'api-usage-rollup' THEN 60
        WHEN 'finance-daily-snapshot' THEN 60
        WHEN 'links-daily-check' THEN 600
        WHEN 'merchant-logo-nightly' THEN 300
        WHEN 'news-sync' THEN 600
        WHEN 'uk-bank-holidays-quarterly-sync' THEN 3600
        WHEN 'watchlist-daily-sync-0' THEN 600
        WHEN 'watchlist-daily-sync-1' THEN 600
        WHEN 'watchlist-daily-sync-2' THEN 600
    END;
    SELECT j.command INTO v_command FROM cron.job j WHERE j.jobname = p_job;
    IF v_cooldown IS NULL OR v_command IS NULL THEN
        RAISE EXCEPTION 'Unknown job' USING ERRCODE = '22023';
    END IF;

    -- One claim at a time for a job, so two presses cannot both start it.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_key, 0));
    SELECT max(r.window_start) INTO v_last FROM public.rate_limits r
    -- The Watchlist's own Sync button holds 'watchlist-sync:full'.
    WHERE r.key = v_key OR (p_job LIKE 'watchlist-daily-sync-%' AND r.key = 'watchlist-sync:full');
    v_wait := ceil(extract(epoch FROM v_last + make_interval(secs => v_cooldown) - clock_timestamp()));
    IF v_wait > 0 THEN
        RETURN v_wait;
    END IF;

    INSERT INTO public.rate_limits (key, window_start, count) VALUES (v_key, clock_timestamp(), 1);
    EXECUTE v_command;
    RETURN 0;
END;
$$;

ALTER FUNCTION "public"."run_scheduled_job"(text) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."run_scheduled_job"(text) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."run_scheduled_job"(text) TO "authenticated";

-- The database's size, each public table's rows and size, and each storage
-- bucket's files and size. Names and totals only.
CREATE OR REPLACE FUNCTION "public"."get_storage_usage"()
    RETURNS TABLE (kind text, name text, items bigint, bytes bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
    v_table record;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    kind := 'database'; name := 'database'; items := NULL;
    bytes := pg_database_size(current_database());
    RETURN NEXT;

    FOR v_table IN
        SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname
    LOOP
        kind := 'table';
        name := v_table.relname;
        EXECUTE format('SELECT count(*) FROM public.%I', v_table.relname) INTO items;
        bytes := pg_total_relation_size(v_table.oid);
        RETURN NEXT;
    END LOOP;

    RETURN QUERY
    SELECT 'bucket'::text, o.bucket_id, count(*),
           coalesce(sum(CASE WHEN o.metadata->>'size' ~ '^[0-9]+$' THEN (o.metadata->>'size')::bigint END), 0)::bigint
    FROM storage.objects o GROUP BY o.bucket_id ORDER BY o.bucket_id;
END;
$$;

ALTER FUNCTION "public"."get_storage_usage"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."get_storage_usage"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."get_storage_usage"() TO "authenticated";
