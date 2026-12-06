-- Index tv_shows (title, id) for the Watchlist library read.
-- src/features/watchlist/library-query.ts reads tv_shows ordered by title, id
-- with seasons and episodes embedded. The sort ran after the nested JSON was
-- built, carried ~2 MB of rows and spilled to disk at hosted work_mem (2 MB).
-- With this index the planner walks shows in order and skips the sort.

CREATE INDEX IF NOT EXISTS "tv_shows_title_id_idx" ON "public"."tv_shows" USING "btree" ("title", "id");
