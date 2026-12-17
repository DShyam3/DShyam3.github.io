-- Keep each series on a single API row. Each episode column uses the same order,
-- including nulls, so the browser can restore every episode by position.
CREATE OR REPLACE VIEW "public"."watchlist_tv_library" WITH (security_invoker = true) AS
WITH episodes AS (
    SELECT season_id, count(*) AS episode_count,
           array_agg(id) AS ids,
           array_agg(episode_number) AS numbers,
           array_agg(watched) AS watched,
           array_agg(watched_at) AS watched_at,
           array_agg(runtime) AS runtimes,
           array_agg(release_date) AS dates
    -- Sort once for all six arrays before grouping each season.
    FROM (
        SELECT season_id, id, episode_number, watched, watched_at, runtime, release_date
        FROM public.tv_show_episodes
        ORDER BY season_id, episode_number, id
    ) AS ordered
    GROUP BY season_id
), seasons AS (
    SELECT s.tv_show_id,
           json_agg(json_build_array(
               s.id, s.season_number, s.release_date, s.watched, coalesce(e.episode_count, 0),
               coalesce(e.ids, '{}'), coalesce(e.numbers, '{}'), coalesce(e.watched, '{}'),
               coalesce(e.watched_at, '{}'), coalesce(e.runtimes, '{}'), coalesce(e.dates, '{}')
           ) ORDER BY s.season_number, s.id) AS packed_seasons
    FROM public.tv_show_seasons s
    LEFT JOIN episodes e ON e.season_id = s.id
    GROUP BY s.tv_show_id
)
SELECT t.id, t.title, t.announced, t.platform, t.platforms, t.watch_links, t.genre,
       t.genre_ids, t.original_language, t.origin_country, t.status, t.poster,
       t.release_date, t.tmdb_id, t.library_state, t.franchise, t.imdb_id,
       t.imdb_rating, t.imdb_votes, t.rt_score, t.metascore, t.tmdb_rating,
       t.tmdb_votes, t.rt_id, t.metacritic_id, t.additional_franchises,
       t.last_activity_at, coalesce(s.packed_seasons, '[]'::json) AS packed_seasons
FROM public.tv_shows t
LEFT JOIN seasons s ON s.tv_show_id = t.id;

REVOKE ALL ON TABLE "public"."watchlist_tv_library" FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT SELECT ON TABLE "public"."watchlist_tv_library" TO "anon", "authenticated";
