-- When the way the pension is taken changed, and how it was taken before, so
-- payslips from before the change are not worked out on the method used now.
-- Both NULL, as on every existing row, means one method throughout: no figure
-- moves until a date is entered. The row's policy and grants already cover them.

ALTER TABLE public.finance_settings
  ADD COLUMN IF NOT EXISTS pension_type_before text,
  ADD COLUMN IF NOT EXISTS pension_type_since date;

ALTER TABLE public.finance_settings
  DROP CONSTRAINT IF EXISTS finance_settings_pension_type_before_check,
  DROP CONSTRAINT IF EXISTS finance_settings_pension_change_pair_check;

ALTER TABLE public.finance_settings
  ADD CONSTRAINT finance_settings_pension_type_before_check
    CHECK (pension_type_before IN ('net_pay', 'salary_sacrifice', 'relief_at_source')),
  ADD CONSTRAINT finance_settings_pension_change_pair_check
    CHECK ((pension_type_before IS NULL) = (pension_type_since IS NULL));

COMMENT ON COLUMN public.finance_settings.pension_type_since IS
  'The first pay date on pension_type, where the method changed. Payslips paid before it use pension_type_before. NULL when one method applies throughout.';
