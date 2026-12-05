-- Remove legacy TMDB Season 0 ("Specials") rows and prevent them permanently.
-- Also add tv_shows.tmdb_episode_group_id so shows where TMDB lumps multiple
-- seasons into Season 1 (common for anime) can lock onto a TMDB Episode Group
-- ("Seasons" / "Streaming") on add and on every subsequent sync.

DELETE FROM "public"."tv_show_seasons"
WHERE "season_number" <= 0;

ALTER TABLE ONLY "public"."tv_show_seasons"
    ADD CONSTRAINT "tv_show_seasons_season_number_check"
    CHECK ("season_number" >= 1);

ALTER TABLE ONLY "public"."tv_shows"
    ADD COLUMN IF NOT EXISTS "tmdb_episode_group_id" "text";

ALTER TABLE ONLY "public"."tv_shows"
    ADD CONSTRAINT "tv_shows_tmdb_episode_group_id_check"
    CHECK (
        "tmdb_episode_group_id" IS NULL
        OR "tmdb_episode_group_id" = 'none'
        OR "tmdb_episode_group_id" ~ '^[a-f0-9]{16,32}$'
    );

COMMENT ON COLUMN "public"."tv_shows"."tmdb_episode_group_id" IS
    'Optional TMDB episode group id used instead of default TMDB seasons (e.g. anime whose seasons are merged into S1). Set to ''none'' to force default TMDB seasons.';
