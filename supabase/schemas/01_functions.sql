-- The authorization boundary for the whole database: every admin policy on
-- every table calls this, so it is the one place that decides who may write.
--
-- Membership lives in `public.admin_users` (see 00_admin_users.sql for why it
-- stopped being a hardcoded email literal). Keyed on the subject claim, which
-- is immutable, rather than on the email claim, which the account holder can
-- change.
--
-- `auth.uid()` is null for an anonymous request, and EXISTS over no rows is
-- false, so an unauthenticated caller is denied without a special case.
--
-- Second factor. Once the administrator has a verified factor of any type in
-- auth.mfa_factors (the site enrols only TOTP), only a session at assurance level aal2 (the `aal` claim of
-- its JWT, set when a code has been verified) is an administrator: a
-- password-only aal1 session is not, and every admin policy and the edge
-- functions' requireAdmin() (which calls this function) deny it. Before any
-- factor is enrolled the second half is true and behaviour is unchanged, so
-- rolling this out cannot lock the owner out; the check bites only after
-- enrolment, when the owner has an authenticator to present.
--
-- GoTrue itself refuses to enrol or unenrol a factor from an aal1 session once
-- a verified factor exists, so a stolen password cannot remove the second
-- factor and then pass this check without it.
--
-- Recovery if the authenticator is lost: delete the user's row in
-- auth.mfa_factors from the dashboard or SQL editor (service role / postgres).
-- With no verified factor the check falls back to password-only, and the owner
-- can sign in and enrol a new one.
--
-- SECURITY DEFINER and the pinned search_path stop the planner inlining it, so
-- a policy that calls it bare runs it once for every row tested. Policies ask
-- `(SELECT "public"."is_admin"())` instead: it takes no arguments and reads no
-- column of the row, so the subquery becomes an InitPlan evaluated once per
-- statement, and the table read does not scale with the size of a scan.
-- src/integrations/supabase/rls-admin-check.test.ts fails on a bare call.
CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()
  )
  AND (
    coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    OR NOT EXISTS (
      SELECT 1 FROM auth.mfa_factors
      WHERE user_id = auth.uid() AND status = 'verified'
    )
  );
$$;

ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";

-- This policy lives here rather than in 00_admin_users.sql, where the table
-- it protects is defined: it calls is_admin() above, and is_admin() is
-- LANGUAGE sql, so Postgres validates its body at creation time and needs the
-- function to already exist. 00_admin_users.sql sorts first only because it
-- has to -- is_admin() needs admin_users to exist first, for the same
-- reason. RLS itself is still enabled with the table in 00_admin_users.sql,
-- so admin_users is never briefly unprotected in a from-empty build.
--
-- An administrator may read the list, which is what lets the account page say
-- who has access. Nobody may write it through the API: granting administrator
-- rights is not something an administrator session should be able to do by
-- sending a request, so inserts and deletes go through the service role (the
-- seed script, or the SQL editor). RLS on with no write policy denies the rest
-- by default.
CREATE POLICY "Admin read" ON "public"."admin_users"
    FOR SELECT TO "authenticated" USING ((SELECT "public"."is_admin"()));

-- Note on recursion: that policy calls a function that reads this table.
-- `is_admin()` is SECURITY DEFINER and owned by postgres, and a table's owner
-- is exempt from its own RLS, so the inner read does not re-enter the policy.
-- This table must therefore never be given FORCE ROW LEVEL SECURITY, which
-- would remove that exemption and turn the check into infinite recursion.

-- Cascades a season's watched flag onto its episodes, but only when the season
-- row was updated directly. update_season_watched_status() (below) recomputes
-- season.watched from its episodes, and that UPDATE would fire this trigger
-- again at trigger depth 2: copying the recomputed flag back down turned
-- "unmark one episode of a finished season" into "unmark every episode", and
-- set_watched_at() then cleared all their watched_at. Hence the depth guard:
-- depth 1 is a direct UPDATE of tv_show_seasons (a hand-run SQL edit still
-- cascades), anything deeper came from an episode trigger and must not.
CREATE OR REPLACE FUNCTION "public"."update_episodes_watched_status"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Depth 1 is this trigger fired by a direct UPDATE of tv_show_seasons.
  -- Deeper means the UPDATE came from an episode trigger: do not cascade back.
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  -- Only run if the 'watched' status actually changed
  IF (OLD.watched IS DISTINCT FROM NEW.watched) THEN
    UPDATE tv_show_episodes
    SET watched = NEW.watched
    WHERE season_id = NEW.id
    AND watched IS DISTINCT FROM NEW.watched; -- Only update rows that actually need to change
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_episodes_watched_status"() OWNER TO "postgres";

-- Statement-level trigger using transition tables so bulk episode inserts,
-- deletes, or season toggles recompute each affected season once instead of
-- running bool_and(watched) once per episode row.
CREATE OR REPLACE FUNCTION "public"."update_season_watched_status"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (SELECT DISTINCT season_id FROM new_rows WHERE season_id IS NOT NULL) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (SELECT DISTINCT season_id FROM old_rows WHERE season_id IS NOT NULL) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  ELSIF TG_OP = 'UPDATE' THEN
    UPDATE tv_show_seasons s
    SET watched = agg.all_watched
    FROM (
      SELECT affected.season_id, COALESCE(bool_and(e.watched), false) AS all_watched
      FROM (
        SELECT DISTINCT season_id FROM (
          SELECT n.season_id
          FROM new_rows n
          JOIN old_rows o ON o.id = n.id
          WHERE n.watched IS DISTINCT FROM o.watched
             OR n.season_id IS DISTINCT FROM o.season_id
          UNION
          SELECT o.season_id
          FROM new_rows n
          JOIN old_rows o ON o.id = n.id
          WHERE n.season_id IS DISTINCT FROM o.season_id
        ) changed
        WHERE season_id IS NOT NULL
      ) affected
      LEFT JOIN tv_show_episodes e ON e.season_id = affected.season_id
      GROUP BY affected.season_id
    ) agg
    WHERE s.id = agg.season_id
      AND s.watched IS DISTINCT FROM agg.all_watched;
  END IF;

  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."update_season_watched_status"() OWNER TO "postgres";

-- Stamps watched_at from the `watched` boolean on tv_show_episodes and movies
-- (the function is generic over NEW.watched / NEW.watched_at), so every path
-- that can flip it -- the owner's toggles in WatchlistContext.tsx,
-- set_watched() and import_watch_history() -- shares one implementation.
-- watchlist-cron-sync never names `watched` in its writes.
--
-- BEFORE, not AFTER: the function edits NEW and returns it, which only takes
-- effect from a BEFORE trigger.
--
-- INSERT sets watched_at only when the row arrives already watched AND the
-- caller left watched_at null -- an insert that supplies its own watched_at
-- (a real historical import) must not be overwritten.
--
-- UPDATE sets or clears watched_at only when `watched` itself is DISTINCT
-- FROM its old value. This is the load-bearing branch: an unrelated column
-- update (release_date, runtime, title) or a same-value rewrite of `watched`
-- must leave the date alone. An earlier cron that rewrote `watched` on every
-- episode would otherwise have reset the entire watch history to now() on its
-- first run. There is deliberately no ELSE for that case: adding one would be
-- the bug.
--
-- A row whose release_date is in the future is never stamped (watched_at stays
-- NULL, "watched, date unknown"): it cannot have been watched today.
CREATE OR REPLACE FUNCTION "public"."set_watched_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.watched IS TRUE AND NEW.watched_at IS NULL
       AND (NEW.release_date IS NULL OR NEW.release_date <= CURRENT_DATE) THEN
      NEW.watched_at := now();
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.watched IS DISTINCT FROM NEW.watched THEN
      IF NEW.watched IS TRUE THEN
        IF NEW.release_date IS NULL OR NEW.release_date <= CURRENT_DATE THEN
          NEW.watched_at := now();
        ELSE
          NEW.watched_at := NULL;
        END IF;
      ELSE
        NEW.watched_at := NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."set_watched_at"() OWNER TO "postgres";

-- Logs public.watchlist_events rows when tv_shows.platform, movies.platform,
-- or tv_shows.status changes, so the News page has history instead of a
-- column the sync silently overwrites. One function, triggers on BOTH tables
-- (see 20_watchlist.sql) rather than TypeScript in WatchlistContext.tsx and
-- watchlist-cron-sync/index.ts -- README.md:101 already explains why the
-- watchlist sync is two runtime implementations, and a detection rule
-- belongs in the one place both of them write through, not a third copy.
--
-- movies has no status column. The status check is gated on TG_TABLE_NAME =
-- 'tv_shows' first and nested rather than folded into one AND condition, so
-- NEW.status is only ever resolved when the trigger is actually firing on
-- tv_shows -- PL/pgSQL resolves a record field reference against the calling
-- table's row type at that statement's first execution, so a reference that
-- is never reached for movies is never resolved against it and never
-- errors.
--
-- IS DISTINCT FROM, not <>: a NULL on either side (a show with no platform
-- yet, or a status the sync just cleared) is still a change and must still
-- produce a row, with the NULL carried into the JSON payload as JSON null.
-- COALESCE is deliberately absent here for the same reason it is absent from
-- set_watched_at's watched IS DISTINCT FROM check above -- it would swallow
-- a real first-time value.
--
-- SECURITY DEFINER: this trigger is meant to be the only writer of
-- watchlist_events. Running as its owner (postgres, which owns the table and
-- is exempt from its RLS -- the table is never FORCE ROW LEVEL SECURITY) means
-- the caller who fires it needs no INSERT privilege, and that is what lets
-- the direct-insert path close: watchlist_events has no INSERT policy and no
-- INSERT grant for anon or authenticated (20_watchlist.sql), so only this
-- trigger and service_role can add a row. search_path is empty and every name
-- in the body is schema-qualified, so no function planted in public -- a
-- jsonb_build_object with narrower argument types would outrank pg_catalog's
-- -- can run as postgres through it. EXECUTE is revoked from
-- PUBLIC, anon and authenticated at the bottom of this file; firing a trigger
-- does not check EXECUTE on its function (only CREATE TRIGGER does), so the
-- revoke cannot stop the triggers on tv_shows and movies.
CREATE OR REPLACE FUNCTION "public"."log_watchlist_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  entity "text";
BEGIN
  entity := CASE TG_TABLE_NAME WHEN 'tv_shows' THEN 'tv_show' WHEN 'movies' THEN 'movie' END;

  IF NEW.platform IS DISTINCT FROM OLD.platform THEN
    INSERT INTO public.watchlist_events (entity_type, entity_id, kind, payload)
    VALUES (
      entity,
      NEW.id,
      'platform_change',
      pg_catalog.jsonb_build_object('from', OLD.platform, 'to', NEW.platform)
    );
  END IF;

  IF TG_TABLE_NAME = 'tv_shows' THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO public.watchlist_events (entity_type, entity_id, kind, payload)
      VALUES (
        'tv_show',
        NEW.id,
        'status_change',
        pg_catalog.jsonb_build_object('from', OLD.status, 'to', NEW.status)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."log_watchlist_event"() OWNER TO "postgres";

-- Stamps last_activity_at on movies and tv_shows when the OWNER acts: adds a
-- row, or changes watched / watched_at / library_state. It exists as a trigger
-- rather than client code because watchlist-cron-sync writes the same rows
-- through a second runtime and must never move the stamp: Discover ranks
-- franchises by it, and a nightly metadata refresh would otherwise reorder
-- every franchise nightly.
--
-- UPDATE bumps only on a real change, same reasoning as set_watched_at():
-- the cron's same-value rewrites must stay no-ops, so NEW.last_activity_at is
-- left exactly as it arrived. tv_shows has no watched / watched_at columns,
-- so those are gated on TG_TABLE_NAME = 'movies' and nested (not one AND), the
-- pattern log_watchlist_event() uses for NEW.status: the field is never
-- resolved against a row type that lacks it.
--
-- SECURITY INVOKER: it only assigns to NEW and reads no table.
CREATE OR REPLACE FUNCTION "public"."touch_last_activity_at"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY INVOKER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.last_activity_at := pg_catalog.now();
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.library_state IS DISTINCT FROM OLD.library_state THEN
      NEW.last_activity_at := pg_catalog.now();
    END IF;

    IF TG_TABLE_NAME = 'movies' THEN
      IF NEW.watched IS DISTINCT FROM OLD.watched
         OR NEW.watched_at IS DISTINCT FROM OLD.watched_at THEN
        NEW.last_activity_at := pg_catalog.now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."touch_last_activity_at"() OWNER TO "postgres";

-- Series watching happens on episodes, so a watched flip there bumps the
-- parent show. UPDATE only: the cron INSERTs newly aired episodes, which is
-- not owner activity, and its upsert never names `watched` or `watched_at`,
-- so this trigger does not fire for it. The IS DISTINCT check covers any
-- other same-value write.
--
-- The `last_activity_at IS DISTINCT FROM now()` guard matters for a season
-- toggle: update_episodes_watched_status() cascades it to every episode at
-- trigger depth 2, and now() is constant within a transaction, so the show
-- row is written once rather than once per episode.
--
-- SECURITY INVOKER is enough: the owner's client passes the existing "Admin
-- update" policy on tv_shows ((SELECT public.is_admin())), service_role
-- bypasses RLS, and anon cannot update episodes in the first place.
CREATE OR REPLACE FUNCTION "public"."touch_show_last_activity_from_episode"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY INVOKER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF OLD.watched IS DISTINCT FROM NEW.watched
     OR OLD.watched_at IS DISTINCT FROM NEW.watched_at THEN
    UPDATE public.tv_shows s
       SET last_activity_at = pg_catalog.now()
      FROM public.tv_show_seasons se
     WHERE se.id = NEW.season_id
       AND s.id = se.tv_show_id
       AND s.last_activity_at IS DISTINCT FROM pg_catalog.now();
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."touch_show_last_activity_from_episode"() OWNER TO "postgres";

-- Guards the finance profile tables against a row silently changing owner:
-- finance_budget_categories, finance_budget_items, finance_recurring_bills,
-- finance_settings, finance_goals, finance_goal_contributions,
-- finance_memberships, finance_debts, finance_credit_scores and
-- finance_user_holidays (the triggers are declared in 40_finance.sql). Not
-- attached to finance_transactions or finance_bank_accounts: the client only
-- updates those by id and profile, never upserts them over an existing row.
-- The guarded tables share PRIMARY KEY (id) across every profile and the
-- shared default rows (is_default = true, profile_id IS NULL); an upsert on
-- onConflict: 'id' whose id already belongs to someone else's row -- or a
-- shared default -- would otherwise move it to the saving profile and
-- overwrite it. See 20260927192100_finance_row_scope_immutable.sql and
-- 20260930072505_finance_row_scope_more_tables.sql for the full reasoning,
-- including why a composite key is not an option here.
--
-- Only finance_budget_categories and finance_budget_items carry is_template;
-- the other tables have no such column. Gating on
-- TG_TABLE_NAME before touching NEW.is_template means that reference is never
-- resolved when this fires on any of them -- the same pattern
-- log_watchlist_event() above uses to guard NEW.status, which movies also
-- lacks.
--
-- SECURITY INVOKER (the default, stated for clarity) and search_path = '':
-- the function reads no table and calls no schema-qualified object beyond
-- RAISE's own built-ins, which resolve through pg_catalog regardless of
-- search_path.
CREATE OR REPLACE FUNCTION "public"."finance_keep_row_scope"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY INVOKER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.profile_id IS DISTINCT FROM OLD.profile_id
     OR NEW.is_default IS DISTINCT FROM OLD.is_default THEN
    RAISE EXCEPTION '% % belongs to a different profile or the shared defaults; save it under a new id',
        TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'check_violation';
  END IF;

  -- Only finance_budget_categories and finance_budget_items carry
  -- is_template; finance_recurring_bills has no such column. Gating on
  -- TG_TABLE_NAME before touching NEW.is_template means that reference is
  -- never resolved when this fires on finance_recurring_bills -- the same
  -- pattern public.log_watchlist_event() uses to guard NEW.status, which
  -- movies also lacks (01_functions.sql).
  IF TG_TABLE_NAME IN ('finance_budget_categories', 'finance_budget_items') THEN
    IF NEW.is_template IS DISTINCT FROM OLD.is_template THEN
      RAISE EXCEPTION '% % belongs to a different profile or the shared defaults; save it under a new id',
          TG_TABLE_NAME, OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."finance_keep_row_scope"() OWNER TO "postgres";


GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";

GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_episodes_watched_status"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_episodes_watched_status"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_episodes_watched_status"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_season_watched_status"() TO "anon";

GRANT ALL ON FUNCTION "public"."update_season_watched_status"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."update_season_watched_status"() TO "service_role";

GRANT ALL ON FUNCTION "public"."set_watched_at"() TO "anon";

GRANT ALL ON FUNCTION "public"."set_watched_at"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."set_watched_at"() TO "service_role";

-- log_watchlist_event() is SECURITY DEFINER, so EXECUTE must not stay open to
-- PUBLIC (the default) or to the two API roles that have it by explicit grant.
-- Postgres already refuses to call a trigger function outside trigger context,
-- so this is defence in depth rather than the only barrier. service_role keeps
-- its grant.
REVOKE EXECUTE ON FUNCTION "public"."log_watchlist_event"() FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION "public"."log_watchlist_event"() FROM "anon";

REVOKE EXECUTE ON FUNCTION "public"."log_watchlist_event"() FROM "authenticated";

GRANT ALL ON FUNCTION "public"."log_watchlist_event"() TO "service_role";

-- The two touch_* trigger functions are SECURITY INVOKER and fire without an
-- EXECUTE check, so no API role needs the grant: closed like
-- log_watchlist_event() above. service_role keeps its grant.

REVOKE EXECUTE ON FUNCTION "public"."touch_last_activity_at"() FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION "public"."touch_last_activity_at"() FROM "anon";

REVOKE EXECUTE ON FUNCTION "public"."touch_last_activity_at"() FROM "authenticated";

GRANT ALL ON FUNCTION "public"."touch_last_activity_at"() TO "service_role";

REVOKE EXECUTE ON FUNCTION "public"."touch_show_last_activity_from_episode"() FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION "public"."touch_show_last_activity_from_episode"() FROM "anon";

REVOKE EXECUTE ON FUNCTION "public"."touch_show_last_activity_from_episode"() FROM "authenticated";

GRANT ALL ON FUNCTION "public"."touch_show_last_activity_from_episode"() TO "service_role";

-- Not revoked: finance_keep_row_scope, like the older SECURITY INVOKER
-- trigger functions above it (set_watched_at and the season/episode watched
-- cascades), keeps the default EXECUTE grant to anon/authenticated/
-- service_role; only log_watchlist_event and the touch_* functions revoke it. It carries no
-- exploitable surface either way: Postgres refuses to run a trigger function
-- outside trigger context ("trigger functions can only be called as
-- triggers"), before this body ever executes, for any caller.
GRANT ALL ON FUNCTION "public"."finance_keep_row_scope"() TO "anon";

GRANT ALL ON FUNCTION "public"."finance_keep_row_scope"() TO "authenticated";

GRANT ALL ON FUNCTION "public"."finance_keep_row_scope"() TO "service_role";

-- The address of a thought or a project, made from its title when a row arrives
-- without one and never changed after. Trigger arguments are words the site
-- already uses as addresses, which are numbered like a taken one. Two inserts of
-- one title at the same moment would collide on the unique key (23505).
CREATE OR REPLACE FUNCTION "public"."set_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $_$
DECLARE
    base text;
    candidate text;
    suffix text := '';
    n integer := 1;
    taken boolean;
BEGIN
    IF coalesce(NEW.slug, '') <> '' THEN
        RETURN NEW;
    END IF;
    -- NFD splits an accented letter into the letter and a mark, which is dropped.
    -- An apostrophe goes the same way, so "It's" is "its".
    base := lower(regexp_replace(normalize(coalesce(NEW.title, ''), NFD), '[\u0300-\u036f''\u2019]', '', 'g'));
    base := btrim(regexp_replace(base, '[^a-z0-9]+', '-', 'g'), '-');
    base := coalesce(nullif(rtrim(left(base, 80), '-'), ''), 'untitled');
    LOOP
        candidate := rtrim(left(base, 80 - length(suffix)), '-') || suffix;
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE slug = $1)', TG_TABLE_SCHEMA, TG_TABLE_NAME)
            INTO taken USING candidate;
        EXIT WHEN NOT taken AND (candidate = ANY (TG_ARGV)) IS NOT TRUE;
        n := n + 1;
        suffix := '-' || n;
    END LOOP;
    NEW.slug := candidate;
    RETURN NEW;
END;
$_$;

ALTER FUNCTION "public"."set_slug"() OWNER TO "postgres";

-- A trigger fires without EXECUTE, so nobody needs it.
REVOKE ALL ON FUNCTION "public"."set_slug"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."set_slug"() TO "service_role";
