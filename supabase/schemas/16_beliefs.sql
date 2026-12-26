CREATE TABLE IF NOT EXISTS "public"."beliefs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "quote" "text" NOT NULL,
    "author" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- Why it is believed, and how sure. Both empty until the owner says: a
    -- belief saved before these existed has said neither.
    "why" "text",
    "certainty" "text",
    -- When the wording in "quote" was written. NULL is a belief saved before
    -- earlier wordings were kept: when it was last reworded is not known.
    "worded_at" timestamp with time zone DEFAULT "now"(),
    -- When the owner last looked at it again and answered.
    "reviewed_at" timestamp with time zone,
    -- Only ever passes through: what changed the wording arrives with the new
    -- wording, in one statement, and the trigger below files it. Always NULL
    -- once saved.
    "change_note" "text",
    -- Shown to visitors: only the columns granted to anon below.
    "is_public" boolean DEFAULT false NOT NULL,
    -- When the owner stopped believing it. Kept, but never public.
    "retired_at" timestamp with time zone,
    CONSTRAINT "beliefs_certainty_check" CHECK (("certainty" = ANY (ARRAY['exploring'::"text", 'working'::"text", 'firm'::"text"]))),
    CONSTRAINT "beliefs_change_note_check" CHECK (("change_note" IS NULL)),
    CONSTRAINT "beliefs_retired_private_check" CHECK (((NOT "is_public") OR ("retired_at" IS NULL)))
);

ALTER TABLE "public"."beliefs" OWNER TO "postgres";

ALTER TABLE ONLY "public"."beliefs"
    ADD CONSTRAINT "beliefs_pkey" PRIMARY KEY ("id");

CREATE POLICY "Admin delete" ON "public"."beliefs" FOR DELETE TO "authenticated" USING ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin insert" ON "public"."beliefs" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin update" ON "public"."beliefs" FOR UPDATE TO "authenticated" USING ((SELECT "public"."is_admin"())) WITH CHECK ((SELECT "public"."is_admin"()));

-- Private unless the owner makes one public. anon reads only those rows, and
-- only the columns granted below. An administrator reads everything.
CREATE POLICY "Public read" ON "public"."beliefs" FOR SELECT TO "anon" USING ("is_public");

CREATE POLICY "Admin read" ON "public"."beliefs" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

ALTER TABLE "public"."beliefs" ENABLE ROW LEVEL SECURITY;

-- Grants

REVOKE ALL ON TABLE "public"."beliefs" FROM "anon";

-- An allowlist: no date, and nothing about earlier versions. A column added
-- later stays private until it is named here.
GRANT SELECT ("id", "quote", "author", "why", "certainty", "is_public") ON TABLE "public"."beliefs" TO "anon";

REVOKE ALL ON TABLE "public"."beliefs" FROM "authenticated";

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."beliefs" TO "authenticated";

GRANT ALL ON TABLE "public"."beliefs" TO "service_role";

-- Each earlier version: what the belief said before its wording, reason or
-- certainty changed, or before it was given up or taken up again. Never public.
CREATE TABLE IF NOT EXISTS "public"."belief_revisions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "belief_id" "uuid" NOT NULL,
    "quote" "text" NOT NULL,
    "author" "text",
    "why" "text",
    "certainty" "text",
    -- NULL when it is not known; see beliefs.worded_at.
    "worded_at" timestamp with time zone,
    "replaced_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- What made the owner change it.
    "change_note" "text",
    "retired_at" timestamp with time zone
);

ALTER TABLE "public"."belief_revisions" OWNER TO "postgres";

ALTER TABLE ONLY "public"."belief_revisions"
    ADD CONSTRAINT "belief_revisions_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."belief_revisions"
    ADD CONSTRAINT "belief_revisions_belief_id_fkey" FOREIGN KEY ("belief_id") REFERENCES "public"."beliefs"("id") ON DELETE CASCADE;

CREATE INDEX "belief_revisions_belief_id_idx" ON "public"."belief_revisions" USING "btree" ("belief_id", "replaced_at" DESC);

-- No update or delete, as a policy or as a grant: an earlier version is kept as
-- it was, and goes only with its belief.
CREATE POLICY "Admin insert" ON "public"."belief_revisions" FOR INSERT TO "authenticated" WITH CHECK ((SELECT "public"."is_admin"()));

CREATE POLICY "Admin read" ON "public"."belief_revisions" FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

ALTER TABLE "public"."belief_revisions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."belief_revisions" FROM "anon";

REVOKE ALL ON TABLE "public"."belief_revisions" FROM "authenticated";

GRANT SELECT, INSERT ON TABLE "public"."belief_revisions" TO "authenticated";

GRANT ALL ON TABLE "public"."belief_revisions" TO "service_role";

-- Files the old version in the same statement that replaces it, so neither is
-- saved without the other. Runs as whoever changed the belief, so the policies
-- above still decide.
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

ALTER FUNCTION "public"."beliefs_keep_wording"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."beliefs_keep_wording"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."beliefs_keep_wording"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."beliefs_keep_wording"() FROM "authenticated";

CREATE OR REPLACE TRIGGER "beliefs_keep_wording"
    BEFORE UPDATE ON "public"."beliefs"
    FOR EACH ROW EXECUTE FUNCTION "public"."beliefs_keep_wording"();
