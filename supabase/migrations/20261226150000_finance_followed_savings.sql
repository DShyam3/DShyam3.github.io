-- FIN-F50: a hand-kept savings balance follows the payments on the linked
-- account at the same bank. Mirrors supabase/schemas/40_finance.sql. Changes
-- no data: an account follows only once a typed balance is saved on it.

ALTER TABLE "public"."finance_bank_accounts"
    ADD COLUMN IF NOT EXISTS "balance_typed" numeric,
    ADD COLUMN IF NOT EXISTS "balance_typed_on" "date";

ALTER TABLE "public"."finance_bank_accounts"
    DROP CONSTRAINT IF EXISTS "finance_bank_accounts_balance_typed_check";
ALTER TABLE "public"."finance_bank_accounts"
    ADD CONSTRAINT "finance_bank_accounts_balance_typed_check"
    CHECK (("balance_typed" IS NULL) = ("balance_typed_on" IS NULL));

COMMENT ON COLUMN "public"."finance_bank_accounts"."balance_typed" IS
    'The balance the owner last typed for a hand-kept savings account. "balance" is worked out from it and the payments since. NULL, with balance_typed_on, when never typed.';

COMMENT ON COLUMN "public"."finance_bank_accounts"."balance_typed_on" IS
    'The day balance_typed was typed. Payments dated on or before it are already inside that figure. Set exactly when balance_typed is.';

-- A hand-kept savings account, for a bank that does not share it, follows the
-- payments named "To <Name> account" and "From <Name> account" on a linked
-- account at the same bank. The balance is always worked out from the typed
-- figure, never added to, so working it out twice changes nothing.

-- Mirrors normaliseToken in src/lib/finance/transfer-detection.ts: lower case,
-- every run of other than a-z and 0-9 becomes one space, ends trimmed.
CREATE OR REPLACE FUNCTION "public"."finance_normalise_token"("p_value" text)
    RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY INVOKER
    SET search_path = ''
    AS $$
SELECT btrim(regexp_replace(lower(p_value), '[^a-z0-9]+', ' ', 'g'))
$$;

-- Mirrors namesOwnAccount there: the pocket a payment names, at least 4
-- characters long, or NULL.
CREATE OR REPLACE FUNCTION "public"."finance_pocket_name"("p_name" text)
    RETURNS text
    LANGUAGE sql IMMUTABLE SECURITY INVOKER
    SET search_path = ''
    AS $$
SELECT CASE WHEN char_length(pocket) >= 4 THEN pocket END
FROM (SELECT substring(public.finance_normalise_token(p_name) FROM '^(?:to|from) (.+) account$') AS pocket) AS named
$$;

-- NULL means the account does not follow payments: leave its balance alone.
-- A payment's amount is positive when money left the linked account, so it
-- raises the savings. Interest is an estimate from the AER, a day at a time, on
-- the day's opening balance: that day's payments earn from the next day. The
-- running figure is rounded only at the end.
CREATE OR REPLACE FUNCTION "public"."finance_followed_balance"("p_account" "public"."finance_bank_accounts")
    RETURNS numeric
    LANGUAGE plpgsql STABLE SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
    v_name text := public.finance_normalise_token(p_account.name);
    v_days jsonb;
    -- Floating point, because an unrounded numeric grows a longer tail every day.
    v_balance double precision := p_account.balance_typed;
    v_daily double precision;
    v_day date;
BEGIN
    IF p_account.type IS DISTINCT FROM 'savings' OR left(p_account.id, 3) = 'tl_'
       OR p_account.profile_id IS NULL OR p_account.balance_typed_on IS NULL
       OR p_account.closed_on IS NOT NULL THEN
        RETURN NULL;
    END IF;

    SELECT jsonb_object_agg(paid.day, paid.total) INTO v_days
    FROM (
        SELECT t.date::text AS day, sum(t.amount) AS total
        FROM public.finance_transactions AS t
        JOIN public.finance_bank_accounts AS linked
          ON linked.id = coalesce(t.bank_account_id, t.account_id)
         AND linked.profile_id = t.profile_id
        CROSS JOIN LATERAL (SELECT public.finance_pocket_name(t.name) AS pocket) AS named
        WHERE t.profile_id = p_account.profile_id
          AND linked.id <> p_account.id
          AND left(linked.id, 3) = 'tl_'
          AND lower(btrim(linked.issuer)) = nullif(lower(btrim(p_account.issuer)), '')
          AND (v_name = named.pocket OR starts_with(v_name, named.pocket || ' '))
        GROUP BY t.date
    ) AS paid;
    IF v_days IS NULL THEN
        RETURN NULL;
    END IF;

    v_daily := power(1 + coalesce(p_account.interest_rate, 0) / 100.0, 1.0 / 365) - 1;
    FOR i IN 1 .. CURRENT_DATE - p_account.balance_typed_on LOOP
        v_day := p_account.balance_typed_on + i;
        v_balance := v_balance + greatest(v_balance, 0) * v_daily
            + coalesce((v_days ->> v_day::text)::double precision, 0);
    END LOOP;

    RETURN greatest(round(v_balance::numeric, 2), 0);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."finance_set_followed_balance"()
    RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
BEGIN
    NEW.balance := coalesce(public.finance_followed_balance(NEW), NEW.balance);
    RETURN NEW;
END;
$$;

-- Recomputes the followed accounts of the profiles whose payments changed.
CREATE OR REPLACE FUNCTION "public"."finance_follow_savings_after_write"()
    RETURNS trigger
    LANGUAGE plpgsql SECURITY INVOKER
    SET search_path = ''
    AS $$
DECLARE
    v_profiles uuid[];
BEGIN
    -- Only a payment that names a pocket, before or after, can move a balance.
    IF TG_OP = 'INSERT' THEN
        SELECT array_agg(DISTINCT profile_id) INTO v_profiles
        FROM new_rows WHERE public.finance_pocket_name(name) IS NOT NULL;
    ELSIF TG_OP = 'DELETE' THEN
        SELECT array_agg(DISTINCT profile_id) INTO v_profiles
        FROM old_rows WHERE public.finance_pocket_name(name) IS NOT NULL;
    ELSE
        SELECT array_agg(DISTINCT profile_id) INTO v_profiles
        FROM (SELECT profile_id, name FROM old_rows UNION ALL SELECT profile_id, name FROM new_rows) AS changed
        WHERE public.finance_pocket_name(name) IS NOT NULL;
    END IF;

    IF v_profiles IS NOT NULL THEN
        -- The row trigger on the accounts sets the figure. An account whose
        -- figure would not change is not written.
        UPDATE public.finance_bank_accounts AS a
        SET balance = a.balance
        WHERE a.balance_typed_on IS NOT NULL AND a.type = 'savings'
          AND a.profile_id = ANY (v_profiles)
          AND public.finance_followed_balance(a) <> a.balance;
    END IF;
    RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."finance_normalise_token"(text) OWNER TO "postgres";
ALTER FUNCTION "public"."finance_pocket_name"(text) OWNER TO "postgres";
ALTER FUNCTION "public"."finance_followed_balance"("public"."finance_bank_accounts") OWNER TO "postgres";
ALTER FUNCTION "public"."finance_set_followed_balance"() OWNER TO "postgres";
ALTER FUNCTION "public"."finance_follow_savings_after_write"() OWNER TO "postgres";

-- The sums run as whoever writes the row, so those roles need EXECUTE. A
-- trigger function needs no grant to fire.
REVOKE ALL ON FUNCTION "public"."finance_normalise_token"(text) FROM PUBLIC, "anon";
REVOKE ALL ON FUNCTION "public"."finance_pocket_name"(text) FROM PUBLIC, "anon";
REVOKE ALL ON FUNCTION "public"."finance_followed_balance"("public"."finance_bank_accounts") FROM PUBLIC, "anon";
REVOKE ALL ON FUNCTION "public"."finance_set_followed_balance"() FROM PUBLIC, "anon", "authenticated", "service_role";
REVOKE ALL ON FUNCTION "public"."finance_follow_savings_after_write"() FROM PUBLIC, "anon", "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."finance_normalise_token"(text) TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."finance_pocket_name"(text) TO "authenticated", "service_role";
GRANT EXECUTE ON FUNCTION "public"."finance_followed_balance"("public"."finance_bank_accounts") TO "authenticated", "service_role";

DROP TRIGGER IF EXISTS "tr_finance_bank_accounts_follow_savings" ON "public"."finance_bank_accounts";
CREATE TRIGGER "tr_finance_bank_accounts_follow_savings"
    BEFORE INSERT OR UPDATE ON "public"."finance_bank_accounts"
    FOR EACH ROW WHEN (NEW."balance_typed_on" IS NOT NULL)
    EXECUTE FUNCTION "public"."finance_set_followed_balance"();

-- One per event: a trigger with transition tables can name only one.
DROP TRIGGER IF EXISTS "tr_finance_transactions_follow_savings_insert" ON "public"."finance_transactions";
CREATE TRIGGER "tr_finance_transactions_follow_savings_insert"
    AFTER INSERT ON "public"."finance_transactions"
    REFERENCING NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION "public"."finance_follow_savings_after_write"();

DROP TRIGGER IF EXISTS "tr_finance_transactions_follow_savings_update" ON "public"."finance_transactions";
CREATE TRIGGER "tr_finance_transactions_follow_savings_update"
    AFTER UPDATE ON "public"."finance_transactions"
    REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION "public"."finance_follow_savings_after_write"();

DROP TRIGGER IF EXISTS "tr_finance_transactions_follow_savings_delete" ON "public"."finance_transactions";
CREATE TRIGGER "tr_finance_transactions_follow_savings_delete"
    AFTER DELETE ON "public"."finance_transactions"
    REFERENCING OLD TABLE AS old_rows
    FOR EACH STATEMENT EXECUTE FUNCTION "public"."finance_follow_savings_after_write"();

CREATE OR REPLACE FUNCTION "public"."capture_finance_snapshots"()
RETURNS void
LANGUAGE "plpgsql"
SECURITY DEFINER
SET "search_path" TO 'public', 'pg_temp'
AS $$
BEGIN
  -- Followed savings earn a day of interest, so the snapshot stores today's figure.
  UPDATE finance_bank_accounts AS a
     SET balance = a.balance
   WHERE a.balance_typed_on IS NOT NULL AND a.type = 'savings'
     AND public.finance_followed_balance(a) <> a.balance;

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
$$;

ALTER FUNCTION "public"."capture_finance_snapshots"() OWNER TO "postgres";

-- SECURITY DEFINER routines otherwise grant EXECUTE to PUBLIC by default.
-- The Edge Function invokes this through the service role; the cron job runs
-- as postgres, the owner.
REVOKE ALL ON FUNCTION "public"."capture_finance_snapshots"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."capture_finance_snapshots"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."capture_finance_snapshots"() FROM "authenticated";
GRANT EXECUTE ON FUNCTION "public"."capture_finance_snapshots"() TO "service_role";
