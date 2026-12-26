# Books plan

A library, a reading queue and, next, a reading diary.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/books/`.

## Next, in order

1. **BOO-F1**, add a book by ISBN.
2. **BOO-F2**, reading progress and dates. Statistics, Home's "last finished" and the year's summary read it.
3. **BOO-F3**, a rating and a takeaway.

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
| BOO-F12 | P2 | S | **Show less at once.** First: the book being read. The shelf shows spines alone, and a book's facts come when it is opened. Progress, rating and takeaway are asked for only once a book is started or finished | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |

| BOO-F10 | P2 | L | **The shelf**: books as real objects, seen by their spines, that turn to show the cover as you scroll and open into their own page. The owner asked for this look, 2026-12-26; see *How the shelf looks* | a spine colour taken from each cover; BOO-F2's page count gives the thickness |
| BOO-F11 | P3 | M | **Add books from a picture**: a screenshot or photo of covers gives a list to confirm one by one. Seen in Verso | words read on the device, then the book search; nothing is added unconfirmed |

## How the shelf looks

For BOO-F10. The Recipes cookbook wall (REC-F10) uses the same shelf, so build it to hold any book, and move it to shared
code when Recipes starts. The owner's references: [Stripe Press](https://stripe.press), seen 2026-12-26 at laptop and phone size,
and Verso by Elizabeth Ma ([video](https://youtu.be/_h4xPzU_dAQ)), a home-made reading library, from the owner's screenshots.

What to take from Verso, the main page:

- **A shelf across the page** on plain cream paper: spines side by side, of different heights and widths, a few leaning,
  with the sides and page tops showing. It runs off both edges and slides.
- **Each spine is made from its own cover**: a strip of the cover's picture, with the title and author set along it in
  different serif faces. No spine picture has to be found.
- **Pointing at a book** lifts it and shows a small card: cover, title, author, year and format. On a phone, a tap does it.
- **Above the shelf**: a large slanted title, the number of books, one search line, and a tab for each shelf.
- **Searching** leaves only the matching spines standing.
- **The same tab as covers**, in a plain grid with title and author, for browsing.

What to take from Stripe Press, for the one book opened:

- **The book being read** floats large and tilted, spine and page edges showing, over a quiet painted scene.
- **The rest** stand as a row of spines on plain paper with soft shadows. The nearest one rises above its neighbours.
- **Titles** run along the top in large serif letters: the chosen one upright, its neighbours slanted and fading out.
- **Small labels** in typewriter letters and square brackets, "[ FULL CATALOGUE ]". The site's Space Mono does this already.
- On a phone the same thing works with one book filling the screen.

How ours works:

- Spines stacked or standing, in the cover's own colours, with title and author set along them. Thickness follows the
  pages; a book with no page count gets a middling one.
- Scrolling turns the nearest book from spine to cover. A tap opens it: cover on one side, details on the other.
- The list stays, one tap away, for finding a book quickly. With reduced motion the shelf does not turn.
- Try plain CSS 3D first. A 3D library is a new dependency and slower on a phone, so only if CSS cannot do it.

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
- **For taste:** Stripe Press (the look), Literal.club, Hardcover, Oku.

## Where it lives

`src/features/books/`, on the shared collection system in `src/collections/`. Table:
`supabase/schemas/10_books.sql`.

## Not checked

- Fetching a description from the live Open Library, and any of it signed in on the live site.
- Books saved without a description before 2026-12-26 were not filled in.
