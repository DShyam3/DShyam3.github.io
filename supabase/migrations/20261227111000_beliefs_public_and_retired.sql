-- Beliefs: one can be made public, or given up; an earlier reason and
-- certainty are kept like an earlier wording.
--
-- Every row already saved stays private. After 20261227110000, and before the
-- site that needs it is published.
--
-- Mirrors supabase/schemas/16_beliefs.sql.

BEGIN;

ALTER TABLE "public"."beliefs"
    -- Shown to visitors: only the columns granted to anon below.
    ADD COLUMN "is_public" boolean DEFAULT false NOT NULL,
    -- When the owner stopped believing it. Kept, but never public.
    ADD COLUMN "retired_at" timestamp with time zone,
    ADD CONSTRAINT "beliefs_retired_private_check" CHECK (((NOT "is_public") OR ("retired_at" IS NULL)));

ALTER TABLE "public"."belief_revisions" ADD COLUMN "retired_at" timestamp with time zone;

CREATE POLICY "Public read" ON "public"."beliefs" FOR SELECT TO "anon" USING ("is_public");

-- An allowlist: no date, and nothing about earlier versions. A column added
-- later stays private until it is named here.
GRANT SELECT ("id", "quote", "author", "why", "certainty", "is_public") ON TABLE "public"."beliefs" TO "anon";

CREATE OR REPLACE FUNCTION "public"."beliefs_keep_wording"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
DECLARE
  answer_changed boolean := NEW.why IS DISTINCT FROM OLD.why OR NEW.certainty IS DISTINCT FROM OLD.certainty;
BEGIN
  IF NEW.quote IS DISTINCT FROM OLD.quote
    OR (NEW.retired_at IS NULL) IS DISTINCT FROM (OLD.retired_at IS NULL)
    -- A first answer replaces nothing, so it is filed only if it came with a note.
    OR (OLD.why IS NOT NULL AND NEW.why IS DISTINCT FROM OLD.why)
    OR (OLD.certainty IS NOT NULL AND NEW.certainty IS DISTINCT FROM OLD.certainty)
    OR (NEW.change_note IS NOT NULL AND answer_changed)
  THEN
    INSERT INTO public.belief_revisions (belief_id, quote, author, why, certainty, worded_at, retired_at, change_note)
    VALUES (OLD.id, OLD.quote, OLD.author, OLD.why, OLD.certainty, OLD.worded_at, OLD.retired_at, NEW.change_note);
  ELSIF NEW.change_note IS NOT NULL THEN
    -- Another tab saved this first. Refused, so the note is not lost unsaid.
    RAISE EXCEPTION 'A note on what changed needs a change.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.quote IS DISTINCT FROM OLD.quote THEN
    NEW.worded_at := now();
  END IF;
  NEW.change_note := NULL;
  RETURN NEW;
END;
$$;

COMMIT;
