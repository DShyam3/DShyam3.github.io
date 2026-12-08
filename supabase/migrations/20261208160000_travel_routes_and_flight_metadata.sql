-- Extend travel_itinerary with transport modes (ferry, bus, drive), leg metadata
-- for Travel Wrapped & interactive routes, and allow completed flights to be published
-- while keeping planned/cancelled flights strictly private at the DB level.

ALTER TABLE public.travel_itinerary
    ADD COLUMN IF NOT EXISTS carrier text CHECK (char_length(carrier) <= 120),
    ADD COLUMN IF NOT EXISTS service_number text CHECK (char_length(service_number) <= 40),
    ADD COLUMN IF NOT EXISTS vehicle_type text CHECK (char_length(vehicle_type) <= 120),
    ADD COLUMN IF NOT EXISTS cabin text CHECK (char_length(cabin) <= 60),
    ADD COLUMN IF NOT EXISTS seat text CHECK (char_length(seat) <= 20),
    ADD COLUMN IF NOT EXISTS duration_minutes integer CHECK (duration_minutes BETWEEN 0 AND 100000),
    ADD COLUMN IF NOT EXISTS delay_minutes integer CHECK (delay_minutes BETWEEN -1440 AND 10080),
    ADD COLUMN IF NOT EXISTS distance_km numeric(8,1) CHECK (distance_km >= 0 AND distance_km <= 50000),
    ADD COLUMN IF NOT EXISTS origin_lat double precision CHECK (origin_lat BETWEEN -90 AND 90),
    ADD COLUMN IF NOT EXISTS origin_lon double precision CHECK (origin_lon BETWEEN -180 AND 180),
    ADD COLUMN IF NOT EXISTS dest_lat double precision CHECK (dest_lat BETWEEN -90 AND 90),
    ADD COLUMN IF NOT EXISTS dest_lon double precision CHECK (dest_lon BETWEEN -180 AND 180);

-- Replace the old kind check and flights-never-public check by inspecting pg_constraint
-- so this works identically regardless of auto-generated constraint names.
DO $$
DECLARE
    con record;
BEGIN
    FOR con IN
        SELECT conname, pg_get_constraintdef(oid) AS def
        FROM pg_constraint
        WHERE conrelid = 'public.travel_itinerary'::regclass
          AND contype = 'c'
    LOOP
        IF con.def LIKE '%kind = ANY%' AND con.def NOT LIKE '%ferry%' THEN
            EXECUTE format('ALTER TABLE public.travel_itinerary DROP CONSTRAINT %I', con.conname);
        ELSIF con.def LIKE '%kind <> ''flight''%' AND con.def NOT LIKE '%completed%' THEN
            EXECUTE format('ALTER TABLE public.travel_itinerary DROP CONSTRAINT %I', con.conname);
        END IF;
    END LOOP;
END $$;

ALTER TABLE public.travel_itinerary
    ADD CONSTRAINT travel_itinerary_kind_check
        CHECK (kind IN ('flight', 'train', 'ferry', 'bus', 'drive', 'stay', 'activity')),
    ADD CONSTRAINT travel_itinerary_flight_public_check
        CHECK (kind <> 'flight' OR status = 'completed' OR NOT is_public);

-- Grant anon read on the new public leg metadata columns, keeping seat/source_key/source_name owner-only.
REVOKE SELECT ON TABLE public.travel_itinerary FROM anon;
GRANT SELECT (
    id, owner_id, trip_id, kind, title, start_date, end_date, start_time, end_time,
    time_zone, arrival_time_zone, origin, destination,
    carrier, service_number, vehicle_type, cabin, duration_minutes, delay_minutes,
    distance_km, origin_lat, origin_lon, dest_lat, dest_lon,
    notes, status, is_public, created_at, updated_at
) ON TABLE public.travel_itinerary TO anon;

-- Update travel_restore to round-trip the new columns cleanly.
CREATE OR REPLACE FUNCTION public.travel_restore(payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    actor uuid := auth.uid();
    section text;
    total integer := 0;
BEGIN
    IF actor IS NULL OR NOT public.is_admin() THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = '42501';
    END IF;
    IF payload IS NULL OR jsonb_typeof(payload) <> 'object' OR payload->>'version' IS DISTINCT FROM '1' OR octet_length(payload::text) > 8388608 THEN
        RAISE EXCEPTION 'Invalid travel backup' USING ERRCODE = '22023';
    END IF;
    FOREACH section IN ARRAY ARRAY['trips','visits','memories','itinerary'] LOOP
        IF jsonb_typeof(payload->section) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Invalid travel backup' USING ERRCODE = '22023';
        END IF;
        total := total + jsonb_array_length(payload->section);
    END LOOP;
    IF total > 10000 THEN
        RAISE EXCEPTION 'Travel backup too large' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.travel_trips (id, title, start_date, end_date, status, notes, is_public, owner_id, created_at, updated_at)
    SELECT r.id, r.title, r.start_date, r.end_date, r.status, r.notes, r.is_public, actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_trips, payload->'trips') r;
    INSERT INTO public.travel_visits (id, trip_id, country_code, city_key, city_name, start_date, end_date, status, notes, is_public, owner_id, created_at, updated_at)
    SELECT r.id, r.trip_id, r.country_code, r.city_key, r.city_name, r.start_date, r.end_date, r.status, r.notes, r.is_public, actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_visits, payload->'visits') r;
    INSERT INTO public.travel_memories (id, trip_id, visit_id, country_code, city_key, city_name, kind, title, body, category, link_url, photo_path, is_cover, sort_order, is_public, owner_id, created_at, updated_at)
    SELECT r.id, r.trip_id, r.visit_id, r.country_code, r.city_key, r.city_name, r.kind, r.title, r.body, r.category, r.link_url, r.photo_path, r.is_cover, r.sort_order, r.is_public, actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_memories, payload->'memories') r;
    INSERT INTO public.travel_itinerary (id, trip_id, kind, title, start_date, end_date, start_time, end_time, time_zone, arrival_time_zone, origin, destination, carrier, service_number, vehicle_type, cabin, seat, duration_minutes, delay_minutes, distance_km, origin_lat, origin_lon, dest_lat, dest_lon, notes, source_key, source_name, status, is_public, owner_id, created_at, updated_at)
    SELECT r.id, r.trip_id, r.kind, r.title, r.start_date, r.end_date, r.start_time, r.end_time, r.time_zone, r.arrival_time_zone, r.origin, r.destination, r.carrier, r.service_number, r.vehicle_type, r.cabin, r.seat, r.duration_minutes, r.delay_minutes, r.distance_km, r.origin_lat, r.origin_lon, r.dest_lat, r.dest_lon, r.notes, r.source_key, r.source_name, r.status, r.is_public, actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_itinerary, payload->'itinerary') r;
    RETURN jsonb_build_object('trips', jsonb_array_length(payload->'trips'), 'visits', jsonb_array_length(payload->'visits'), 'memories', jsonb_array_length(payload->'memories'), 'itinerary', jsonb_array_length(payload->'itinerary'));
END;
$$;
