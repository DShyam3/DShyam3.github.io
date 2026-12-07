-- When news-sync last got a definitive Hugging Face answer for a row's
-- hugging_face_id (a 2xx, or a refusal 401/403/404/410), so refused or
-- detail-less repos are not re-asked every 2-hour run. Existing table grants
-- and RLS policies already cover the new column.

ALTER TABLE "public"."ai_models" ADD COLUMN IF NOT EXISTS "hf_checked_at" timestamp with time zone;

COMMENT ON COLUMN "public"."ai_models"."hf_checked_at" IS
  'Last definitive Hugging Face answer for hugging_face_id (2xx or 401/403/404/410); null = never asked.';
