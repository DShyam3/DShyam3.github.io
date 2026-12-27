-- Owner-only reads and one action for the /dev page: the scheduled jobs, running
-- one now, and how much room is left. The pg_cron schedules live in migrations.
--
-- All three are SECURITY DEFINER, because the cron, net and storage schemas are
-- not reachable otherwise, so each checks is_admin() itself. They return an
-- allowlist: never a job's command, a reply's body or a stored error message,
-- any of which can hold keys or private text.

-- When the owner pressed Run. It keeps the cooldown, and stops a run started by
-- hand being read as the scheduled one. Only the two functions below touch it.
CREATE TABLE IF NOT EXISTS "public"."dev_job_presses" (
    "job" "text" NOT NULL,
    "pressed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "dev_job_presses_pkey" PRIMARY KEY ("job", "pressed_at")
);

ALTER TABLE "public"."dev_job_presses" OWNER TO "postgres";
ALTER TABLE "public"."dev_job_presses" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."dev_job_presses" FROM "anon", "authenticated";
GRANT ALL ON TABLE "public"."dev_job_presses" TO "service_role";

-- What a job did, one row a run: written when it starts, with how much there is
-- to do, and again when it ends. A row that never got its end did not finish.
-- Only books-nightly-fill writes here so far; the older jobs have records of
-- their own.
CREATE TABLE IF NOT EXISTS "public"."job_runs" (
    "id" bigint GENERATED ALWAYS AS IDENTITY,
    "job" "text" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "finished_at" timestamp with time zone,
    "total" integer DEFAULT 0 NOT NULL,
    "done" integer DEFAULT 0 NOT NULL,
    "filled" integer DEFAULT 0 NOT NULL,
    "failed" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."job_runs" OWNER TO "postgres";
CREATE INDEX IF NOT EXISTS "job_runs_job_started_at_idx" ON "public"."job_runs" ("job", "started_at" DESC);
ALTER TABLE "public"."job_runs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin read" ON "public"."job_runs" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));
REVOKE ALL ON TABLE "public"."job_runs" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."job_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."job_runs" TO "service_role";

-- Every scheduled job and how its latest run went. pg_cron only knows that an
-- HTTP job's request was sent, so "worked" needs something the function
-- recorded. An answer's status code (kept six hours) can prove a failure, never
-- a success: these functions answer 200 when the work inside them failed.
CREATE OR REPLACE FUNCTION "public"."get_scheduled_jobs"()
    RETURNS TABLE (
        job text, schedule text, active boolean, started_at timestamptz,
        outcome text, evidence text, duration_ms integer, items integer
    )
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
    -- How long after a run starts its record can still belong to it.
    c_window constant interval := interval '15 minutes';
    -- How far apart two requests must be for an answer to be only one of theirs.
    c_near constant interval := interval '3 minutes';
    v_job record;
    v_run record;
    v_until timestamptz;
    v_pressed timestamptz;
    v_status text;
    v_code integer;
    v_answers integer;
    v_http boolean;
    -- Whether a run that did its work leaves a record, and whether a later run
    -- has since written over it.
    v_records boolean;
    v_overwritten boolean;
    v_missed integer;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    FOR v_job IN SELECT j.jobid, j.jobname, j.schedule, j.active, j.command FROM cron.job j ORDER BY j.jobname LOOP
        job := v_job.jobname;
        schedule := v_job.schedule;
        active := v_job.active;
        started_at := NULL; outcome := NULL; evidence := NULL; duration_ms := NULL; items := NULL;

        -- By runid: a run that failed to start has no start_time.
        SELECT d.status, d.start_time, d.end_time INTO v_run
        FROM cron.job_run_details d
        WHERE d.jobid = v_job.jobid
        ORDER BY d.runid DESC LIMIT 1;

        IF NOT FOUND THEN
            RETURN NEXT;
            CONTINUE;
        END IF;

        started_at := coalesce(v_run.start_time, v_run.end_time);
        v_http := v_job.command ILIKE '%net.http_post%';

        IF v_run.status <> 'succeeded' THEN
            outcome := CASE WHEN v_run.status = 'failed' THEN 'failed' ELSE 'running' END;
            evidence := 'scheduler';
            RETURN NEXT;
            CONTINUE;
        END IF;
        IF NOT v_http THEN
            outcome := 'worked';
            evidence := 'scheduler';
            duration_ms := round(extract(epoch FROM v_run.end_time - v_run.start_time) * 1000);
            RETURN NEXT;
            CONTINUE;
        END IF;

        -- A press inside the window ends it: what follows is that run's.
        SELECT min(p.pressed_at) INTO v_pressed FROM public.dev_job_presses p
        WHERE p.job = v_job.jobname AND p.pressed_at >= started_at AND p.pressed_at < started_at + c_window;
        v_until := coalesce(v_pressed, started_at + c_window);
        v_records := v_job.jobname <> 'merchant-logo-nightly';
        v_overwritten := false;

        IF v_job.jobname = 'truelayer-daily-sync' THEN
            SELECT l.status, l.duration_ms, l.transactions_new INTO v_status, duration_ms, items
            FROM public.finance_sync_log l
            WHERE l.trigger = 'scheduled' AND l.synced_at >= started_at AND l.synced_at < v_until
            ORDER BY l.synced_at LIMIT 1;
            IF FOUND THEN
                outcome := CASE v_status WHEN 'success' THEN 'worked' WHEN 'partial' THEN 'partly' ELSE 'failed' END;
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
            END IF;
        ELSIF v_job.jobname = 'news-sync' THEN
            SELECT count(*) FILTER (WHERE s.synced_at >= started_at AND s.synced_at < v_until),
                   -- Sources that were updating until this run and did not in it.
                   count(*) FILTER (WHERE s.synced_at < started_at AND s.synced_at > started_at - interval '3 days'),
                   coalesce(bool_or(s.synced_at >= v_until), false)
            INTO items, v_missed, v_overwritten
            FROM public.news_sync_status s;
            IF items > 0 THEN
                outcome := CASE WHEN v_missed > 0 AND NOT v_overwritten THEN 'partly' ELSE 'worked' END;
            END IF;
        ELSIF v_job.jobname = 'links-daily-check' THEN
            -- A mailto: link is stamped without being checked, so it proves nothing.
            SELECT count(*) FILTER (WHERE c.checked_at < v_until AND (c.check_status IS NOT NULL OR c.check_error IS NOT NULL)),
                   coalesce(bool_or(c.checked_at >= v_until), false)
            INTO items, v_overwritten
            FROM public.link_checks c WHERE c.checked_at >= started_at;
            IF items > 0 THEN
                outcome := 'worked';
            END IF;
        ELSIF v_job.jobname = 'uk-bank-holidays-quarterly-sync' THEN
            SELECT count(*) FILTER (WHERE h.updated_at < v_until), coalesce(bool_or(h.updated_at >= v_until), false)
            INTO items, v_overwritten
            FROM public.uk_bank_holidays h WHERE h.updated_at >= started_at;
            IF items > 0 THEN
                outcome := 'worked';
            END IF;
        ELSIF v_job.jobname = 'books-nightly-fill' THEN
            SELECT CASE WHEN r.failed = 0 THEN 'worked' WHEN r.done > r.failed THEN 'partly' ELSE 'failed' END,
                   round(extract(epoch FROM r.finished_at - r.started_at) * 1000), r.filled
            INTO outcome, duration_ms, items
            FROM public.job_runs r
            WHERE r.job = v_job.jobname AND r.finished_at IS NOT NULL
              AND r.started_at >= get_scheduled_jobs.started_at AND r.started_at < v_until
            ORDER BY r.started_at LIMIT 1;
        ELSE
            v_records := false;
        END IF;
        IF outcome IS NOT NULL THEN
            evidence := 'record';
        END IF;

        -- The answer, only when it can be no other request's: no other job or
        -- press close by, and just one answer.
        v_answers := 0;
        IF NOT EXISTS (
            SELECT 1 FROM cron.job_run_details o JOIN cron.job oj ON oj.jobid = o.jobid
            WHERE o.jobid <> v_job.jobid AND oj.command ILIKE '%net.http_post%'
              AND o.start_time > started_at - c_near AND o.start_time < started_at + c_near
        ) AND NOT EXISTS (
            SELECT 1 FROM public.dev_job_presses p
            WHERE p.pressed_at > started_at - c_near AND p.pressed_at < started_at + c_near
        ) THEN
            SELECT count(*), max(r.status_code) INTO v_answers, v_code
            FROM net._http_response r
            WHERE r.created >= started_at AND r.created < started_at + c_near;
        END IF;

        -- No status code means the wait ran out, which the job may outlive.
        IF v_answers = 1 AND v_code NOT BETWEEN 200 AND 299 THEN
            outcome := 'failed';
            evidence := 'answer';
        END IF;

        IF outcome IS NULL THEN
            IF now() < started_at + c_window THEN
                outcome := 'running';
            ELSIF v_records AND v_pressed IS NULL AND NOT v_overwritten THEN
                outcome := 'failed';
                evidence := 'none';
            ELSE
                outcome := 'unknown';
                evidence := CASE WHEN v_answers = 1 AND v_code IS NOT NULL THEN 'answer' END;
            END IF;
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
-- way to do that one.
CREATE OR REPLACE FUNCTION "public"."run_scheduled_job"("p_job" text)
    RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = ''
    AS $$
DECLARE
    v_cooldown integer;
    v_command text;
    v_last timestamptz;
    v_wait integer;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;

    v_cooldown := CASE p_job
        WHEN 'api-usage-rollup' THEN 60
        WHEN 'books-nightly-fill' THEN 300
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
    PERFORM pg_advisory_xact_lock(hashtextextended('run-job:' || p_job, 0));
    -- The cooldown counts from any run: a press, the schedule's own, or for the
    -- Watchlist its Sync button ('watchlist-sync:full').
    -- shortcut: that button does not look at presses; teach watchlist-cron-sync
    -- to if the two are ever run over each other.
    SELECT greatest(
        (SELECT max(p.pressed_at) FROM public.dev_job_presses p WHERE p.job = p_job),
        (SELECT max(d.start_time) FROM cron.job_run_details d JOIN cron.job j ON j.jobid = d.jobid WHERE j.jobname = p_job),
        (SELECT max(r.window_start) FROM public.rate_limits r
         WHERE p_job LIKE 'watchlist-daily-sync-%' AND r.key = 'watchlist-sync:full')
    ) INTO v_last;
    v_wait := ceil(extract(epoch FROM v_last + make_interval(secs => v_cooldown) - clock_timestamp()));
    IF v_wait > 0 THEN
        RETURN v_wait;
    END IF;

    INSERT INTO public.dev_job_presses (job, pressed_at) VALUES (p_job, clock_timestamp());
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
