-- Critic-site links and Wikidata-sourced Tomatometer for the Inspector's score
-- pills. Both tables already have RLS, public read and admin-only write policies.
-- Declarative copy: supabase/schemas/20_watchlist.sql.

BEGIN;

ALTER TABLE "public"."movies"
    ADD COLUMN "rt_id" text,
    ADD COLUMN "metacritic_id" text,
    ADD CONSTRAINT "movies_rt_id_check" CHECK ("rt_id" ~ '^(m|tv)/[a-z0-9][a-z0-9_-]{0,149}$'),
    ADD CONSTRAINT "movies_metacritic_id_check" CHECK ("metacritic_id" ~ '^(movie|tv)/[a-z0-9][a-z0-9_+!-]{0,149}$');

ALTER TABLE "public"."tv_shows"
    ADD COLUMN "rt_id" text,
    ADD COLUMN "metacritic_id" text,
    ADD CONSTRAINT "tv_shows_rt_id_check" CHECK ("rt_id" ~ '^(m|tv)/[a-z0-9][a-z0-9_-]{0,149}$'),
    ADD CONSTRAINT "tv_shows_metacritic_id_check" CHECK ("metacritic_id" ~ '^(movie|tv)/[a-z0-9][a-z0-9_+!-]{0,149}$');

COMMENT ON COLUMN "public"."movies"."rt_id" IS
    'Rotten Tomatoes page path (m/<slug> or tv/<slug>) from Wikidata P1258, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the RT score pill to https://www.rottentomatoes.com/<rt_id>. Null = Wikidata has none; the pill then links to an RT search.';

COMMENT ON COLUMN "public"."movies"."metacritic_id" IS
    'Metacritic page path (movie/<slug> or tv/<slug>) from Wikidata P1712, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the Metacritic score pill to https://www.metacritic.com/<metacritic_id>/. Null = Wikidata has none; the pill then links to a Metacritic search.';

COMMENT ON COLUMN "public"."tv_shows"."rt_id" IS
    'Rotten Tomatoes page path (m/<slug> or tv/<slug>) from Wikidata P1258, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the RT score pill to https://www.rottentomatoes.com/<rt_id>. Null = Wikidata has none; the pill then links to an RT search.';

COMMENT ON COLUMN "public"."tv_shows"."metacritic_id" IS
    'Metacritic page path (movie/<slug> or tv/<slug>) from Wikidata P1712, read by IMDb id in the nightly last shard of watchlist-cron-sync; the Inspector links the Metacritic score pill to https://www.metacritic.com/<metacritic_id>/. Null = Wikidata has none; the pill then links to a Metacritic search.';

COMMENT ON COLUMN "public"."movies"."rt_score" IS
    'Rotten Tomatoes Tomatometer, 0 to 100: the percentage of critics'' reviews that are positive (not an average grade). From Wikidata''s Tomatometer statement (P444 by Rotten Tomatoes, method Tomatometer) when it has one, otherwise OMDb, an unofficial aggregator; a missing value from either never clears a stored one. Shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

COMMENT ON COLUMN "public"."tv_shows"."rt_score" IS
    'Rotten Tomatoes Tomatometer, 0 to 100: the percentage of critics'' reviews that are positive (not an average grade). From Wikidata''s Tomatometer statement (P444 by Rotten Tomatoes, method Tomatometer) when it has one, otherwise OMDb, an unofficial aggregator; a missing value from either never clears a stored one. Shown beside the owner''s own score in watchlist_ratings. Null = not known. Often missing for TV and for older or foreign films.';

-- Cron-only RPC for watchlist-cron-sync's critic-links pass: one round trip per
-- nightly run writes only changed rows (the edge function has a 2s CPU budget,
-- so ~2,000 single-row updates are not an option). rt_score is COALESCEd so a
-- title Wikidata has no Tomatometer for keeps OMDb's. Each argument is a jsonb
-- array of {imdb_id, rt_id, metacritic_id, rt_score}; returns rows updated.
CREATE OR REPLACE FUNCTION "public"."set_critic_links"(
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
    SET rt_id = x.rt_id,
        metacritic_id = x.metacritic_id,
        rt_score = COALESCE(x.rt_score, m.rt_score)
    FROM jsonb_to_recordset(p_movies) AS x(
      imdb_id text,
      rt_id text,
      metacritic_id text,
      rt_score smallint
    )
    WHERE m.imdb_id = x.imdb_id
      AND (
        m.rt_id IS DISTINCT FROM x.rt_id
        OR m.metacritic_id IS DISTINCT FROM x.metacritic_id
        OR (x.rt_score IS NOT NULL AND m.rt_score IS DISTINCT FROM x.rt_score)
      );
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  IF jsonb_typeof(p_shows) = 'array' AND jsonb_array_length(p_shows) > 0 THEN
    UPDATE public.tv_shows t
    SET rt_id = x.rt_id,
        metacritic_id = x.metacritic_id,
        rt_score = COALESCE(x.rt_score, t.rt_score)
    FROM jsonb_to_recordset(p_shows) AS x(
      imdb_id text,
      rt_id text,
      metacritic_id text,
      rt_score smallint
    )
    WHERE t.imdb_id = x.imdb_id
      AND (
        t.rt_id IS DISTINCT FROM x.rt_id
        OR t.metacritic_id IS DISTINCT FROM x.metacritic_id
        OR (x.rt_score IS NOT NULL AND t.rt_score IS DISTINCT FROM x.rt_score)
      );
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_total := v_total + v_rows;
  END IF;

  RETURN v_total;
END;
$$;

ALTER FUNCTION "public"."set_critic_links"(jsonb, jsonb) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."set_critic_links"(jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."set_critic_links"(jsonb, jsonb) TO "service_role";

-- Keep the library publicly readable without granting anon writes or TRUNCATE.
REVOKE ALL ON TABLE "public"."movies" FROM PUBLIC, "anon";
REVOKE ALL ON TABLE "public"."tv_shows" FROM PUBLIC, "anon";
GRANT SELECT ON TABLE "public"."movies" TO "anon";
GRANT SELECT ON TABLE "public"."tv_shows" TO "anon";

COMMIT;
