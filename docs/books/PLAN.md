# Books plan

A library, a reading queue and, next, a reading diary.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/books/`.

## Next, in order

1. **BOO-F1**, add a book by ISBN.
2. **BOO-F2**, reading progress and dates. Statistics, Home's "last finished" and the year's summary read it.
3. **BOO-F3**, a rating and a takeaway.

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| BOO-B1 | P3 | S | A book added from Open Library is saved without its description | `BookSearchDialog.tsx:62` |
| BOO-B2 | P3 | S | Adding a book by hand that is already there fails without saying why | table's unique key; name the reason |
| BOO-B3 | P3 | S | An uncategorised book opens with an empty Category | `books.tsx`, `fields` |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| BOO-F1 | P1 | S | **ISBN autofill.** Type or paste an ISBN, get title, author, cover, pages. Today an ISBN is searched as plain words and never stored | an `isbn` column; Open Library's `/isbn/{isbn}.json`, free, no key |
| BOO-F2 | P1 | M | **Reading progress.** Page now, pages in all, started and finished dates | `page_count`, `current_page`, `started_on`, `finished_on` |
| BOO-F3 | P1 | S | Rating and a three-line takeaway | two columns |
| BOO-F4 | P2 | M | Year in Books: books, pages, subjects, pace | BOO-F2 |
| BOO-F5 | P2 | S | Series and number in it, "book 3 of 5" | two columns |
| BOO-F6 | P2 | M | Quotes with a page number | a table |
| BOO-F7 | P3 | M | Given up, read again, and a Goodreads import | BOO-F2 |
| BOO-F9 | P3 | S | Magazines, typed in by hand; the book search does not find them | nothing |
| BOO-F8 | P3 | S | Scan the barcode with the phone's camera | BOO-F1 |

## Cleanups

| ID | Size | What |
|---|---|---|
| BOO-C1 | S | Columns nothing uses: `price`, `tags` |
| BOO-C2 | S | `bookKey` and `normalized` do nearly the same thing; the default category is not one of the choices |

## Decisions that bind

- Old books keep empty dates. Never fill a finish date with the day it was added.
- Find details fills only what is empty.

## Where it is going

- **Home** shows the book being read. **Thoughts** can cite a book. **Beliefs** can cite one privately.
- **For taste:** Literal.club, Hardcover, Oku.

## Where it lives

`src/features/books/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/10_books.sql`.
