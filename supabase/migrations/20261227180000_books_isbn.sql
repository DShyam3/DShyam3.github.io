-- The edition of a book: its ISBN and how many pages it has (BOO-F1). Apply
-- before the site that reads them is published. The table's policies and grants
-- cover new columns, so both are read by everyone and written by the admin.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."books"
    ADD COLUMN "isbn" "text",
    ADD COLUMN "page_count" integer,
    ADD CONSTRAINT "books_isbn_check" CHECK ("isbn" ~ '^97[89][0-9]{10}$'),
    ADD CONSTRAINT "books_page_count_check" CHECK ("page_count" BETWEEN 1 AND 30000);

COMMIT;
