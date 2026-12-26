-- INV-F1, step 1 of 2: an owner-only table for what an item cost and the rest of
-- its private details, filled from inventory_items. Mirrors
-- supabase/schemas/17_inventory.sql. Removes nothing, so the site live before
-- this one keeps working. Apply it before publishing the site that reads the table.

-- The one rule for what a line price is: an amount in brackets at the end of a
-- line, with any kind of space around it, as text pasted from a shop has. The
-- same as withoutPrices in src/features/inventory/private-details.ts.
CREATE FUNCTION "public"."inventory_without_prices"("body" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE SET "search_path" TO ''
    AS $_$
  SELECT regexp_replace(body, '(?n)([ \t\r\f\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*\([ \t\r\f\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*[£$€][ \t\r\f\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*[0-9,]+(\.[0-9]+)?[ \t\r\f\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*\))+[ \t\r\f\v\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$', '', 'g');
$_$;

REVOKE ALL ON FUNCTION "public"."inventory_without_prices"("text") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."inventory_without_prices"("text") TO "authenticated", "service_role";

CREATE TABLE IF NOT EXISTS "public"."inventory_private" (
    "item_id" "uuid" NOT NULL,
    "price" numeric,
    "purchased_on" "date",
    "warranty_ends_on" "date",
    "bought_from" "text",
    "notes" "text",
    "specs" "text",
    "description" "text",
    CONSTRAINT "inventory_private_pkey" PRIMARY KEY ("item_id"),
    CONSTRAINT "inventory_private_item_id_fkey"
        FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."inventory_private" OWNER TO "postgres";

ALTER TABLE "public"."inventory_private" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."inventory_private"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."inventory_private" FROM "anon";
REVOKE ALL ON TABLE "public"."inventory_private" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."inventory_private" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_private" TO "service_role";

COMMENT ON TABLE "public"."inventory_private" IS
    'What an item cost and other details only the owner may read. Admin only: inventory_items, which holds the item, is public.';
COMMENT ON COLUMN "public"."inventory_private"."specs" IS
    'The specs as typed, where their lines carry prices; inventory_items.specs is the same text without them. NULL when no line has a price.';
COMMENT ON COLUMN "public"."inventory_private"."description" IS
    'The description as typed, where its lines carry prices. As specs.';

-- Saves an item and its private details together, so neither is ever saved alone.
-- A column left out of either keeps its value. Runs as whoever calls it: both
-- tables' own rules decide.
CREATE FUNCTION "public"."save_inventory_item"("p_id" "uuid", "p_item" "jsonb", "p_details" "jsonb")
    RETURNS "public"."inventory_items"
    LANGUAGE "plpgsql" SET "search_path" TO ''
    AS $_$
DECLARE
    item public.inventory_items;
    own public.inventory_private;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.inventory_items WHERE id = p_id) THEN
        INSERT INTO public.inventory_items (id, name) VALUES (p_id, p_item ->> 'name');
    END IF;
    SELECT * INTO STRICT item FROM public.inventory_items WHERE id = p_id FOR UPDATE;
    item := jsonb_populate_record(item, p_item);
    UPDATE public.inventory_items SET
        name = item.name, brand = item.brand, category = item.category, subcategory = item.subcategory,
        is_wishlist = item.is_wishlist, is_edc = item.is_edc, image = item.image, link = item.link,
        description = item.description, specs = item.specs
    WHERE id = p_id RETURNING * INTO STRICT item;

    INSERT INTO public.inventory_private (item_id) VALUES (p_id) ON CONFLICT (item_id) DO NOTHING;
    SELECT * INTO STRICT own FROM public.inventory_private WHERE item_id = p_id FOR UPDATE;
    own := jsonb_populate_record(own, p_details);
    UPDATE public.inventory_private SET
        price = own.price, purchased_on = own.purchased_on, warranty_ends_on = own.warranty_ends_on,
        bought_from = own.bought_from, notes = own.notes, specs = own.specs, description = own.description
    WHERE item_id = p_id;
    RETURN item;
END $_$;

REVOKE ALL ON FUNCTION "public"."save_inventory_item"("uuid", "jsonb", "jsonb") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."save_inventory_item"("uuid", "jsonb", "jsonb") TO "authenticated", "service_role";

-- Until step 2 the older site still writes the public columns. This carries each
-- change over as it is made, so step 2 never has to guess which copy is newer.
-- A public text changed to one without prices clears the private copy, or the new
-- site would show the old words. The newer site saves through save_inventory_item,
-- which writes the private copy after this has run.
CREATE FUNCTION "public"."inventory_carry_private"() RETURNS "trigger"
    LANGUAGE "plpgsql" SET "search_path" TO ''
    AS $_$
BEGIN
    INSERT INTO public.inventory_private AS kept (item_id, price, specs, description)
    VALUES (
        NEW.id,
        NEW.price,
        CASE WHEN public.inventory_without_prices(NEW.specs) <> NEW.specs THEN NEW.specs END,
        CASE WHEN public.inventory_without_prices(NEW.description) <> NEW.description THEN NEW.description END
    )
    ON CONFLICT (item_id) DO UPDATE SET
        price = CASE WHEN NEW.price IS DISTINCT FROM OLD.price THEN EXCLUDED.price ELSE kept.price END,
        specs = CASE WHEN NEW.specs IS DISTINCT FROM OLD.specs THEN EXCLUDED.specs ELSE kept.specs END,
        description = CASE WHEN NEW.description IS DISTINCT FROM OLD.description THEN EXCLUDED.description ELSE kept.description END;
    RETURN NULL;
END $_$;

REVOKE ALL ON FUNCTION "public"."inventory_carry_private"() FROM PUBLIC, "anon";

CREATE TRIGGER "inventory_carry_private"
    AFTER INSERT OR UPDATE OF "price", "specs", "description" ON "public"."inventory_items"
    FOR EACH ROW EXECUTE FUNCTION "public"."inventory_carry_private"();

-- After the trigger, so a price changed while this runs is not missed.
INSERT INTO "public"."inventory_private" ("item_id", "price", "specs", "description")
SELECT "id", "price",
    CASE WHEN "public"."inventory_without_prices"("specs") <> "specs" THEN "specs" END,
    CASE WHEN "public"."inventory_without_prices"("description") <> "description" THEN "description" END
FROM "public"."inventory_items"
WHERE "price" IS NOT NULL
    OR "public"."inventory_without_prices"("specs") <> "specs"
    OR "public"."inventory_without_prices"("description") <> "description"
ON CONFLICT ("item_id") DO NOTHING;
