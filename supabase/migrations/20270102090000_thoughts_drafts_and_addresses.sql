-- Thoughts pieces get an address (slug) and drafts (published_on).

ALTER TABLE public.thoughts
    ADD COLUMN slug text,
    ADD COLUMN published_on date;

-- A title that gives nothing, a duplicate or a fixed page takes a piece of the id.
WITH base AS (
    SELECT id, rtrim(left(trim(BOTH '-' FROM regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g')), 100), '-') AS slug
    FROM public.thoughts
), counted AS (
    SELECT id, slug, count(*) OVER (PARTITION BY slug) AS uses FROM base
)
UPDATE public.thoughts t
SET slug = CASE
        WHEN c.slug = '' THEN left(t.id::text, 8)
        WHEN c.uses > 1 OR c.slug IN ('money-hub', 'year-in-hours')
            THEN rtrim(left(c.slug, 91), '-') || '-' || left(t.id::text, 8)
        ELSE c.slug
    END,
    -- Existing pieces are public today, so they stay public.
    published_on = (t.created_at AT TIME ZONE 'Europe/London')::date
FROM counted c
WHERE c.id = t.id;

ALTER TABLE public.thoughts
    ALTER COLUMN slug SET NOT NULL,
    ADD CONSTRAINT thoughts_slug_key UNIQUE (slug),
    ADD CONSTRAINT thoughts_slug_check CHECK (
        slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
        AND length(slug) <= 100
        AND slug NOT IN ('money-hub', 'year-in-hours')
    );

DROP POLICY "Public Read Access" ON public.thoughts;

-- The day turns at UK midnight; current_date would follow a time zone the caller can set.
CREATE POLICY "Published or admin read" ON public.thoughts FOR SELECT USING (
    (published_on IS NOT NULL AND published_on <= (now() AT TIME ZONE 'Europe/London')::date)
    OR (SELECT public.is_admin())
);
