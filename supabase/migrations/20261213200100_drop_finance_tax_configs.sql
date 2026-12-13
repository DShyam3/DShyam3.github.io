-- Drop finance_tax_configs. Student-loan thresholds and tax bands now live in
-- the tax engine (src/lib/finance/uk-tax-core.ts and
-- student-loan-assumptions.ts), and Settings no longer edits bands, so nothing
-- reads or writes the table. No foreign keys, functions, views or triggers
-- reference it.
--
-- The hosted rows matched the engine when dropped: student loan thresholds
-- plan1 26900, plan2 29385, plan4 33795, plan5 25000, postgraduate 21000;
-- rates 9% (6% for postgraduate).
BEGIN;

DROP TABLE IF EXISTS "public"."finance_tax_configs";

COMMIT;
