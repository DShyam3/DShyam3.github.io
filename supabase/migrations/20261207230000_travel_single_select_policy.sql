-- Advisor lint 0006 (multiple_permissive_policies): fold the owner SELECT policy into one
-- authenticated policy per travel table. Same access as before; anon unchanged.
BEGIN;

DROP POLICY IF EXISTS "Published trips" ON public.travel_trips;
DROP POLICY IF EXISTS "Owner reads trips" ON public.travel_trips;
CREATE POLICY "Published trips" ON public.travel_trips FOR SELECT TO anon USING (is_public);
CREATE POLICY "Read trips" ON public.travel_trips FOR SELECT TO authenticated USING ((is_public) OR ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Published visits" ON public.travel_visits;
DROP POLICY IF EXISTS "Owner reads visits" ON public.travel_visits;
CREATE POLICY "Published visits" ON public.travel_visits FOR SELECT TO anon USING (is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_visits.trip_id AND t.owner_id = travel_visits.owner_id AND t.is_public)));
CREATE POLICY "Read visits" ON public.travel_visits FOR SELECT TO authenticated USING ((is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_visits.trip_id AND t.owner_id = travel_visits.owner_id AND t.is_public))) OR ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Published memories" ON public.travel_memories;
DROP POLICY IF EXISTS "Owner reads memories" ON public.travel_memories;
CREATE POLICY "Published memories" ON public.travel_memories FOR SELECT TO anon USING (is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_memories.trip_id AND t.owner_id = travel_memories.owner_id AND t.is_public)) AND (visit_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_visits v WHERE v.id = travel_memories.visit_id AND v.owner_id = travel_memories.owner_id AND v.is_public AND (v.trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = v.trip_id AND t.owner_id = v.owner_id AND t.is_public)))));
CREATE POLICY "Read memories" ON public.travel_memories FOR SELECT TO authenticated USING ((is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_memories.trip_id AND t.owner_id = travel_memories.owner_id AND t.is_public)) AND (visit_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_visits v WHERE v.id = travel_memories.visit_id AND v.owner_id = travel_memories.owner_id AND v.is_public AND (v.trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = v.trip_id AND t.owner_id = v.owner_id AND t.is_public))))) OR ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Published itinerary" ON public.travel_itinerary;
DROP POLICY IF EXISTS "Owner reads itinerary" ON public.travel_itinerary;
CREATE POLICY "Published itinerary" ON public.travel_itinerary FOR SELECT TO anon USING (is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_itinerary.trip_id AND t.owner_id = travel_itinerary.owner_id AND t.is_public)));
CREATE POLICY "Read itinerary" ON public.travel_itinerary FOR SELECT TO authenticated USING ((is_public AND (trip_id IS NULL OR EXISTS (SELECT 1 FROM public.travel_trips t WHERE t.id = travel_itinerary.trip_id AND t.owner_id = travel_itinerary.owner_id AND t.is_public))) OR ((SELECT public.is_admin()) AND owner_id = (SELECT auth.uid())));
COMMIT;
