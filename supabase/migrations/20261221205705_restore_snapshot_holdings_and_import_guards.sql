-- Ship the two function bodies supabase/schemas/ held and the database did not.
--
-- capture_finance_snapshots: today's net worth snapshot also counts investment
-- holdings that have a known price (shares x current_price), so a stored month
-- agrees with the month the app works out from the holdings. A holding with no
-- known price adds nothing. Earlier snapshots are left as they were.
--
-- import_watch_history: puts back what 20261118190243 had and 20261125210500
-- dropped when it replaced the function. A watch date more than a day ahead, or
-- one on a title not released yet, is ignored, and an episode whose `watched` is
-- NULL is marked too, not skipped. Null arguments still count as empty arrays.
--
-- CREATE OR REPLACE keeps each function's owner and grants.

CREATE OR REPLACE FUNCTION public.capture_finance_snapshots()
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'pg_temp'
  AS $function$
BEGIN
  INSERT INTO finance_account_balance_snapshots
      (profile_id, account_id, account_name, balance, captured_on)
  SELECT a.profile_id, a.id, a.name, a.balance, CURRENT_DATE
    FROM finance_bank_accounts a
   WHERE a.profile_id IS NOT NULL
  ON CONFLICT (account_id, captured_on) DO UPDATE
    SET balance = EXCLUDED.balance,
        account_name = EXCLUDED.account_name;

  INSERT INTO finance_net_worth_snapshots
      (profile_id, captured_on, assets, liabilities, net_worth)
  SELECT p.id,
         CURRENT_DATE,
         COALESCE(acc.assets, 0) + COALESCE(h.assets, 0),
         COALESCE(acc.overdrawn, 0) + COALESCE(d.debt, 0),
         COALESCE(acc.assets, 0) + COALESCE(h.assets, 0) - (COALESCE(acc.overdrawn, 0) + COALESCE(d.debt, 0))
    FROM finance_profiles p
    LEFT JOIN (
      SELECT profile_id,
             SUM(balance) FILTER (WHERE balance > 0) AS assets,
             ABS(COALESCE(SUM(balance) FILTER (WHERE balance < 0), 0)) AS overdrawn
        FROM finance_bank_accounts
       WHERE profile_id IS NOT NULL
       GROUP BY profile_id
    ) acc ON acc.profile_id = p.id
    LEFT JOIN (
      SELECT profile_id, SUM(balance) AS debt
        FROM finance_debts
       WHERE profile_id IS NOT NULL
       GROUP BY profile_id
    ) d ON d.profile_id = p.id
    LEFT JOIN (
      SELECT profile_id, SUM(shares * current_price) AS assets
        FROM finance_investment_holdings
       WHERE current_price_known
       GROUP BY profile_id
    ) h ON h.profile_id = p.id
  ON CONFLICT (profile_id, captured_on) DO UPDATE
    SET assets = EXCLUDED.assets,
        liabilities = EXCLUDED.liabilities,
        net_worth = EXCLUDED.net_worth;
END;
$function$;

CREATE OR REPLACE FUNCTION public.import_watch_history (
  p_episodes jsonb DEFAULT '[]'::jsonb,
  p_movies   jsonb DEFAULT '[]'::jsonb,
  p_shows    jsonb DEFAULT '[]'::jsonb,
  p_seasons  jsonb DEFAULT '[]'::jsonb
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
DECLARE
  v_flipped_eps integer[];
  v_flipped_movies integer[];
  v_dated_eps integer := 0;
  v_dated_movies integer := 0;
  v_ratings integer := 0;
  v_n integer;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  p_episodes := COALESCE(p_episodes, '[]'::jsonb);
  p_movies := COALESCE(p_movies, '[]'::jsonb);
  p_shows := COALESCE(p_shows, '[]'::jsonb);
  p_seasons := COALESCE(p_seasons, '[]'::jsonb);

  IF jsonb_typeof(p_episodes) <> 'array' OR jsonb_typeof(p_movies) <> 'array'
     OR jsonb_typeof(p_shows) <> 'array' OR jsonb_typeof(p_seasons) <> 'array' THEN
    RAISE EXCEPTION 'every argument must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_episodes) > 5000 OR jsonb_array_length(p_movies) > 5000
     OR jsonb_array_length(p_shows) > 5000 OR jsonb_array_length(p_seasons) > 5000 THEN
    RAISE EXCEPTION 'at most 5000 elements per array' USING ERRCODE = '22023';
  END IF;

  -- Episodes: flip, then date.
  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_episodes) AS x(id integer, watched_at timestamptz)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), u AS (
    UPDATE public.tv_show_episodes e
    SET watched = true
    FROM i
    WHERE e.id = i.id AND e.watched IS DISTINCT FROM true
    RETURNING e.id
  )
  SELECT array_agg(id) INTO v_flipped_eps FROM u;

  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_episodes) AS x(id integer, watched_at timestamptz)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), n AS (
    SELECT e.id,
           d.w AS imported,
           CASE
             WHEN e.id = ANY (COALESCE(v_flipped_eps, '{}'::integer[])) THEN d.w
             WHEN d.w IS NULL THEN e.watched_at
             WHEN e.watched_at IS NULL THEN d.w
             ELSE LEAST(e.watched_at, d.w)
           END AS new_at
    FROM public.tv_show_episodes e
    JOIN i ON i.id = e.id
    CROSS JOIN LATERAL (SELECT CASE WHEN e.release_date > CURRENT_DATE THEN NULL ELSE i.watched_at END AS w) d
    WHERE e.watched
  ), u AS (
    UPDATE public.tv_show_episodes e
    SET watched_at = n.new_at
    FROM n
    WHERE e.id = n.id AND e.watched_at IS DISTINCT FROM n.new_at
    RETURNING n.imported
  )
  SELECT count(*) FILTER (WHERE imported IS NOT NULL) INTO v_dated_eps FROM u;

  -- Movies: flip, then date.
  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), u AS (
    UPDATE public.movies m
    SET watched = true
    FROM i
    WHERE m.id = i.id AND m.watched IS DISTINCT FROM true
    RETURNING m.id
  )
  SELECT array_agg(id) INTO v_flipped_movies FROM u;

  WITH i AS (
    SELECT x.id, min(CASE WHEN x.watched_at > now() + interval '1 day' THEN NULL ELSE x.watched_at END) AS watched_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric)
    WHERE x.id IS NOT NULL
    GROUP BY x.id
  ), n AS (
    SELECT m.id,
           d.w AS imported,
           CASE
             WHEN m.id = ANY (COALESCE(v_flipped_movies, '{}'::integer[])) THEN d.w
             WHEN d.w IS NULL THEN m.watched_at
             WHEN m.watched_at IS NULL THEN d.w
             ELSE LEAST(m.watched_at, d.w)
           END AS new_at
    FROM public.movies m
    JOIN i ON i.id = m.id
    CROSS JOIN LATERAL (SELECT CASE WHEN m.release_date > CURRENT_DATE THEN NULL ELSE i.watched_at END AS w) d
    WHERE m.watched
  ), u AS (
    UPDATE public.movies m
    SET watched_at = n.new_at
    FROM n
    WHERE m.id = n.id AND m.watched_at IS DISTINCT FROM n.new_at
    RETURNING n.imported
  )
  SELECT count(*) FILTER (WHERE imported IS NOT NULL) INTO v_dated_movies FROM u;

  -- Ratings go to the watchlist_ratings table (admin write), only where the
  -- target has none yet, only 0.5 to 10 in half-point steps.
  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_movies) AS x(id integer, watched_at timestamptz, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (movie_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.movies t ON t.id = i.id
    ON CONFLICT (movie_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_shows) AS x(id integer, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (tv_show_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.tv_shows t ON t.id = i.id
    ON CONFLICT (tv_show_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  WITH i AS (
    SELECT x.id, max(x.rating) AS rating, max(x.rated_at) AS rated_at
    FROM jsonb_to_recordset(p_seasons) AS x(id integer, rating numeric, rated_at timestamptz)
    WHERE x.id IS NOT NULL AND x.rating BETWEEN 0.5 AND 10 AND mod(x.rating, 0.5) = 0
    GROUP BY x.id
  ), u AS (
    INSERT INTO public.watchlist_ratings (season_id, rating, rated_at, updated_at)
    SELECT t.id, i.rating, COALESCE(i.rated_at, now()), now()
    FROM i JOIN public.tv_show_seasons t ON t.id = i.id
    ON CONFLICT (season_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_n FROM u;
  v_ratings := v_ratings + v_n;

  RETURN jsonb_build_object(
    'episodes_marked', COALESCE(cardinality(v_flipped_eps), 0),
    'movies_marked', COALESCE(cardinality(v_flipped_movies), 0),
    'episodes_dated', v_dated_eps,
    'movies_dated', v_dated_movies,
    'dated', v_dated_eps + v_dated_movies,
    'ratings_set', v_ratings
  );
END;
$function$;
