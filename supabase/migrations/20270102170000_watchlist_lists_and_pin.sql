-- The owner's own lists, kept as viewing orders of another kind, and a way to
-- pin a countdown. Mirrors supabase/schemas/20_watchlist.sql.

BEGIN;

ALTER TABLE "public"."viewing_orders"
    ADD COLUMN "kind" "text" DEFAULT 'order'::"text" NOT NULL,
    ADD CONSTRAINT "viewing_orders_kind_check" CHECK ("kind" IN ('order', 'list'));

COMMENT ON COLUMN "public"."viewing_orders"."kind" IS
    'order: a franchise watch order on Franchises, public. list: one of the owner''s own lists on Lists ("Comfort rewatches"), read by the admin only.';

-- Watch orders stay public; lists are read by the admin only.
DROP POLICY "Public Read Access" ON "public"."viewing_orders";
CREATE POLICY "Public Read Access" ON "public"."viewing_orders" FOR SELECT TO "anon", "authenticated" USING ("kind" = 'order' OR (SELECT "public"."is_admin"()));

-- The inner read answers to the policy above, so a list's titles are as private as the list.
DROP POLICY "Public Read Access" ON "public"."viewing_order_entries";
CREATE POLICY "Public Read Access" ON "public"."viewing_order_entries" FOR SELECT TO "anon", "authenticated" USING ("order_id" IN (SELECT "id" FROM "public"."viewing_orders"));

-- Pins one title for the countdown and takes every other pin off, in both
-- tables at once. With no title given, nothing stays pinned.
CREATE OR REPLACE FUNCTION "public"."pin_title"(p_movie_id integer DEFAULT NULL, p_tv_show_id integer DEFAULT NULL)
    RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_movie_id IS NOT NULL AND p_tv_show_id IS NOT NULL THEN
    RAISE EXCEPTION 'one title at a time' USING ERRCODE = '22023';
  END IF;

  UPDATE public.movies SET pinned = (id = p_movie_id) IS TRUE WHERE pinned OR id = p_movie_id;
  UPDATE public.tv_shows SET pinned = (id = p_tv_show_id) IS TRUE WHERE pinned OR id = p_tv_show_id;

  IF num_nonnulls(p_movie_id, p_tv_show_id) = 1
     AND NOT EXISTS (SELECT 1 FROM public.movies WHERE pinned)
     AND NOT EXISTS (SELECT 1 FROM public.tv_shows WHERE pinned) THEN
    RAISE EXCEPTION 'no such title' USING ERRCODE = '22023';
  END IF;
END;
$$;

ALTER FUNCTION "public"."pin_title"(integer, integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."pin_title"(integer, integer) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."pin_title"(integer, integer) TO "authenticated", "service_role";

COMMENT ON COLUMN "public"."tv_shows"."pinned" IS
    'Marks the title the countdown widget shows. Written by pin_title(), which takes every other pin off. Nothing else enforces one: part_tv_show() can bring an old pin back. The only reader, usePinnedTitle (src/features/watchlist/useWatchlistNews.ts), takes one row from tv_shows and one from movies and prefers the show.';

COMMENT ON COLUMN "public"."movies"."pinned" IS
    'Marks the title the countdown widget shows. Written by pin_title(), which takes every other pin off. Nothing else enforces one: part_tv_show() can bring an old pin back. The only reader, usePinnedTitle (src/features/watchlist/useWatchlistNews.ts), takes one row from tv_shows and one from movies and prefers the show.';

COMMIT;
