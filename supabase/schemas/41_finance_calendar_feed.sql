-- The money calendar as a file Apple and Google Calendar subscribe to.
--
-- Public, because a calendar app reads an address and cannot sign in. The
-- owner's browser writes it, with names and dates only, never an amount
-- (src/lib/finance/calendar-feed.ts). One file a profile, under a random name:
-- the name is the secret, and replacing the link is a new name.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('calendar-feeds', 'calendar-feeds', true, 1048576, ARRAY['text/calendar'])
ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

-- No public SELECT policy: it would let anyone list the bucket, and so read
-- the secret names. A public bucket serves a file by its address without one.
DROP POLICY IF EXISTS "Admin reads calendar feeds" ON storage.objects;
CREATE POLICY "Admin reads calendar feeds" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'calendar-feeds' AND (SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin writes calendar feeds" ON storage.objects;
CREATE POLICY "Admin writes calendar feeds" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'calendar-feeds' AND (SELECT public.is_admin())
        AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]ics$');

DROP POLICY IF EXISTS "Admin updates calendar feeds" ON storage.objects;
CREATE POLICY "Admin updates calendar feeds" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'calendar-feeds' AND (SELECT public.is_admin()))
    WITH CHECK (bucket_id = 'calendar-feeds' AND (SELECT public.is_admin())
        AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]ics$');

DROP POLICY IF EXISTS "Admin deletes calendar feeds" ON storage.objects;
CREATE POLICY "Admin deletes calendar feeds" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'calendar-feeds' AND (SELECT public.is_admin()));
