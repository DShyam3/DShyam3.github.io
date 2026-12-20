-- An import repeats the whole history, so a row the owner left out would otherwise be offered again.
CREATE TABLE IF NOT EXISTS public.travel_import_declined (
    owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
    source_key text NOT NULL CHECK (char_length(source_key) BETWEEN 1 AND 500),
    declined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, source_key)
);
ALTER TABLE public.travel_import_declined ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.travel_import_declined FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.travel_import_declined TO authenticated;
GRANT ALL ON TABLE public.travel_import_declined TO service_role;
DROP POLICY IF EXISTS "Owner reads declined imports" ON public.travel_import_declined;
CREATE POLICY "Owner reads declined imports" ON public.travel_import_declined FOR SELECT TO authenticated USING ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Owner inserts declined imports" ON public.travel_import_declined;
CREATE POLICY "Owner inserts declined imports" ON public.travel_import_declined FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Owner deletes declined imports" ON public.travel_import_declined;
CREATE POLICY "Owner deletes declined imports" ON public.travel_import_declined FOR DELETE TO authenticated USING ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));
