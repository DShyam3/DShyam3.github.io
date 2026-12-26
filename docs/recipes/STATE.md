# Recipes state

Branch `claude/fix-recipes-bugs`, 2026-12-26.

## Open

- **Not live.** The import fixes are in `links-metadata`, which is not deployed. Merge, then deploy
  that function (Links shares it).
- `npm run typecheck:functions` stopped on blocked downloads (`esm.sh`, `deno.land`): run it before
  deploying. The reader and its tests pass `deno check` on their own.
- Not tried against a real recipe page.

## Last checks

Green: lint, typecheck, vitest, build, `deno test supabase/functions/links-metadata/`.

## Next

REC-F1.
