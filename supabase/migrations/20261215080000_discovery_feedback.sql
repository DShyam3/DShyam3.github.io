-- Stable ID ranges keep an edit or expiry from shifting every subsequent block.
-- Each response lists every current block, with a null payload for a cache hit.
CREATE OR REPLACE FUNCTION "public"."discovery_feedback"("p_cutoff" timestamptz, "p_known" text[])
    RETURNS json
    LANGUAGE sql STABLE SECURITY INVOKER
    SET search_path = ''
    SET timezone = 'UTC'
    AS $$
WITH active AS (
    SELECT id / 128 AS block, id, media, tmdb_id, reason, source, answered_at,
           genre_ids, original_language, release_year
    FROM public.watchlist_dismissed_suggestions
    WHERE reason = 'not_interested' OR answered_at > p_cutoff
), entries AS (
    SELECT block, id, reason,
           json_build_array(media || ':' || tmdb_id, source, answered_at,
                            genre_ids, original_language, release_year) AS entry
    FROM active WHERE reason = 'not_interested'
    UNION ALL
    SELECT block, min(id), 'skip',
           json_build_array(media, source, answered_at, array_agg(tmdb_id ORDER BY id))
    FROM active WHERE reason = 'skip'
    GROUP BY block, media, source, answered_at
), blocks AS (
    SELECT block, json_build_object(
        'dismissed', coalesce(json_agg(entry ORDER BY id) FILTER (WHERE reason = 'not_interested'), '[]'::json),
        'skips', coalesce(json_agg(entry ORDER BY id) FILTER (WHERE reason = 'skip'), '[]'::json)
    ) AS payload
    FROM entries GROUP BY block
), tagged AS MATERIALIZED (
    SELECT block, md5(payload::text) AS token, payload FROM blocks
)
SELECT coalesce(json_agg(json_build_array(token,
    CASE WHEN token = ANY(p_known) THEN NULL ELSE payload END
) ORDER BY block), '[]'::json)
FROM tagged;
$$;

ALTER FUNCTION "public"."discovery_feedback"(timestamptz, text[]) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."discovery_feedback"(timestamptz, text[]) FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."discovery_feedback"(timestamptz, text[]) TO "anon", "authenticated", "service_role";
