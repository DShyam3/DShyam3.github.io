-- Books fill in their own covers, page counts, ISBNs and blurbs overnight, and
-- every cover is kept in our own storage (BOO-F13). Apply before deploying
-- books-nightly-fill and before the site: both read books.cover_path. Until the
-- function is deployed the job's calls are refused, and Dev shows it as failed.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."books"
    ADD COLUMN "cover_path" "text",
    ADD CONSTRAINT "books_cover_path_check" CHECK ("cover_path" ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$');

-- The copy of a cover kept in the book-covers bucket, for the address in
-- cover_url and no other: change that, and the copy is let go of.
CREATE OR REPLACE FUNCTION "public"."books_drop_old_cover_copy"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    IF NEW.cover_url IS DISTINCT FROM OLD.cover_url AND NEW.cover_path IS NOT DISTINCT FROM OLD.cover_path THEN
        NEW.cover_path := NULL;
    END IF;
    RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."books_drop_old_cover_copy"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."books_drop_old_cover_copy"() FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE TRIGGER "books_drop_old_cover_copy" BEFORE UPDATE ON "public"."books"
    FOR EACH ROW EXECUTE FUNCTION "public"."books_drop_old_cover_copy"();

-- What books-nightly-fill has learnt about each book, so a book not found and a
-- cover that would not come are left alone for a month, and one that could not
-- be asked for a few days. The title and author are
-- those it was looked up by: correct them, and it is looked up again.
CREATE TABLE IF NOT EXISTS "public"."book_lookups" (
    "book_id" "uuid" NOT NULL,
    "title" "text",
    "author" "text",
    "looked_up_at" timestamp with time zone,
    "no_copy_of" "text",
    "no_copy_at" timestamp with time zone,
    "failed_at" timestamp with time zone,
    CONSTRAINT "book_lookups_pkey" PRIMARY KEY ("book_id"),
    CONSTRAINT "book_lookups_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."book_lookups" OWNER TO "postgres";
ALTER TABLE "public"."book_lookups" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin read" ON "public"."book_lookups" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));
REVOKE ALL ON TABLE "public"."book_lookups" FROM "anon", "authenticated";
GRANT SELECT ON TABLE "public"."book_lookups" TO "authenticated";
GRANT ALL ON TABLE "public"."book_lookups" TO "service_role";

-- Fills in what is still empty in one book, and says what that was. The row is
-- locked first, so nothing typed while the book was being looked up is written
-- over, and a book renamed meanwhile is left alone. p_cover_path is the copy of
-- the new p_cover_url, or of the p_copy_of the book has already: it goes with
-- that address or not at all.
CREATE OR REPLACE FUNCTION "public"."fill_book"(
    "p_book" "uuid", "p_title" "text", "p_author" "text",
    "p_cover_url" "text" DEFAULT NULL, "p_cover_path" "text" DEFAULT NULL,
    "p_copy_of" "text" DEFAULT NULL,
    "p_page_count" integer DEFAULT NULL, "p_isbn" "text" DEFAULT NULL, "p_description" "text" DEFAULT NULL
) RETURNS "text"[]
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
    v_book public.books;
    v_filled text[] := '{}';
BEGIN
    SELECT * INTO v_book FROM public.books b
    WHERE b.id = p_book AND b.title = p_title AND b.author = p_author FOR UPDATE;
    IF NOT FOUND THEN RETURN v_filled; END IF;

    IF p_cover_url IS NOT NULL AND btrim(coalesce(v_book.cover_url, '')) = '' THEN
        v_book.cover_url := p_cover_url;
        v_book.cover_path := p_cover_path;
        v_filled := v_filled || 'cover'::text;
    ELSIF p_cover_path IS NOT NULL AND v_book.cover_url = p_copy_of AND v_book.cover_path IS NULL THEN
        v_book.cover_path := p_cover_path;
        v_filled := v_filled || 'copy'::text;
    END IF;
    -- Not a count the reader is already past: theirs is another edition.
    IF p_page_count IS NOT NULL AND v_book.page_count IS NULL AND coalesce(v_book.current_page, 0) <= p_page_count THEN
        v_book.page_count := p_page_count;
        v_filled := v_filled || 'pages'::text;
    END IF;
    IF p_isbn IS NOT NULL AND btrim(coalesce(v_book.isbn, '')) = ''
        AND NOT EXISTS (SELECT 1 FROM public.books o WHERE o.isbn = p_isbn AND o.id <> p_book) THEN
        v_book.isbn := p_isbn;
        v_filled := v_filled || 'isbn'::text;
    END IF;
    IF p_description IS NOT NULL AND btrim(coalesce(v_book.description, '')) = '' THEN
        v_book.description := p_description;
        v_filled := v_filled || 'description'::text;
    END IF;

    IF cardinality(v_filled) > 0 THEN
        UPDATE public.books b SET
            cover_url = v_book.cover_url, cover_path = v_book.cover_path,
            page_count = v_book.page_count, isbn = v_book.isbn, description = v_book.description
        WHERE b.id = p_book;
    END IF;
    RETURN v_filled;
END;
$$;

ALTER FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."fill_book"("uuid", "text", "text", "text", "text", "text", integer, "text", "text") TO "service_role";

-- Copies of covers. Public, as the covers are, and served by address alone: no
-- policy lets anyone list, add, change or delete one, so only the service role
-- can. Names are random. No SVG, which could run a script from our own storage.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('book-covers', 'book-covers', true, 524288, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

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

-- Both as they were, with books-nightly-fill added. Their grants are kept.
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

-- 01:35 UTC, clear of the jobs from 02:10 to 06:20 and of News at a quarter past
-- each even hour. Same Vault-held key as the others.
SELECT cron.unschedule('books-nightly-fill')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'books-nightly-fill');

SELECT cron.schedule(
  'books-nightly-fill',
  '35 1 * * *',
  $job$
  SELECT net.http_post(
    url := 'https://yvtiybyuifkiwyrnjebe.supabase.co/functions/v1/books-nightly-fill',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'service_role_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  ) AS request_id;
  $job$
);

COMMIT;
