-- One-off data fix. Catch-up marks made on 17-18 Nov 2026, before the
-- "when did you watch it?" picker shipped, were stamped with the click time,
-- so Year in Review and the Diary showed 1,389 titles on one day. The real
-- dates are not recoverable, so these become "date unknown" (NULL) -- the
-- state most older watches are already in. They stay watched.
--
-- Left alone: anything released since 1 Oct 2026 (plausibly watched that day)
-- and any row edited since (watched_edited_at set). On a fresh stack nothing
-- matches. Pre-change values: backups/watch-dates-2026-12-08.json (local,
-- gitignored).
--
-- Clearing watched_at fires the last-activity triggers, which would lift these
-- titles to the top of the Library's recent sort; their stamps are restored.

CREATE TEMP TABLE bulk_mark_episodes AS
SELECT e.id, se.tv_show_id
FROM public.tv_show_episodes e
JOIN public.tv_show_seasons se ON se.id = e.season_id
WHERE e.watched
  AND e.watched_edited_at IS NULL
  AND e.release_date < DATE '2026-10-01'
  AND e.watched_at >= TIMESTAMPTZ '2026-11-17 00:00+00'
  AND e.watched_at < TIMESTAMPTZ '2026-11-19 00:00+00';

CREATE TEMP TABLE bulk_mark_shows AS
SELECT s.id, s.last_activity_at
FROM public.tv_shows s
WHERE s.id IN (SELECT tv_show_id FROM bulk_mark_episodes);

CREATE TEMP TABLE bulk_mark_movies AS
SELECT m.id, m.last_activity_at
FROM public.movies m
WHERE m.watched
  AND m.watched_edited_at IS NULL
  AND m.release_date < DATE '2026-10-01'
  AND m.watched_at >= TIMESTAMPTZ '2026-11-17 00:00+00'
  AND m.watched_at < TIMESTAMPTZ '2026-11-19 00:00+00';

UPDATE public.tv_show_episodes e
SET watched_at = NULL
FROM bulk_mark_episodes b
WHERE e.id = b.id;

UPDATE public.movies m
SET watched_at = NULL
FROM bulk_mark_movies b
WHERE m.id = b.id;

-- Neither update below fires a last-activity trigger: those watch
-- watched, watched_at and library_state only.
UPDATE public.movies m
SET last_activity_at = b.last_activity_at
FROM bulk_mark_movies b
WHERE m.id = b.id;

UPDATE public.tv_shows s
SET last_activity_at = b.last_activity_at
FROM bulk_mark_shows b
WHERE s.id = b.id;

DROP TABLE bulk_mark_episodes, bulk_mark_shows, bulk_mark_movies;
