-- Travel journal performance indexes:
-- 1. Partial indexes for public reads & parent EXISTS checks in RLS policies.
-- 2. Composite index for setCompletedFlightsPublic (owner_id, kind, status).

CREATE INDEX IF NOT EXISTS travel_itinerary_owner_kind_status_idx
    ON public.travel_itinerary(owner_id, kind, status);

CREATE INDEX IF NOT EXISTS travel_trips_public_idx
    ON public.travel_trips(id, owner_id) WHERE is_public;

CREATE INDEX IF NOT EXISTS travel_visits_public_idx
    ON public.travel_visits(id, owner_id, trip_id) WHERE is_public;

CREATE INDEX IF NOT EXISTS travel_memories_public_idx
    ON public.travel_memories(id, owner_id, trip_id, visit_id) WHERE is_public;

CREATE INDEX IF NOT EXISTS travel_itinerary_public_idx
    ON public.travel_itinerary(id, owner_id, trip_id) WHERE is_public;
