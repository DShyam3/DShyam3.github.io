-- Articles remember whether they were read (ART-F2), and recipes how many they
-- serve and how long they take (REC-F1). Apply before the site: both pages
-- read the new columns.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "public"."articles"
    ADD COLUMN "status" "text" DEFAULT 'unread'::"text" NOT NULL,
    ADD COLUMN "finished_on" "date",
    ADD COLUMN "starred" boolean DEFAULT false NOT NULL,
    ADD CONSTRAINT "articles_status_check" CHECK ("status" = ANY (ARRAY['unread'::"text", 'reading'::"text", 'finished'::"text"]));

-- Until now the list held only what the owner had read. The day is not known.
UPDATE "public"."articles" SET "status" = 'finished';

ALTER TABLE "public"."recipes"
    ADD COLUMN "servings" smallint,
    ADD COLUMN "prep_minutes" integer,
    ADD COLUMN "cook_minutes" integer,
    ADD CONSTRAINT "recipes_servings_check" CHECK ("servings" BETWEEN 1 AND 100),
    ADD CONSTRAINT "recipes_prep_minutes_check" CHECK ("prep_minutes" BETWEEN 1 AND 10080),
    ADD CONSTRAINT "recipes_cook_minutes_check" CHECK ("cook_minutes" BETWEEN 1 AND 10080);

COMMIT;
