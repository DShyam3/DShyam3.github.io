-- FIN-B9: what the owner's provider says was paid into ISAs this tax year, and
-- the day it said so. Payments after that day are added to it. Both NULL, as on
-- every existing row, means the figure is counted from payments alone: nothing
-- moves until one is typed. The row's policy and grants already cover them.
-- Apply before the site that reads them is published.

ALTER TABLE public.finance_settings
  ADD COLUMN IF NOT EXISTS isa_paid_in numeric,
  ADD COLUMN IF NOT EXISTS isa_paid_in_on date;

ALTER TABLE public.finance_settings
  DROP CONSTRAINT IF EXISTS finance_settings_isa_paid_in_check;

ALTER TABLE public.finance_settings
  ADD CONSTRAINT finance_settings_isa_paid_in_check
    CHECK ((isa_paid_in IS NULL) = (isa_paid_in_on IS NULL) AND (isa_paid_in IS NULL OR isa_paid_in >= 0));

COMMENT ON COLUMN public.finance_settings.isa_paid_in IS
  'Paid into every ISA since 6 April, as typed on isa_paid_in_on. Later payments are added to it. It lapses at the end of that tax year. NULL counts from payments alone.';
