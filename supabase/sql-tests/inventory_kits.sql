-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO anon, authenticated;

INSERT INTO public.inventory_items (id, name) VALUES
  ('00000000-0000-4000-8000-00000000f101', 'Example lamp'),
  ('00000000-0000-4000-8000-00000000f102', 'Example mug'),
  ('00000000-0000-4000-8000-00000000f103', 'Example bag');

SELECT pg_temp.assert_true(NOT has_function_privilege('anon', 'public.save_inventory_kit(uuid, text, uuid[])', 'EXECUTE'), 'anon cannot save');
SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.inventory_kits', 'INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_table_privilege('anon', 'public.inventory_kit_items', 'INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_table_privilege('authenticated', 'public.inventory_kits', 'TRUNCATE')
  AND NOT has_table_privilege('authenticated', 'public.inventory_kit_items', 'TRUNCATE'), 'grants');

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT true';
SET LOCAL ROLE authenticated;
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Example trip',
  ARRAY['00000000-0000-4000-8000-00000000f101', '00000000-0000-4000-8000-00000000f102', '00000000-0000-4000-8000-00000000f102']::uuid[]);
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'an item named twice is in once');
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Example weekend',
  ARRAY['00000000-0000-4000-8000-00000000f102', '00000000-0000-4000-8000-00000000f103']::uuid[]);
SELECT pg_temp.assert_true((SELECT name = 'Example weekend' FROM public.inventory_kits WHERE id = '00000000-0000-4000-8000-00000000e001'), 'renamed');
SELECT pg_temp.assert_true((SELECT array_agg(item_id ORDER BY item_id) = ARRAY['00000000-0000-4000-8000-00000000f102', '00000000-0000-4000-8000-00000000f103']::uuid[]
  FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'the set is replaced');

SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Example weekend',
  ARRAY['00000000-0000-4000-8000-00000000f102', '00000000-0000-4000-8000-00000000f103', '00000000-0000-4000-8000-00000000f999']::uuid[]);
SELECT pg_temp.assert_true((SELECT count(*) = 2 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'a deleted item is left out');
DO $$ BEGIN
  PERFORM public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', ' Padded', '{}');
  RAISE EXCEPTION 'Assertion failed: a bad name';
EXCEPTION WHEN check_violation THEN NULL; END $$;
SELECT pg_temp.assert_true((SELECT name = 'Example weekend' FROM public.inventory_kits WHERE id = '00000000-0000-4000-8000-00000000e001')
  AND (SELECT count(*) = 2 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'all or nothing');

DO $$
DECLARE bad text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['', '  ', ' Padded', 'Padded ', E'\tTab', E'Line\n', repeat('a', 81)] LOOP
    BEGIN
      INSERT INTO public.inventory_kits (name) VALUES (bad);
      RAISE EXCEPTION 'Assertion failed: accepted name %', quote_literal(bad);
    EXCEPTION WHEN check_violation THEN NULL; END;
  END LOOP;
END $$;
INSERT INTO public.inventory_kits (name) VALUES ('a'), (repeat('a', 80));
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e002', 'Example empty', NULL);
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Example weekend', '{}');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'an empty set empties it');
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Example weekend', ARRAY['00000000-0000-4000-8000-00000000f101']::uuid[]);
RESET ROLE;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'a stranger reads');
DO $$
DECLARE
  call text;
  n integer;
BEGIN
  FOREACH call IN ARRAY ARRAY[
    $q$SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e001', 'Taken over', '{}')$q$,
    $q$SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e003', 'New', '{}')$q$,
    $q$INSERT INTO public.inventory_kits (name) VALUES ('Nope')$q$,
    $q$INSERT INTO public.inventory_kit_items (kit_id, item_id) VALUES ('00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f102')$q$
  ] LOOP
    BEGIN
      EXECUTE call;
      RAISE EXCEPTION 'Assertion failed: allowed %', call;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  FOREACH call IN ARRAY ARRAY[
    $q$UPDATE public.inventory_kits SET name = 'Nope'$q$, $q$DELETE FROM public.inventory_kits$q$,
    $q$UPDATE public.inventory_kit_items SET created_at = now()$q$, $q$DELETE FROM public.inventory_kit_items$q$
  ] LOOP
    EXECUTE call;
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM pg_temp.assert_true(n = 0, 'a stranger changed rows: ' || call);
  END LOOP;
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
SELECT pg_temp.assert_true((SELECT name = 'Example weekend' FROM public.inventory_kits WHERE id = '00000000-0000-4000-8000-00000000e001'), 'signed out reads a kit');
SELECT pg_temp.assert_true((SELECT count(*) = 1 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e001'), 'and its items');
DO $$ BEGIN
  INSERT INTO public.inventory_kits (name) VALUES ('Nope');
  RAISE EXCEPTION 'Assertion failed: signed out wrote a kit';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  DELETE FROM public.inventory_kit_items;
  RAISE EXCEPTION 'Assertion failed: signed out deleted';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

DELETE FROM public.inventory_items WHERE id = '00000000-0000-4000-8000-00000000f101';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_kit_items WHERE item_id = '00000000-0000-4000-8000-00000000f101'), 'a deleted item leaves its kits');
SET LOCAL ROLE service_role;
SELECT public.save_inventory_kit('00000000-0000-4000-8000-00000000e002', 'Example empty', ARRAY['00000000-0000-4000-8000-00000000f102']::uuid[]);
RESET ROLE;
DELETE FROM public.inventory_kits WHERE id = '00000000-0000-4000-8000-00000000e002';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_kit_items WHERE kit_id = '00000000-0000-4000-8000-00000000e002'), 'items go with their kit');

ROLLBACK;
