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

CREATE TABLE IF NOT EXISTS "public"."inventory_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "brand" "text",
    "category" "text" DEFAULT 'tech'::"text" NOT NULL,
    "image" "text",
    "is_new" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "link" "text",
    "subcategory" "text",
    "is_wishlist" boolean DEFAULT false,
    "description" "text",
    "specs" "text",
    "is_edc" boolean DEFAULT false,
    "edc_slot" "text" DEFAULT 'pockets'::"text",
    "edc_order" integer DEFAULT 0,
    -- Set together once it is sold or otherwise no longer owned.
    "gone_on" "date",
    "gone_reason" "text",
    -- A wishlist item is not owned, so it cannot be carried.
    CONSTRAINT "inventory_items_wishlist_not_edc" CHECK (NOT (COALESCE("is_wishlist", false) AND COALESCE("is_edc", false))),
    CONSTRAINT "inventory_items_gone_reason_check" CHECK ("gone_reason" IN ('sold', 'given', 'broken', 'lost', 'replaced')),
    CONSTRAINT "inventory_items_gone_both" CHECK (("gone_on" IS NULL) = ("gone_reason" IS NULL)),
    CONSTRAINT "inventory_items_wishlist_not_gone" CHECK (NOT (COALESCE("is_wishlist", false) AND "gone_on" IS NOT NULL)),
    -- A line's price goes in inventory_private: this table is public.
    CONSTRAINT "inventory_items_no_line_prices" CHECK (
        "public"."inventory_without_prices"("specs") IS NOT DISTINCT FROM "specs"
        AND "public"."inventory_without_prices"("description") IS NOT DISTINCT FROM "description"
    )
);

ALTER TABLE "public"."inventory_items" OWNER TO "postgres";

ALTER TABLE ONLY "public"."inventory_items"
    ADD CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."inventory_items" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."inventory_items" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."inventory_items" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Public Read Access" ON "public"."inventory_items" FOR SELECT USING (true);

ALTER TABLE "public"."inventory_items" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."inventory_items" FROM "anon";

GRANT SELECT ON TABLE "public"."inventory_items" TO "anon";

REVOKE ALL ON TABLE "public"."inventory_items" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."inventory_items" TO "authenticated";

GRANT ALL ON TABLE "public"."inventory_items" TO "service_role";

-- What only the owner may read: an access rule cannot hide one column of a public table.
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

REVOKE ALL ON FUNCTION "public"."save_inventory_item"("uuid", "jsonb", "jsonb") FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."save_inventory_item"("uuid", "jsonb", "jsonb") TO "authenticated", "service_role";

CREATE TABLE "public"."inventory_kits" (
    "id" "uuid" NOT NULL DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    -- \S at both ends refuses tabs and newlines too, which btrim would let by.
    CONSTRAINT "inventory_kits_name_check" CHECK ("name" ~ '^\S(.*\S)?$' AND char_length("name") <= 80)
);

ALTER TABLE "public"."inventory_kits" OWNER TO "postgres";

ALTER TABLE "public"."inventory_kits" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."inventory_kits" FOR SELECT USING (true);
CREATE POLICY "Admin insert" ON "public"."inventory_kits" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin update" ON "public"."inventory_kits" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin delete" ON "public"."inventory_kits" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."inventory_kits" FROM "anon";
GRANT SELECT ON TABLE "public"."inventory_kits" TO "anon";
REVOKE ALL ON TABLE "public"."inventory_kits" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."inventory_kits" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_kits" TO "service_role";

COMMENT ON TABLE "public"."inventory_kits" IS
    'Named sets of items, such as what goes on a trip. Public read, admin write.';

CREATE TABLE "public"."inventory_kit_items" (
    "kit_id" "uuid" NOT NULL REFERENCES "public"."inventory_kits"("id") ON DELETE CASCADE,
    "item_id" "uuid" NOT NULL REFERENCES "public"."inventory_items"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    PRIMARY KEY ("kit_id", "item_id")
);

ALTER TABLE "public"."inventory_kit_items" OWNER TO "postgres";

CREATE INDEX "inventory_kit_items_item_id_idx" ON "public"."inventory_kit_items" ("item_id");

ALTER TABLE "public"."inventory_kit_items" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Access" ON "public"."inventory_kit_items" FOR SELECT USING (true);
CREATE POLICY "Admin insert" ON "public"."inventory_kit_items" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin update" ON "public"."inventory_kit_items" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));
CREATE POLICY "Admin delete" ON "public"."inventory_kit_items" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

REVOKE ALL ON TABLE "public"."inventory_kit_items" FROM "anon";
GRANT SELECT ON TABLE "public"."inventory_kit_items" TO "anon";
REVOKE ALL ON TABLE "public"."inventory_kit_items" FROM "authenticated";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."inventory_kit_items" TO "authenticated";
GRANT ALL ON TABLE "public"."inventory_kit_items" TO "service_role";

COMMENT ON TABLE "public"."inventory_kit_items" IS
    'Which items are in which kit. Public read, admin write.';

-- The name and the whole set are saved, or neither. SECURITY INVOKER, so the
-- admin policies above decide who may.
CREATE FUNCTION "public"."save_inventory_kit"("p_id" "uuid", "p_name" "text", "p_items" "uuid"[])
    RETURNS "void"
    LANGUAGE "plpgsql" SET "search_path" TO ''
    AS $_$
BEGIN
    INSERT INTO public.inventory_kits (id, name) VALUES (p_id, p_name)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name;
    DELETE FROM public.inventory_kit_items
    WHERE kit_id = p_id AND item_id <> ALL (coalesce(p_items, '{}'));
    INSERT INTO public.inventory_kit_items (kit_id, item_id)
    -- An item deleted since it was chosen is left out.
    SELECT p_id, i.id FROM public.inventory_items i WHERE i.id = ANY (p_items)
    ON CONFLICT (kit_id, item_id) DO NOTHING;
END $_$;

REVOKE ALL ON FUNCTION "public"."save_inventory_kit"("uuid", "text", "uuid"[]) FROM PUBLIC, "anon";
GRANT EXECUTE ON FUNCTION "public"."save_inventory_kit"("uuid", "text", "uuid"[]) TO "authenticated", "service_role";
