# Recipes state

Updated 2027-01-01 · `claude/elegant-mccarthy-x2jil7` at `f94cca34` · [Plan](PLAN.md) · [History](HISTORY.md)

## Now

- Committed on `claude/elegant-mccarthy-x2jil7` at `f94cca34`. **Not published.**
- Migration `20270101120000_recipe_places_and_books.sql` is **not applied** to hosted. It adds the recipe columns (style, cooked on, tags, country, region or city) and the `recipe_books` and `recipe_book_entries` tables. Its own header says to apply it before publishing the site that reads these.
- Built, tested and pressed in Chromium at iPhone size with invented rows; not signed in, not on a real phone: the form's new fields (REC-F6, REC-F8), the map (REC-F9), the cookbook wall (REC-F10), and the card and opened-recipe changes.
- Next: REC-F12, the map's pins and country search.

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
