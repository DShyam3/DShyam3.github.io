# Books state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md).

## Last closed: ISBN, progress and the shelf (BOO-F1, F2, F10, F12)
On `claude/build-books`, pushed. **Not merged, not live, no migration applied.**

## Publish in this order
1. `20261227180000_books_isbn.sql`, then `20261227181000_books_progress.sql`. They add empty columns only; the site
   that is live now keeps working.
2. Then the site. **It needs both first:** Books and Home's Lately row ask for the new columns, and without them
   neither can read a book.

No function to deploy.

## Shared files changed, all small
- `src/collections/types.ts`: a form field's `shownWhen`, `detailPicture`, and `renderDetail` is also given the way to save.
- `src/collections/components/EntityFormDialog.tsx`, `OpenRecord.tsx` and `src/components/cards/CardDetailDialog.tsx`: use them.
- `src/integrations/supabase/types.ts`: five columns, by hand. `scripts/layout-check-rows.mjs`: page counts.
- `docs/README.md`: the Books rows.

## Not checked
- **A real phone or tablet.** Chromium only: Safari may draw the turned book differently. Scrolling 200 books on a CPU
  slowed four times took about 35ms a frame with no graphics chip; a real one is not measured.
- **The live catalogues.** Open Library and both cover hosts are blocked in the container, so an ISBN was looked up
  against invented answers only, and only drawn covers stood on the shelf. Try one ISBN after publishing.
- Signed in on the live site. Adding by ISBN, moving the page and finishing were pressed against a stand-in backend.
- graphify, floorplan and the Supabase command line are not installed here, so neither graph was refreshed.

## Checks
| What | Result, 2026-12-27 |
|---|---|
| Lint, typecheck, build, Impeccable | 0 errors and 0 warnings; pass; pass; 0 issues, 3 older advisories |
| Tests | 5,043 pass |
| `check:layout -- /books` | 5 widths at each display size, 0 faults. It runs with reduced motion, so the turning shelf was checked by hand instead |
| The shelf in Chromium | 402, 820 and 1512px, light and dark; no cover, a dead cover, very long titles, one book, none, two hundred; touch, mouse, keys, Back, a linked address |
| Both migrations | On a throwaway Postgres 16: same table as the schema file, visitors read and cannot write, bad values refused |
| Review (Opus) | 10 findings: 9 fixed, 1 kept on purpose (thin spines, in HISTORY). The fixes were not reviewed again |
| Not run | `ship-check`; other apps' pages in `check:layout`, though the opened-record card they share was changed |
