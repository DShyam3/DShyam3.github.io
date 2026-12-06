-- Supabase audit batch A: drop dead tables and one unused index, add one index.
-- Mirrors supabase/schemas/40_finance.sql and supabase/schemas/20_watchlist.sql.
--
-- 1. finance_data, finance_defaults: legacy key/content blob tables. Nothing in
--    src/ or supabase/functions/ reads or writes them. Both were exported on
--    2026-12-06 to backups/ (gitignored; the repo is public) as JSON and
--    md5-verified against hosted before this drop. No CASCADE, so an
--    unexpected dependent object fails the migration loudly.
--
-- 2. watchlist_collection_upcoming: its rows are exactly the future-dated rows
--    of watchlist_collection_parts, which the client now reads instead.
--    SHIP ORDER: this DROP must reach hosted only AFTER (a) the
--    watchlist-cron-sync deploy that no longer writes the table and (b) the
--    Pages deploy whose client no longer reads it. Pushing earlier makes the
--    old cron log warnings on its upcoming writes and the live client drop
--    cached franchise rows from Coming soon until the deploys land.
--
-- 3. tv_show_episodes_up_next_idx: 0 scans on hosted, 424 kB. Dropped.
--
-- 4. tv_show_episodes_created_at_idx: serves useWatchlistNews
--    (created_at > cutoff ORDER BY created_at DESC). Plain CREATE INDEX: the
--    migration runs in a transaction and the table is ~14k rows.

DROP TABLE IF EXISTS "public"."finance_data";
DROP TABLE IF EXISTS "public"."finance_defaults";
DROP TABLE IF EXISTS "public"."watchlist_collection_upcoming";

DROP INDEX IF EXISTS "public"."tv_show_episodes_up_next_idx";

CREATE INDEX IF NOT EXISTS "tv_show_episodes_created_at_idx" ON "public"."tv_show_episodes" USING "btree" ("created_at");
