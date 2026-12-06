-- Drop the unused view public.watchlist_up_next.
-- Mirrors supabase/schemas/20_watchlist.sql.
--
-- Nothing in src/, supabase/functions/, scripts/ or .github reads it, and on
-- hosted no view, function or cron job references it. Its schema comment
-- claimed the Vite bundle and watchlist-cron-sync both read it; that was stale.
-- The index it was built for, tv_show_episodes_up_next_idx, was dropped in
-- 20261206200000_supabase_audit_batch_a.sql. No CASCADE, so an unexpected
-- dependent object fails the migration loudly. Dropping the view drops its
-- grants with it.

DROP VIEW IF EXISTS "public"."watchlist_up_next";
