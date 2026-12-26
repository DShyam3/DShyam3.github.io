-- Whether a model is a mixture of experts, read from its published config. Such
-- a model reads only part of its weights per token, so judging its speed on the
-- full size is wrong. Existing table grants and RLS policies already cover the
-- new column.

ALTER TABLE "public"."ai_models" ADD COLUMN IF NOT EXISTS "mixture_of_experts" boolean;

COMMENT ON COLUMN "public"."ai_models"."mixture_of_experts" IS
  'From the Hugging Face config: true when it lists more than one expert, false when it does not; null = config not readable.';
