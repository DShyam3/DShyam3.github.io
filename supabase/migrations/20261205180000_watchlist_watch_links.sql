-- Per-platform direct watch URLs (`watch_links`) sourced from TMDB homepage
-- and Wikidata streaming identifiers (Netflix P1874, Disney+ P7595/P7596,
-- Prime Video P8055, Apple TV P9586/P9751, BBC P827, Crunchyroll P4110,
-- official website P856). Declarative copy: supabase/schemas/20_watchlist.sql.

BEGIN;

ALTER TABLE "public"."movies"
    ADD COLUMN IF NOT EXISTS "watch_links" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    ADD CONSTRAINT "movies_watch_links_check" CHECK (jsonb_typeof("watch_links") = 'object');

ALTER TABLE "public"."tv_shows"
    ADD COLUMN IF NOT EXISTS "watch_links" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    ADD CONSTRAINT "tv_shows_watch_links_check" CHECK (jsonb_typeof("watch_links") = 'object');

COMMENT ON COLUMN "public"."movies"."watch_links" IS
    'Map of tracked UK platform display names to verified https deep-link URLs (from TMDB homepage and Wikidata streaming IDs). Falls back to provider search URL when absent.';

COMMENT ON COLUMN "public"."tv_shows"."watch_links" IS
    'Map of tracked UK platform display names to verified https deep-link URLs (from TMDB homepage and Wikidata streaming IDs). Falls back to provider search URL when absent.';

-- Cron-only RPC for watchlist-cron-sync's Wikidata pass: merges discovered
-- platform deep links into existing watch_links (never wiping TMDB homepage
-- links) and updates only rows that actually changed.
CREATE OR REPLACE FUNCTION "public"."set_watch_links"(
    p_movies jsonb,
    p_shows jsonb
)
    RETURNS integer
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
  v_total integer := 0;
  v_rows integer;
BEGIN
  IF jsonb_typeof(p_movies) = 'array' AND jsonb_array_length(p_movies) > 0 THEN
    UPDATE public.movies m
    SET watch_links = m.watch_links || x.watch_links
    FROM jsonb_to_recordset(p_movies) AS x(
      imdb_id text,
      watch_links jsonb
    )
    WHERE m.imdb_id = x.imdb_id
      AND jsonb_typeof(x.watch_links) = 'object'
      AND x.watch_links <> '{}'::jsonb
      AND m.watch_links IS DISTINCT FROM (m.watch_links || x.watch_links);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  IF jsonb_typeof(p_shows) = 'array' AND jsonb_array_length(p_shows) > 0 THEN
    UPDATE public.tv_shows t
    SET watch_links = t.watch_links || x.watch_links
    FROM jsonb_to_recordset(p_shows) AS x(
      imdb_id text,
      watch_links jsonb
    )
    WHERE t.imdb_id = x.imdb_id
      AND jsonb_typeof(x.watch_links) = 'object'
      AND x.watch_links <> '{}'::jsonb
      AND t.watch_links IS DISTINCT FROM (t.watch_links || x.watch_links);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  RETURN v_total;
END;
$$;

ALTER FUNCTION "public"."set_watch_links"(jsonb, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_watch_links"(jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_watch_links"(jsonb, jsonb) TO "service_role";

-- Keep the library publicly readable without granting anon writes or TRUNCATE.
REVOKE ALL ON TABLE "public"."movies" FROM PUBLIC, "anon";
REVOKE ALL ON TABLE "public"."tv_shows" FROM PUBLIC, "anon";
GRANT SELECT ON TABLE "public"."movies" TO "anon";
GRANT SELECT ON TABLE "public"."tv_shows" TO "anon";

COMMIT;
