-- A claim is not an answer. Only a successful check, a definitive miss,
-- or an ID OMDb refused while it answered for others stamps these fields. A changed episode identity needs its own first check.
ALTER TABLE public.streaming_link_checks ADD COLUMN completed_at timestamptz;
ALTER TABLE public.tv_show_episodes ADD COLUMN imdb_checked_at timestamptz;

CREATE OR REPLACE FUNCTION public.reset_episode_imdb_check() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF OLD.imdb_id IS DISTINCT FROM NEW.imdb_id THEN
        NEW.imdb_checked_at := NULL;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.reset_episode_imdb_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reset_episode_imdb_check BEFORE UPDATE OF imdb_id ON public.tv_show_episodes
    FOR EACH ROW EXECUTE FUNCTION public.reset_episode_imdb_check();

-- Serialize admission before a worker fetches its queue. Unfinished rows expire
-- after five minutes, longer than the maximum lifetime of a worker.
CREATE OR REPLACE FUNCTION public.start_backfill_run(p_job text) RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
    v_id bigint;
BEGIN
    IF p_job IS NULL OR p_job NOT IN ('watchlist-cron-sync', 'books-nightly-fill',
            'links-daily-check', 'merchant-logo-nightly', 'news-sync') THEN
        RAISE EXCEPTION 'Unknown job' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('backfill:' || p_job, 0));
    IF EXISTS (SELECT FROM public.job_runs WHERE job = p_job AND finished_at IS NULL
                AND started_at > clock_timestamp() - interval '5 minutes') THEN
        RETURN NULL;
    END IF;
    INSERT INTO public.job_runs(job, started_at) VALUES (p_job, clock_timestamp()) RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.start_backfill_run(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_backfill_run(text) TO service_role;

CREATE TABLE public.dev_backfill_daily (
    day date NOT NULL,
    key text NOT NULL,
    total integer NOT NULL,
    filled integer NOT NULL CHECK (filled BETWEEN 0 AND total),
    checked integer CHECK (checked BETWEEN filled AND total),
    PRIMARY KEY (day, key)
);
ALTER TABLE public.dev_backfill_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dev_backfill_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dev_backfill_daily TO service_role;

-- Filled records count towards a completed pass even if the data came from
-- another source. Unknown check history stays null. Never return record ids.
CREATE OR REPLACE FUNCTION public.backfill_counts()
RETURNS TABLE (key text, total integer, filled integer, checked integer, refresh integer, retry integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' SET timezone = 'UTC'
AS $$
WITH titles AS (
    SELECT tmdb_id, imdb_id, release_date, imdb_rating, scores_checked_at, rt_score, metascore,
           platform, watch_links, tmdb_rating, trailer_key, top_cast, poster
    FROM public.movies WHERE library_state NOT IN ('hidden', 'stopped')
    UNION ALL
    SELECT tmdb_id, imdb_id, release_date, imdb_rating, scores_checked_at, rt_score, metascore,
           platform, watch_links, tmdb_rating, trailer_key, top_cast, poster
    FROM public.tv_shows WHERE library_state NOT IN ('hidden', 'stopped')
), scores AS (
    SELECT count(*) AS n,
        count(imdb_rating) AS rated, count(*) FILTER (WHERE imdb_rating IS NOT NULL OR scores_checked_at IS NOT NULL) AS rated_checked,
        count(rt_score) AS rt, count(*) FILTER (WHERE rt_score IS NOT NULL OR scores_checked_at IS NOT NULL) AS rt_checked,
        count(metascore) AS meta, count(*) FILTER (WHERE metascore IS NOT NULL OR scores_checked_at IS NOT NULL) AS meta_checked,
        count(*) FILTER (WHERE scores_checked_at < now() - CASE WHEN imdb_rating IS NULL AND release_date < current_date - 365
            THEN interval '30 days' ELSE interval '7 days' END) AS due
    FROM titles WHERE imdb_id IS NOT NULL
), details AS (
    SELECT count(*) AS n, count(tmdb_rating) AS rated, count(trailer_key) AS trailers,
        count(*) FILTER (WHERE cardinality(top_cast) > 0) AS actors, count(nullif(btrim(poster), '')) AS posters
    FROM titles WHERE tmdb_id > 0
), streaming AS (
    SELECT coalesce(t.watch_links ->> t.platform, '') <> '' AS linked,
           c.checked_at, c.completed_at, c.retry_at
    FROM titles t LEFT JOIN public.streaming_link_checks c USING (imdb_id)
    WHERE t.tmdb_id > 0 AND t.imdb_id ~ '^tt[0-9]{7,10}$' AND t.platform NOT IN ('', 'Online')
), books AS (
    SELECT b.cover_path IS NOT NULL OR b.cover_url ~ '[^[:space:]]' AS cover, b.page_count, b.isbn,
           b.description ~ '[^[:space:]]' AS description, l.failed_at,
           CASE WHEN (b.title, b.author) IS NOT DISTINCT FROM (l.title, l.author) THEN l.looked_up_at END AS looked_up_at
    FROM public.books b LEFT JOIN public.book_lookups l ON l.book_id = b.id
), counts AS (
    SELECT v.key, s.n, v.filled, v.checked, s.due, NULL::bigint AS retry FROM scores s
    CROSS JOIN LATERAL (VALUES
        ('imdb', s.rated, s.rated_checked), ('rt', s.rt, s.rt_checked), ('metascore', s.meta, s.meta_checked)
    ) AS v(key, filled, checked)
    UNION ALL
    SELECT v.key, d.n, v.filled, NULL, NULL, NULL FROM details d
    CROSS JOIN LATERAL (VALUES
        ('tmdb', d.rated), ('trailers', d.trailers), ('cast', d.actors), ('posters', d.posters)
    ) AS v(key, filled)
    UNION ALL
    SELECT 'streaming', count(*), count(*) FILTER (WHERE linked),
        count(*) FILTER (WHERE linked OR completed_at IS NOT NULL),
        count(*) FILTER (WHERE NOT linked AND completed_at IS NOT NULL AND retry_at <= now()),
        count(*) FILTER (WHERE NOT linked AND completed_at IS NULL AND checked_at <= now() - interval '110 seconds')
    FROM streaming
    UNION ALL
    SELECT 'episodes', count(*), count(e.imdb_rating),
        count(*) FILTER (WHERE e.imdb_rating IS NOT NULL OR
            CASE WHEN e.imdb_id IS NOT NULL THEN e.imdb_checked_at >= e.release_date
                 ELSE s.scores_checked_at >= greatest(e.created_at, e.release_date::timestamptz) END),
        count(*) FILTER (WHERE e.imdb_rating IS NULL AND e.imdb_id IS NOT NULL AND e.imdb_checked_at >= e.release_date
            AND e.imdb_checked_at < now() - CASE WHEN e.release_date < current_date - 365
                THEN interval '30 days' ELSE interval '7 days' END), NULL
    FROM public.tv_show_episodes e
    JOIN public.tv_show_seasons s ON s.id = e.season_id
    JOIN public.tv_shows t ON t.id = s.tv_show_id
    WHERE e.release_date <= current_date AND s.season_number > 0
      AND t.library_state NOT IN ('hidden', 'stopped') AND t.imdb_id IS NOT NULL
    UNION ALL
    SELECT v.key, count(b.present), count(*) FILTER (WHERE b.present),
        count(*) FILTER (WHERE b.present OR b.looked_up_at IS NOT NULL),
        count(*) FILTER (WHERE NOT b.present AND b.looked_up_at < now() - interval '30 days'
            AND (b.failed_at IS NULL OR b.failed_at < now() - interval '3 days')),
        count(*) FILTER (WHERE NOT b.present AND b.looked_up_at IS NULL AND b.failed_at IS NOT NULL)
    FROM (VALUES ('books_cover'), ('books_pages'), ('books_description'), ('books_isbn')) AS v(key)
    LEFT JOIN LATERAL (
        SELECT coalesce(CASE v.key WHEN 'books_cover' THEN cover WHEN 'books_pages' THEN page_count IS NOT NULL
                WHEN 'books_description' THEN description WHEN 'books_isbn' THEN isbn IS NOT NULL END, false) AS present,
               looked_up_at, failed_at FROM books
    ) b ON true
    GROUP BY v.key
    UNION ALL
    SELECT 'links', count(*), count(c.checked_at), count(c.checked_at),
        count(*) FILTER (WHERE c.checked_at < now() - interval '1 day'), NULL
    FROM public.links l LEFT JOIN public.link_checks c ON c.link_id = l.id AND c.url = l.url
    WHERE l.url !~* '^[[:space:]]*mailto:'
    UNION ALL
    SELECT 'logos', count(*), count(storage_path), count(*),
        count(*) FILTER (WHERE storage_path IS NULL AND resolved_at < now() - interval '30 days'), NULL
    FROM public.finance_merchant_logos
    UNION ALL
    SELECT 'bank_history', count(*), count(*) FILTER (WHERE backfill_complete), NULL, NULL, NULL
    FROM public.finance_truelayer_connection
)
SELECT key, n::integer, filled::integer, checked::integer, due::integer, retry::integer FROM counts;
$$;
REVOKE ALL ON FUNCTION public.backfill_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_counts() TO service_role;

-- Cron records one point per day, even when nobody opens Dev.
CREATE OR REPLACE FUNCTION public.snapshot_backfill_progress() RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' SET timezone = 'UTC'
AS $$
BEGIN
    INSERT INTO public.dev_backfill_daily (day, key, total, filled, checked)
    SELECT current_date, key, total, filled, checked FROM public.backfill_counts()
    ON CONFLICT (day, key) DO UPDATE
        SET total = excluded.total, filled = excluded.filled, checked = excluded.checked;
    DELETE FROM public.dev_backfill_daily WHERE day < current_date - 34;
    DELETE FROM public.job_runs r
    WHERE r.job IN ('watchlist-cron-sync', 'books-nightly-fill', 'links-daily-check', 'merchant-logo-nightly', 'news-sync')
      AND r.started_at < now() - interval '35 days'
      AND EXISTS (SELECT FROM public.job_runs newer WHERE newer.job = r.job
                  AND (newer.started_at, newer.id) > (r.started_at, r.id));
END;
$$;
REVOKE ALL ON FUNCTION public.snapshot_backfill_progress() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.snapshot_backfill_progress() TO service_role;

CREATE OR REPLACE FUNCTION public.get_backfill_progress(p_live_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' SET timezone = 'UTC'
AS $$
DECLARE
    v_result jsonb;
    v_work jsonb;
BEGIN
    IF (SELECT public.is_admin()) IS NOT TRUE THEN
        RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
    SELECT jsonb_build_object('runs', coalesce(jsonb_agg(r ORDER BY r.job), '[]'::jsonb))
    INTO v_result
    FROM (VALUES ('watchlist-cron-sync'), ('books-nightly-fill'), ('links-daily-check'),
                 ('merchant-logo-nightly'), ('news-sync')) AS j(job)
    CROSS JOIN LATERAL (
        SELECT jr.job, jr.started_at, jr.finished_at, jr.total, jr.done, jr.filled, jr.failed
        FROM public.job_runs jr WHERE jr.job = j.job ORDER BY jr.started_at DESC, jr.id DESC LIMIT 1
    ) r;

    -- Fast poll. Neither the live library nor the snapshot table is scanned.
    IF p_live_only THEN RETURN v_result; END IF;

    -- One lookup can fill multiple fields. Count first-pass work separately from coverage.
    WITH titles AS (
        SELECT tmdb_id, imdb_id, imdb_rating, release_date, scores_checked_at, platform, watch_links
        FROM public.movies WHERE library_state NOT IN ('hidden', 'stopped')
        UNION ALL
        SELECT tmdb_id, imdb_id, imdb_rating, release_date, scores_checked_at, platform, watch_links
        FROM public.tv_shows WHERE library_state NOT IN ('hidden', 'stopped')
    ), title_work AS (
        SELECT count(DISTINCT t.imdb_id) FILTER (WHERE t.scores_checked_at < now() - CASE
                   WHEN t.imdb_rating IS NULL AND t.release_date < current_date - 365
                   THEN interval '30 days' ELSE interval '7 days' END) AS refresh,
               count(DISTINCT t.imdb_id) FILTER (WHERE t.tmdb_id > 0 AND t.platform NOT IN ('', 'Online')
                   AND coalesce(t.watch_links ->> t.platform, '') = '' AND c.completed_at IS NULL) AS streaming
        FROM titles t LEFT JOIN public.streaming_link_checks c USING (imdb_id)
        WHERE t.imdb_id ~ '^tt[0-9]{7,10}$'
    ), book_work AS (
        SELECT count(*) AS pending,
               count(*) FILTER (WHERE l.failed_at IS NULL OR l.failed_at < now() - interval '3 days') AS ready
        FROM public.books b LEFT JOIN public.book_lookups l ON l.book_id = b.id
        WHERE (l.looked_up_at IS NULL OR (b.title, b.author) IS DISTINCT FROM (l.title, l.author))
          AND (b.page_count IS NULL OR b.isbn IS NULL OR coalesce(b.description, '') !~ '[^[:space:]]'
               OR (b.cover_path IS NULL AND coalesce(b.cover_url, '') !~ '[^[:space:]]'))
    ), episodes AS (
        -- A rated or future sibling can make an otherwise eligible direct lookup ambiguous.
        SELECT e.season_id, e.imdb_id,
               count(*) OVER (PARTITION BY s.tv_show_id, e.imdb_id) > 1 AS shared,
               s.season_number > 0 AND e.release_date <= current_date AND e.imdb_rating IS NULL
                   AND (CASE WHEN e.imdb_id IS NOT NULL THEN e.imdb_checked_at >= e.release_date
                             ELSE s.scores_checked_at >= greatest(e.created_at, e.release_date::timestamptz)
                        END) IS NOT TRUE AS pending
        FROM public.tv_show_episodes e
        JOIN public.tv_show_seasons s ON s.id = e.season_id
        JOIN public.tv_shows t ON t.id = s.tv_show_id
        WHERE t.library_state NOT IN ('hidden', 'stopped') AND t.imdb_id IS NOT NULL
    ), episode_work AS (
        SELECT count(DISTINCT imdb_id) FILTER (WHERE NOT shared) AS ids,
               count(*) FILTER (WHERE imdb_id IS NOT NULL AND shared) AS held,
               count(DISTINCT season_id) FILTER (WHERE imdb_id IS NULL) AS seasons
        FROM episodes WHERE pending AND (imdb_id IS NULL OR imdb_id ~ '^tt[0-9]{7,10}$')
    )
    SELECT jsonb_build_object(
        'books', b.pending, 'books_ready', b.ready, 'title_refresh', t.refresh, 'streaming', t.streaming,
        'episode_ids', e.ids, 'episode_shared', e.held, 'episode_seasons', e.seasons
    ) INTO v_work FROM book_work b CROSS JOIN title_work t CROSS JOIN episode_work e;

    RETURN v_result || jsonb_build_object(
        'work', v_work,
        'rows', (SELECT jsonb_agg(c ORDER BY c.key) FROM public.backfill_counts() c),
        'history', (SELECT coalesce(jsonb_agg(h ORDER BY h.day, h.key), '[]'::jsonb)
                    FROM public.dev_backfill_daily h WHERE h.day BETWEEN current_date - 29 AND current_date)
    );
END;
$$;
ALTER FUNCTION public.get_backfill_progress(boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_backfill_progress(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_backfill_progress(boolean) TO authenticated, service_role;
