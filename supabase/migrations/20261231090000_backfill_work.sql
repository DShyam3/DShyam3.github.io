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
