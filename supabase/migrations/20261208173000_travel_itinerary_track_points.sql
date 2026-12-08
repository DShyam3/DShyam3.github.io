-- Add simplified GPS/ADS-B track_points jsonb column to travel_itinerary so flights,
-- ferries, trains, and drives can render actual recorded paths (from KML/GPX/FR24 CSV)
-- instead of only great-circle arcs.

ALTER TABLE public.travel_itinerary
    ADD COLUMN IF NOT EXISTS track_points jsonb
    CHECK (
        track_points IS NULL
        OR (jsonb_typeof(track_points) = 'array' AND jsonb_array_length(track_points) BETWEEN 2 AND 500)
    );

GRANT SELECT (track_points) ON TABLE public.travel_itinerary TO anon;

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
    INSERT INTO public.travel_itinerary (id, trip_id, kind, title, start_date, end_date, start_time, end_time, time_zone, arrival_time_zone, origin, destination, carrier, service_number, vehicle_type, cabin, seat, duration_minutes, delay_minutes, distance_km, origin_lat, origin_lon, dest_lat, dest_lon, track_points, notes, source_key, source_name, status, is_public, owner_id, created_at, updated_at)
    SELECT r.id, r.trip_id, r.kind, r.title, r.start_date, r.end_date, r.start_time, r.end_time, r.time_zone, r.arrival_time_zone, r.origin, r.destination, r.carrier, r.service_number, r.vehicle_type, r.cabin, r.seat, r.duration_minutes, r.delay_minutes, r.distance_km, r.origin_lat, r.origin_lon, r.dest_lat, r.dest_lon, r.track_points, r.notes, r.source_key, r.source_name, r.status, r.is_public, actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
    FROM jsonb_populate_recordset(NULL::public.travel_itinerary, payload->'itinerary') r;
    RETURN jsonb_build_object('trips', jsonb_array_length(payload->'trips'), 'visits', jsonb_array_length(payload->'visits'), 'memories', jsonb_array_length(payload->'memories'), 'itinerary', jsonb_array_length(payload->'itinerary'));
END;
$$;
