-- Administrator read rules for the photos, documents and site-assets buckets, as merchant-logos has.
--
-- Pictures, the CV and the site's own files are shown by their public addresses, which do not use these
-- rules. Deleting a file and replacing the CV do. Write rules, buckets and stored files are not touched.
--
-- Storage policies are not in supabase/schemas/ (they live in migrations/), so there is no schema-file edit.

BEGIN;

SET LOCAL lock_timeout = '5s';
-- pg_policies deparses against search_path; pinning it makes the checks compare a fixed form.
SET LOCAL search_path = '';

-- Guard: refuse to run if a policy has changed since this was written.
DO $$
DECLARE
    v_mismatch text;
BEGIN
    SELECT pg_catalog.string_agg(e.policyname, ', ')
    INTO v_mismatch
    FROM (VALUES
        ('Public Access', 'site-assets'),
        ('Public photo access', 'photos'),
        ('Public document access', 'documents')
    ) AS e(policyname, bucket)
    LEFT JOIN pg_catalog.pg_policies p
        ON p.schemaname = 'storage' AND p.tablename = 'objects' AND p.policyname = e.policyname
    WHERE p.policyname IS NULL
       OR p.cmd IS DISTINCT FROM 'SELECT'
       OR p.qual IS DISTINCT FROM pg_catalog.format('(bucket_id = %L::text)', e.bucket);

    IF v_mismatch IS NOT NULL THEN
        RAISE EXCEPTION 'Refusing to run: these storage.objects policies do not read as expected: %', v_mismatch;
    END IF;
END
$$;

CREATE POLICY "Admin reads photos" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'photos' AND (SELECT public.is_admin()));

CREATE POLICY "Admin reads documents" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'documents' AND (SELECT public.is_admin()));

CREATE POLICY "Admin reads site-assets" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'site-assets' AND (SELECT public.is_admin()));

DROP POLICY "Public photo access" ON storage.objects;
DROP POLICY "Public document access" ON storage.objects;
DROP POLICY "Public Access" ON storage.objects;

-- Post-check: no read policy is left that asks only for the bucket.
DO $$
DECLARE
    v_open text;
BEGIN
    SELECT pg_catalog.string_agg(p.policyname, ', ')
    INTO v_open
    FROM pg_catalog.pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND p.cmd IN ('SELECT', 'ALL')
      AND p.permissive = 'PERMISSIVE'
      AND p.qual NOT LIKE '%is_admin()%';

    IF v_open IS NOT NULL THEN
        RAISE EXCEPTION 'Post-check failed: storage read policies without an administrator check: %', v_open;
    END IF;
END
$$;

COMMIT;
