-- Saved payments keep the bank's own wording in `merchant`, and a `name`
-- without the codes around it. The bank sync and the statement import write
-- `name` that way from now on (supabase/functions/_shared/payee-name.ts); this
-- cleans the ones already saved, by the same patterns.
--
-- Only a name that is still the bank's is touched: one the owner changed differs
-- from `merchant`. To undo, set `name = merchant` only where `name` still equals
-- the cleaned `merchant` below: any other difference is the owner's own edit.

WITH uncoded AS (
    SELECT id, name AS was, regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(name,
            '^INT''L\s+[0-9]{6,}\s+', '', 'gi'),
            '[a-z]{0,2}[0-9]{4,6}[x*]{4,}[0-9]{4,5}', ' ', 'gi'),
            '(^|[\s,])(\+[0-9]{1,3}[ -]?|0)[0-9]{2,4}[ -][0-9]{3}[ -]?[0-9]{3,4}(?=$|[\s,])', '\1', 'gi'),
            '[\s,]+[0-9]{3,}(?!([A-Z]+|[A-Z]?[a-z]+)($|[\s,]))[A-Za-z]{4,}(?=$|[\s,])', ' ', 'g'),
            '(^|[\s,])[0-9]{6,}-?(?=[a-z]{4,}($|[\s,]))', '\1', 'gi'),
            '([a-z]{2,})[0-9]{10,}(?=$|[\s,])', '\1', 'gi'),
            '(^|\*\s*)([a-z]{4,})[0-9]{4,}(-[0-9]+)?(?=$|[\s,])', '\1\2', 'gi'),
            '[\s,*/-]+([a-z]{1,3}-)?\+?[0-9]{6,}([-_][a-z0-9]+)*(?=$|[\s,])', ' ', 'gi'),
            '(^|[\s,*/-]+)(?=[a-z]*[0-9][a-z]*[0-9][a-z]*[0-9])(?![a-z]{4,}[0-9]{1,3}[a-z]{0,3}($|[\s,]))(?![0-9]{1,5}[a-z]{4,}($|[\s,]))(?![0-9]{0,2}(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[0-9]{2,4}($|[\s,]))(?=[0-9]*[a-z])[a-z0-9]{7,}(?=$|[\s,])', ' ', 'gi') AS name
    FROM public.finance_transactions
    WHERE name = merchant
      -- The owner's own account, 123456 12345678 INTERNET TRANSFER.
      AND name !~ '^[0-9]{6} [0-9]{8}($|\s)'
), cleaned AS (
    SELECT id, was, regexp_replace(regexp_replace(regexp_replace(name,
            '(\s*,)+', ',', 'g'),
            '\s+', ' ', 'g'),
            '^[\s,/-]+|[\s,*/-]+$', '', 'g') AS name
    FROM uncoded
    WHERE name <> was
)
UPDATE public.finance_transactions AS t
SET name = c.name
FROM cleaned AS c
WHERE t.id = c.id
  AND t.name = c.was
  -- Nothing left that names anybody: it stays as the bank sent it.
  AND length(c.name) > 1
  AND c.name ~ '[[:alpha:]]'
  AND c.name !~* '^((to|from|card|cash|internet|payment|transfer|ref|dd|so|fpo|bgc|gb|uk)( |$))+$';

COMMENT ON COLUMN "public"."finance_transactions"."merchant" IS
    'Who the bank said was paid, in its own words: TrueLayer''s merchant_name where the provider supplies one, otherwise the raw transaction description. Never rewritten: saved bills are matched on it. `name` starts as the same text without its reference codes and is the editable display label. NULL on manually entered rows.';
