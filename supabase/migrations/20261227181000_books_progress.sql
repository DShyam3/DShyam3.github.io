-- How far a book has been read, and when (BOO-F2). Apply after
-- 20261227180000 and before the site that reads them is published. Books
-- already here keep empty dates: nothing knows when they were read. The
-- table's policies and grants cover new columns.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."books"
    ADD COLUMN "current_page" integer,
    ADD COLUMN "started_on" "date",
    ADD COLUMN "finished_on" "date",
    ADD CONSTRAINT "books_current_page_check" CHECK ("current_page" BETWEEN 0 AND 30000 AND "current_page" <= "page_count");

COMMIT;
