-- Employer leave policy (leave year start month, carry-over cap & expiry,
-- buying extra leave & enrolment window) stored per finance_settings profile.

ALTER TABLE public.finance_settings
  ADD COLUMN IF NOT EXISTS leave_policy jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'finance_settings_leave_policy_object'
      AND conrelid = 'public.finance_settings'::regclass
  ) THEN
    ALTER TABLE public.finance_settings
      ADD CONSTRAINT finance_settings_leave_policy_object
      CHECK (jsonb_typeof(leave_policy) = 'object');
  END IF;
END $$;

COMMENT ON COLUMN public.finance_settings.leave_policy IS
  'Employer annual-leave policy: leaveYearStartMonth (1..12), maxCarryOverDays, carryOverExpiryMonth, canBuyLeave, maxBuyDays, buyLeaveWindow, buyLeaveWindowMonth, buyLeaveSalarySacrifice.';
