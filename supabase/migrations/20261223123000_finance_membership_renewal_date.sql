-- The day a membership renews, or runs out when it is free. Existing rows stay empty.

ALTER TABLE "public"."finance_memberships"
    ADD COLUMN IF NOT EXISTS "renews_on" "date";

COMMENT ON COLUMN "public"."finance_memberships"."renews_on" IS
    'The day it renews, or runs out when there is no fee, as typed. NULL when not known. The next yearly date is worked out in the app and never written back.';
