-- INV-F1, step 2 of 2: inventory_items stops carrying what inventory_private now
-- holds. Apply it as soon as the site that reads that table is live, and not
-- before. Where a price has not arrived it stops, and nothing is changed.

BEGIN;
SET LOCAL lock_timeout = '10s';

LOCK TABLE "public"."inventory_items", "public"."inventory_private" IN SHARE ROW EXCLUSIVE MODE;

-- Again, for an item step 1 and its trigger somehow missed.
INSERT INTO "public"."inventory_private" ("item_id", "price", "specs", "description")
SELECT "id", "price",
    CASE WHEN "public"."inventory_without_prices"("specs") <> "specs" THEN "specs" END,
    CASE WHEN "public"."inventory_without_prices"("description") <> "description" THEN "description" END
FROM "public"."inventory_items"
WHERE "price" IS NOT NULL
    OR "public"."inventory_without_prices"("specs") <> "specs"
    OR "public"."inventory_without_prices"("description") <> "description"
ON CONFLICT ("item_id") DO NOTHING;

-- Every price must have arrived. Two that differ are not a loss: step 1's trigger
-- carried every public change over, so the private one was typed later. A private
-- blank beside a public price may be the owner clearing it, or a loss; it stops
-- here for someone to look. No figure is printed.
DO $$
DECLARE found text;
BEGIN
    SELECT string_agg("i"."id"::text, ', ') INTO found
    FROM "public"."inventory_items" "i"
    LEFT JOIN "public"."inventory_private" "p" ON "p"."item_id" = "i"."id"
    WHERE ("i"."price" IS NOT NULL AND "p"."price" IS NULL)
        OR ("public"."inventory_without_prices"("i"."specs") <> "i"."specs" AND "p"."specs" IS NULL)
        OR ("public"."inventory_without_prices"("i"."description") <> "i"."description" AND "p"."description" IS NULL);
    IF found IS NOT NULL THEN
        RAISE EXCEPTION 'These items have a price with no private copy, so nothing was changed: %', found;
    END IF;

    -- An amount in the middle of free writing is the owner's to move. It stays.
    SELECT string_agg("id"::text, ', ') INTO found
    FROM "public"."inventory_items"
    WHERE "public"."inventory_without_prices"(concat_ws(E'\n', "specs", "description")) ~ '[£$€][^0-9a-zA-Z\n]*[0-9]';
    IF found IS NOT NULL THEN
        RAISE WARNING 'These items still mention an amount in their public text. Ask the owner about each: %', found;
    END IF;
END $$;

DROP TRIGGER "inventory_carry_private" ON "public"."inventory_items";
DROP FUNCTION "public"."inventory_carry_private"();

UPDATE "public"."inventory_items" SET
    "specs" = nullif("public"."inventory_without_prices"("specs"), ''),
    "description" = nullif("public"."inventory_without_prices"("description"), '')
WHERE "public"."inventory_without_prices"("specs") <> "specs"
    OR "public"."inventory_without_prices"("description") <> "description";

ALTER TABLE "public"."inventory_items" DROP COLUMN "price";

-- A line's price goes in inventory_private, whatever writes it.
ALTER TABLE "public"."inventory_items"
    ADD CONSTRAINT "inventory_items_no_line_prices" CHECK (
        "public"."inventory_without_prices"("specs") IS NOT DISTINCT FROM "specs"
        AND "public"."inventory_without_prices"("description") IS NOT DISTINCT FROM "description"
    );

COMMIT;
