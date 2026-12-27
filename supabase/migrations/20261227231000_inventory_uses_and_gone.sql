-- Uses of an item (INV-F3), and items sold or retired rather than deleted
-- (INV-F4). Apply before the site that reads them is published. Items already
-- here are all still owned. gone_on and gone_reason are public, as the rest of
-- inventory_items is; the days of use are the owner's alone.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."inventory_items"
    ADD COLUMN "gone_on" "date",
    ADD COLUMN "gone_reason" "text",
    ADD CONSTRAINT "inventory_items_gone_reason_check" CHECK ("gone_reason" IN ('sold', 'given', 'broken', 'lost', 'replaced')),
    ADD CONSTRAINT "inventory_items_gone_both" CHECK (("gone_on" IS NULL) = ("gone_reason" IS NULL)),
    ADD CONSTRAINT "inventory_items_wishlist_not_gone" CHECK (NOT (COALESCE("is_wishlist", false) AND "gone_on" IS NOT NULL));

CREATE TABLE IF NOT EXISTS "public"."inventory_uses" (
    "item_id" "uuid" NOT NULL,
    "used_on" "date" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_uses_pkey" PRIMARY KEY ("item_id", "used_on"),
    CONSTRAINT "inventory_uses_item_id_fkey"
        FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."inventory_uses" OWNER TO "postgres";

ALTER TABLE "public"."inventory_uses" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin Only" ON "public"."inventory_uses"
    TO "authenticated"
    USING ((SELECT "public"."is_admin"()))
    WITH CHECK ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."inventory_uses" FROM "anon";
REVOKE ALL ON TABLE "public"."inventory_uses" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."inventory_uses" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_uses" TO "service_role";

COMMENT ON TABLE "public"."inventory_uses" IS
    'The days an item was used, one row a day. Admin only.';

-- The edit form saves through this, so it writes the two new columns too.
CREATE OR REPLACE FUNCTION "public"."save_inventory_item"("p_id" "uuid", "p_item" "jsonb", "p_details" "jsonb")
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
        description = item.description, specs = item.specs,
        gone_on = item.gone_on, gone_reason = item.gone_reason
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

COMMIT;
