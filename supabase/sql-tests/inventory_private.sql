-- Use the local stack. All test fixtures roll back.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(value boolean, description text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
  IF value IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', description; END IF;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.assert_true(boolean, text) TO authenticated;

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.inventory_private', 'SELECT, INSERT, UPDATE, DELETE'), 'anon has nothing');
SELECT pg_temp.assert_true(NOT EXISTS (
  SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'inventory_items' AND column_name = 'price'
), 'the public table has no price');

INSERT INTO public.inventory_items (id, name) VALUES ('00000000-0000-4000-8000-00000000f001', 'Example lamp');
INSERT INTO public.inventory_private (item_id, price) VALUES ('00000000-0000-4000-8000-00000000f001', 12.5);

SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_private), 'signed in without admin sees nothing');
DO $$ BEGIN
  INSERT INTO public.inventory_private (item_id) VALUES ('00000000-0000-4000-8000-00000000f001');
  RAISE EXCEPTION 'Assertion failed: signed in without admin wrote a row';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN
  PERFORM public.save_inventory_item('00000000-0000-4000-8000-00000000f002', '{"name": "Example mug"}', '{"price": 1}');
  RAISE EXCEPTION 'Assertion failed: signed in without admin saved an item';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

SELECT pg_temp.assert_true(NOT has_function_privilege('anon', 'public.save_inventory_item(uuid, jsonb, jsonb)', 'EXECUTE'), 'anon cannot save');
SELECT public.save_inventory_item('00000000-0000-4000-8000-00000000f002', '{"name": "Example mug", "is_edc": "true"}', '{"price": "8", "purchased_on": "2026-03-04"}');
SELECT public.save_inventory_item('00000000-0000-4000-8000-00000000f002', '{"brand": "Acme"}', '{"notes": "Blue"}');
SELECT pg_temp.assert_true((SELECT name = 'Example mug' AND brand = 'Acme' AND is_edc AND category = 'tech' FROM public.inventory_items WHERE id = '00000000-0000-4000-8000-00000000f002'), 'a column left out keeps its value');
SELECT pg_temp.assert_true((SELECT price = 8 AND purchased_on = '2026-03-04' AND notes = 'Blue' FROM public.inventory_private WHERE item_id = '00000000-0000-4000-8000-00000000f002'), 'so does a private one');
DO $$ BEGIN
  PERFORM public.save_inventory_item('00000000-0000-4000-8000-00000000f002', '{"name": "Changed"}', '{"price": "not a number"}');
  RAISE EXCEPTION 'Assertion failed: half a save went through';
EXCEPTION WHEN invalid_text_representation THEN NULL; END $$;
SELECT pg_temp.assert_true((SELECT name = 'Example mug' FROM public.inventory_items WHERE id = '00000000-0000-4000-8000-00000000f002'), 'both are saved or neither');

DO $$ BEGIN
  UPDATE public.inventory_items SET specs = E'CPU: Chip A (£10)\nRAM: 8GB' WHERE name = 'Example lamp';
  RAISE EXCEPTION 'Assertion failed: a public line took a price';
EXCEPTION WHEN check_violation THEN NULL; END $$;

SELECT pg_temp.assert_true(public.inventory_without_prices(U&'RAM: 64GB\00A0(\00A3\202F90)\00A0\000AFan (\00A35) (\00A34)\000AOld (\00A35) box') = U&'RAM: 64GB\000AFan\000AOld (\00A35) box', 'any kind of space, two on a line, and only at the end');

SELECT pg_temp.assert_true(NOT has_table_privilege('anon', 'public.inventory_uses', 'SELECT, INSERT, UPDATE, DELETE'), 'anon has no uses');
INSERT INTO public.inventory_uses (item_id, used_on) VALUES ('00000000-0000-4000-8000-00000000f001', '2026-03-05');
SET LOCAL ROLE authenticated;
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_uses), 'signed in without admin sees no uses');
RESET ROLE;
SELECT public.save_inventory_item('00000000-0000-4000-8000-00000000f002', '{"gone_on": "2026-04-01", "gone_reason": "sold"}', '{}');
SELECT pg_temp.assert_true((SELECT gone_on = '2026-04-01' AND gone_reason = 'sold' FROM public.inventory_items WHERE id = '00000000-0000-4000-8000-00000000f002'), 'the form can mark it gone');
DO $$ BEGIN
  UPDATE public.inventory_items SET gone_reason = NULL WHERE id = '00000000-0000-4000-8000-00000000f002';
  RAISE EXCEPTION 'Assertion failed: a day without a reason';
EXCEPTION WHEN check_violation THEN NULL; END $$;

DELETE FROM public.inventory_items WHERE id = '00000000-0000-4000-8000-00000000f001';
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_uses WHERE item_id = '00000000-0000-4000-8000-00000000f001'), 'uses go with their item');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM public.inventory_private WHERE item_id = '00000000-0000-4000-8000-00000000f001'), 'details go with their item');

ROLLBACK;
