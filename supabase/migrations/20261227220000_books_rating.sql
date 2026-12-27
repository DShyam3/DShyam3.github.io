-- A rating out of five and a short takeaway for a finished book (BOO-F3).
-- Apply before the site that reads them is published. Books already here keep
-- both empty. The table's policies and grants cover new columns: like the rest
-- of books, both are public to read and only the owner writes them.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."books"
    ADD COLUMN "rating" smallint,
    ADD COLUMN "takeaway" "text",
    ADD CONSTRAINT "books_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    ADD CONSTRAINT "books_takeaway_check" CHECK (char_length("takeaway") BETWEEN 1 AND 500);

COMMIT;
