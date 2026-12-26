# Links state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Branch
- `claude/fix-links-bugs`, pushed.
- **Not merged into `main`.** `links-check` is **not deployed**.

## Checks (on the branch, reported 2026-12-26)
| Check | Result |
|---|---|
| `npm run lint` | green |
| `npm run typecheck` | green |
| vitest | green, 280 files, 4843 tests |
| `npm run build` | green |
| deno tests, `links-check` and `links-metadata` | green, 39 tests |
| `npm run check:layout -- /links` | green |
| impeccable | 3 advisory notes, no errors |

## Not checked
- `deno check` of `supabase/functions/links-check/index.ts`: network blocked the imports.
- The edit form was not tried signed in, nor on a real phone.
- A read of the live database found no `mailto:` links saved at present.

## Next
- Owner publishes all apps' fixes together: merge, then deploy `links-check`.
- Then LIN-F1.
