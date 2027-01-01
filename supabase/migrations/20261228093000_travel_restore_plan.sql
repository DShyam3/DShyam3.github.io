-- A public trip never discloses whether it was for work.
CREATE TABLE public.travel_trip_purposes (
    trip_id uuid PRIMARY KEY,
    owner_id uuid NOT NULL DEFAULT auth.uid(),
    purpose text NOT NULL CHECK (purpose IN ('work', 'personal')),
    FOREIGN KEY (trip_id, owner_id) REFERENCES public.travel_trips(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX travel_trip_purposes_owner_trip_idx ON public.travel_trip_purposes(owner_id, trip_id);
ALTER TABLE public.travel_trip_purposes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.travel_trip_purposes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.travel_trip_purposes TO authenticated;
CREATE POLICY "Owner manages trip purposes" ON public.travel_trip_purposes FOR ALL TO authenticated
    USING ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()))
    WITH CHECK ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid()));

-- Keep older journal restores available and commit a planner archive in one transaction.
CREATE FUNCTION public.travel_restore_plan(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    section text;
    total integer := 0;
    counts jsonb;
BEGIN
    IF actor IS NULL OR public.is_admin() IS NOT TRUE THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR octet_length(payload::text) > 8388608 THEN
        RAISE EXCEPTION 'Invalid travel backup' USING ERRCODE = '22023';
    END IF;
    FOREACH section IN ARRAY ARRAY['trips','visits','memories','itinerary','spots','packing','purposes'] LOOP
        IF jsonb_typeof(payload->section) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Invalid travel backup' USING ERRCODE = '22023';
        END IF;
        total := total + jsonb_array_length(payload->section);
        IF total > 10000 THEN
            RAISE EXCEPTION 'Travel backup too large' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    -- Never attach imported records to an unrelated trip already on this account.
    IF EXISTS (
        SELECT 1
        FROM unnest(ARRAY['trips','visits','memories','itinerary','spots','packing','purposes']) AS s(key)
        CROSS JOIN LATERAL jsonb_to_recordset(payload->s.key) AS r(owner_id uuid, trip_id uuid)
        LEFT JOIN jsonb_to_recordset(payload->'trips') AS t(id uuid) ON t.id = r.trip_id
        WHERE r.owner_id IS DISTINCT FROM actor OR (r.trip_id IS NOT NULL AND t.id IS NULL)
    ) THEN
        RAISE EXCEPTION 'Invalid owner or trip in travel backup' USING ERRCODE = '22023';
    END IF;

    counts := public.travel_restore(payload);
    INSERT INTO public.travel_spots (id, owner_id, name, city, category, link_url, lat, lon, trip_id, planned_date, visited, created_at, updated_at)
    SELECT r.id, actor, r.name, r.city, r.category, r.link_url, r.lat, r.lon, r.trip_id, r.planned_date, r.visited, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_spots, payload->'spots') r;

    INSERT INTO public.travel_packing (id, owner_id, trip_id, label, inventory_id, packed, created_at, updated_at)
    SELECT r.id, actor, r.trip_id, r.label, i.id, r.packed, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_packing, payload->'packing') r
    LEFT JOIN public.inventory_items i ON i.id = r.inventory_id;

    INSERT INTO public.travel_trip_purposes (trip_id, owner_id, purpose)
    SELECT r.trip_id, actor, r.purpose
    FROM jsonb_populate_recordset(NULL::public.travel_trip_purposes, payload->'purposes') r;

    RETURN counts || jsonb_build_object('spots', jsonb_array_length(payload->'spots'),
        'packing', jsonb_array_length(payload->'packing'), 'purposes', jsonb_array_length(payload->'purposes'));
END;
$$;
REVOKE ALL ON FUNCTION public.travel_restore_plan(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.travel_restore_plan(jsonb) TO authenticated;
