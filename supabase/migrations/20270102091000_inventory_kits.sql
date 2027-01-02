-- Kits of items. Mirrors supabase/schemas/17_inventory.sql.

BEGIN;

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

COMMIT;
