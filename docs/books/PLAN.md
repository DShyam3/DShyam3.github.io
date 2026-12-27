# Books plan

A library, a reading queue and, next, a reading diary.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/books/`.

## Next, in order

1. **BOO-F13**, covers and page counts filled in overnight.
2. **BOO-F3**, a rating and a takeaway.
3. **BOO-F4**, the year in books. It has dates to read as soon as books are finished in the app.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| BOO-F13 | P1 | M | **Covers fill in by themselves.** A nightly job, a few books at a time as Finance's logos do: finds a missing cover, page count, ISBN and blurb, and keeps a small copy of every cover in the site's own storage so the shelf draws at once. Asked for by the owner, 2026-12-27 | a server function, a bucket and a job; fills only what is empty, and only from a sure match of title and author. A book looked up and not found waits a month before it is asked again. Its run is recorded, so Dev can show it |
| BOO-F3 | P1 | S | Rating and a three-line takeaway, asked for only once a book is finished | two columns |
| BOO-F4 | P2 | M | Year in Books: books, pages, subjects, pace | finished dates, which only books finished from now on have |
| BOO-F5 | P2 | S | Series and number in it, "book 3 of 5" | two columns |
| BOO-F6 | P2 | M | Quotes with a page number | a table |
| BOO-F7 | P3 | M | Given up, read again, and a Goodreads import | nothing |
| BOO-F9 | P3 | S | Magazines, typed in by hand; the book search does not find them | nothing |
| BOO-F8 | P3 | S | Scan the barcode with the phone's camera | nothing: the search box already takes an ISBN |
| BOO-F11 | P3 | M | **Add books from a picture**: a screenshot or photo of covers gives a list to confirm one by one. Seen in Verso | words read on the device, then the book search; nothing is added unconfirmed |

## The shelf, for Recipes

The cookbook wall (REC-F10) uses the same shelf. `src/features/books/shelf/` knows nothing of Books: `Shelf` takes
an id, title, author, cover and page count for each, and says which was pressed. Move that folder to shared code when
Recipes starts. The owner's references are [Stripe Press](https://stripe.press) and Verso by Elizabeth Ma
([video](https://youtu.be/_h4xPzU_dAQ)). Left out of the first version: the neighbours' titles fading out beside the
chosen one, and a painted scene behind the book being read.

## Cleanups

| ID | Size | What |
|---|---|---|
| BOO-C1 | S | Columns nothing uses: `price`, `tags` |
| BOO-C3 | S | Home names the book added last, the Books page the one started last. With two being read they can differ |
| BOO-C2 | S | `bookKey` and `normalized` do nearly the same thing; the default category is not one of the choices |

## Decisions that bind

- Old books keep empty dates. Never fill a finish date with the day it was added.
- Find details fills only what is empty.
- Plain CSS for the shelf, no 3D library. The reasoning is in [HISTORY.md](HISTORY.md).

## Where it is going

- **Home** shows the book being read. **Thoughts** can cite a book. **Beliefs** can cite one privately.
- **For taste:** Stripe Press (the look), Literal.club, Hardcover, Oku.

## Where it lives

`src/features/books/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/10_books.sql`.

## Not checked

- Books saved without a description before 2026-12-26 were not filled in. The rest is in [STATE.md](STATE.md).
