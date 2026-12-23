-- Local fixtures only. Even a published trip must keep its planning details private.
BEGIN;
INSERT INTO auth.users (id) VALUES
 ('10000000-0000-4000-8000-000000000011'),
 ('10000000-0000-4000-8000-000000000012'),
 ('10000000-0000-4000-8000-000000000013');
INSERT INTO public.admin_users (user_id, email, note) VALUES
 ('10000000-0000-4000-8000-000000000011', 'planner-owner@example.invalid', 'transactional test'),
 ('10000000-0000-4000-8000-000000000012', 'planner-other@example.invalid', 'transactional test');
INSERT INTO public.inventory_items (id, name) VALUES ('30000000-0000-4000-8000-000000000011', 'Camera');

DO $$ BEGIN
  IF has_table_privilege('anon', 'public.travel_spots', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
     OR has_table_privilege('anon', 'public.travel_packing', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
     OR has_table_privilege('authenticated', 'public.travel_spots', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.travel_packing', 'TRUNCATE')
  THEN RAISE EXCEPTION 'Unexpected planner grants'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000011","role":"authenticated"}',true);
INSERT INTO public.travel_trips (id, title, is_public)
VALUES ('20000000-0000-4000-8000-000000000011', 'Example trip', true);
INSERT INTO public.travel_spots (trip_id, name, category, planned_date, lat, lon, link_url)
VALUES ('20000000-0000-4000-8000-000000000011', 'Lunch', 'food', '2027-01-01', 0, 0, 'https://maps.apple.com/?ll=0,0');
INSERT INTO public.travel_packing (trip_id, label, inventory_id)
VALUES ('20000000-0000-4000-8000-000000000011', 'Camera', '30000000-0000-4000-8000-000000000011');
DO $$ BEGIN
  BEGIN
    INSERT INTO public.travel_spots (name, lat) VALUES ('Incomplete point', 10);
    RAISE EXCEPTION 'Single coordinate accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.travel_spots (name, link_url) VALUES ('Bad link', 'javascript:alert(1)');
    RAISE EXCEPTION 'Unsafe link accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.travel_spots (name, planned_date) VALUES ('Missing trip', '2027-01-01');
    RAISE EXCEPTION 'Scheduled spot without a trip';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.travel_packing (trip_id, label, inventory_id)
    VALUES ('20000000-0000-4000-8000-000000000011', 'Duplicate', '30000000-0000-4000-8000-000000000011');
    RAISE EXCEPTION 'Duplicate inventory item accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000013","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN
    INSERT INTO public.travel_spots (name) VALUES ('Non-admin');
    RAISE EXCEPTION 'Non-admin saved a place';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000012","role":"authenticated"}',true);
DO $$ BEGIN
  IF EXISTS (SELECT FROM public.travel_spots) OR EXISTS (SELECT FROM public.travel_packing)
  THEN RAISE EXCEPTION 'Other owner sees private planner data'; END IF;
  BEGIN
    INSERT INTO public.travel_spots (trip_id, name) VALUES ('20000000-0000-4000-8000-000000000011', 'Other owner');
    RAISE EXCEPTION 'Cross-owner spot accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.travel_packing (trip_id, label) VALUES ('20000000-0000-4000-8000-000000000011', 'Other owner');
    RAISE EXCEPTION 'Cross-owner packing accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000011","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN
    DELETE FROM public.travel_trips WHERE id = '20000000-0000-4000-8000-000000000011';
    RAISE EXCEPTION 'Trip with a saved place deleted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  DELETE FROM public.inventory_items WHERE id = '30000000-0000-4000-8000-000000000011';
  UPDATE public.travel_packing SET packed = true WHERE inventory_id IS NULL AND label = 'Camera';
  IF NOT FOUND THEN RAISE EXCEPTION 'Lost item after Inventory removal'; END IF;
  UPDATE public.travel_spots SET planned_date = NULL, trip_id = NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Could not unschedule saved place'; END IF;
  DELETE FROM public.travel_trips WHERE id = '20000000-0000-4000-8000-000000000011';
  IF EXISTS (SELECT FROM public.travel_packing) THEN RAISE EXCEPTION 'Trip packing rows not removed'; END IF;
END $$;
ROLLBACK;
