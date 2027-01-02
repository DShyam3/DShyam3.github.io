# Recipes state

Updated 2027-01-01 · `claude/elegant-mccarthy-x2jil7` at `f94cca34` · [Plan](PLAN.md) · [History](HISTORY.md)

## Now

- The January batch is on `main` at `eee354bb` since 2027-01-01. Its [Pages run](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53133255683) passed.
- Migration `20270101120000_recipe_places_and_books.sql` is applied to hosted and verified. It adds the recipe columns (style, cooked on, tags, country, region or city) and the `recipe_books` and `recipe_book_entries` tables.
- Built, tested and pressed in Chromium at iPhone size with invented rows; not signed in, not on a real phone: the form's new fields (REC-F6, REC-F8), the map (REC-F9), the cookbook wall (REC-F10), and the card and opened-recipe changes.
- Built, not live: picture pins, grouping and the country search. Next: the rest of REC-F12.

## Checks

| Check | Date | Result |
|---|---|---|
| `npm run lint` on `f94cca34` | 2027-01-01 | 0 errors, 0 warnings |
| `npm run typecheck` | 2027-01-01 | passed |
| `npx vitest run` (whole site) | 2027-01-01 | 334 files, 5,389 tests passed |
| `check:layout` on `/recipes`, map and books | 2027-01-01 | 0 faults |

## Not checked

- Signed in: adding a place or a book, and choosing books for a recipe.
- The importer, deployed on 2026-12-26, against a real recipe page.
