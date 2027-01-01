-- Local fixtures only. A failed planner insert must roll the journal back too.
BEGIN;
INSERT INTO auth.users (id) VALUES
 ('10000000-0000-4000-8000-000000000021'),
 ('10000000-0000-4000-8000-000000000022');
INSERT INTO public.admin_users (user_id, email, note) VALUES
 ('10000000-0000-4000-8000-000000000021', 'restore-owner@example.invalid', 'transactional test');
INSERT INTO public.inventory_items (id, name) VALUES ('30000000-0000-4000-8000-000000000021', 'Camera');

DO $$ BEGIN
  IF has_function_privilege('anon', 'public.travel_restore_plan(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.travel_restore_plan(jsonb)', 'EXECUTE')
     OR has_table_privilege('anon', 'public.travel_trip_purposes', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
     OR has_table_privilege('authenticated', 'public.travel_trip_purposes', 'TRUNCATE')
  THEN RAISE EXCEPTION 'Unexpected restore grants'; END IF;
END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000022","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN
    PERFORM public.travel_restore_plan('{}');
    RAISE EXCEPTION 'Non-admin called restore';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000021","role":"authenticated"}',true);
DO $$
DECLARE
  archive jsonb := '{
    "version":1,
    "trips":[{"id":"20000000-0000-4000-8000-000000000021","owner_id":"10000000-0000-4000-8000-000000000021","title":"Example","status":"planned","notes":"","is_public":true}],
    "visits":[],"memories":[],"itinerary":[],
    "spots":[{"id":"40000000-0000-4000-8000-000000000021","owner_id":"10000000-0000-4000-8000-000000000021","trip_id":"20000000-0000-4000-8000-000000000021","name":"Lunch","city":"Paris","category":"food","visited":false}],
    "purposes":[{"trip_id":"20000000-0000-4000-8000-000000000021","owner_id":"10000000-0000-4000-8000-000000000021","purpose":"work"}],
    "packing":[
      {"id":"50000000-0000-4000-8000-000000000021","owner_id":"10000000-0000-4000-8000-000000000021","trip_id":"20000000-0000-4000-8000-000000000021","label":"Camera","packed":true,"inventory_id":"30000000-0000-4000-8000-000000000021"},
      {"id":"50000000-0000-4000-8000-000000000022","owner_id":"10000000-0000-4000-8000-000000000021","trip_id":"20000000-0000-4000-8000-000000000021","label":"Lost item","packed":false,"inventory_id":"30000000-0000-4000-8000-000000000022"}
    ]
  }';
  counts jsonb;
BEGIN
  BEGIN
    PERFORM public.travel_restore_plan(archive - 'spots');
    RAISE EXCEPTION 'Missing places array accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{packing}', 'null'));
    RAISE EXCEPTION 'Null packing array accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{packing,0,owner_id}', '"10000000-0000-4000-8000-000000000022"'));
    RAISE EXCEPTION 'Wrong owner accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{packing}', (SELECT jsonb_agg('{}'::jsonb) FROM generate_series(1,9999))));
    RAISE EXCEPTION 'Combined row limit ignored';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;

  BEGIN
    PERFORM public.travel_restore_plan(archive - 'purposes');
    RAISE EXCEPTION 'Missing purposes array accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{purposes,0,owner_id}', '"10000000-0000-4000-8000-000000000022"'));
    RAISE EXCEPTION 'Another owner’s purpose accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  INSERT INTO public.travel_trips (id, title) VALUES ('20000000-0000-4000-8000-000000000022', 'Unrelated trip');
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{spots,0,trip_id}', '"20000000-0000-4000-8000-000000000022"'));
    RAISE EXCEPTION 'Trip outside archive accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{spots,0,link_url}', '"javascript:alert(1)"'));
    RAISE EXCEPTION 'Invalid map URL accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{packing,1,id}', archive#>'{packing,0,id}'));
    RAISE EXCEPTION 'Duplicate packing ID accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{purposes,0,trip_id}', '"20000000-0000-4000-8000-000000000022"'));
    RAISE EXCEPTION 'Purpose attached to trip outside archive';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.travel_restore_plan(jsonb_set(archive, '{purposes,0,purpose}', '"invalid"'));
    RAISE EXCEPTION 'Invalid purpose accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  IF EXISTS (SELECT FROM public.travel_trips WHERE id = '20000000-0000-4000-8000-000000000021')
     OR EXISTS (SELECT FROM public.travel_spots)
     OR EXISTS (SELECT FROM public.travel_packing)
     OR EXISTS (SELECT FROM public.travel_trip_purposes)
  THEN RAISE EXCEPTION 'Partial restore survived failure'; END IF;

  counts := public.travel_restore_plan(archive);
  IF counts <> '{"trips":1,"visits":0,"memories":0,"itinerary":0,"spots":1,"packing":2,"purposes":1}'::jsonb
     OR NOT EXISTS (SELECT FROM public.travel_trip_purposes WHERE purpose = 'work' AND trip_id = '20000000-0000-4000-8000-000000000021')
     OR NOT EXISTS (SELECT FROM public.travel_spots WHERE id = '40000000-0000-4000-8000-000000000021' AND trip_id = '20000000-0000-4000-8000-000000000021')
     OR NOT EXISTS (SELECT FROM public.travel_packing WHERE label = 'Lost item' AND inventory_id IS NULL)
     OR NOT EXISTS (SELECT FROM public.travel_packing WHERE label = 'Camera' AND packed AND inventory_id = '30000000-0000-4000-8000-000000000021')
  THEN RAISE EXCEPTION 'Restored plan differs from archive'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000022","role":"authenticated"}',true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM public.travel_trips WHERE id = '20000000-0000-4000-8000-000000000021')
     OR EXISTS (SELECT FROM public.travel_trip_purposes)
  THEN RAISE EXCEPTION 'A visitor should see the published trip alone'; END IF;
  BEGIN
    INSERT INTO public.travel_trip_purposes (trip_id, purpose) VALUES ('20000000-0000-4000-8000-000000000022','personal');
    RAISE EXCEPTION 'Non-admin added a purpose';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000021","role":"authenticated"}',true);
DO $$ BEGIN
  UPDATE public.travel_trip_purposes SET purpose = 'personal' WHERE purpose = 'work';
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner could not edit purpose'; END IF;
  DELETE FROM public.travel_spots WHERE trip_id = '20000000-0000-4000-8000-000000000021';
  DELETE FROM public.travel_trips WHERE id = '20000000-0000-4000-8000-000000000021';
  IF EXISTS (SELECT FROM public.travel_trip_purposes) THEN RAISE EXCEPTION 'Deleted trip retained a purpose'; END IF;
END $$;
ROLLBACK;
