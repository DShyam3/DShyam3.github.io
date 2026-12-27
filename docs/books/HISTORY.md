# Books history

Closed decisions and why. Append only.

## 2026-12-26: the shelf

- **Plain CSS 3D.** Each book is a box of three faces. At rest it is flat, and only the turned one is a box, so two
  hundred books stay cheap. A 3D library would be a new dependency and slower on a phone, for the same picture.
- **Room is made for the turned book by a fixed amount.** Going from one book to the next then moves those two and
  nothing else, and with a mouse the pointer stays on the book it opened.
- **The pointer chooses with a mouse, the scroll with a finger.** Under one rule for both, the shelf would slide away
  from a still mouse. The point in reach runs from the first book to the last with the scroll, so neither end needs an
  empty half screen.
- **A spine is the cover's own left edge, stretched.** A page may draw any picture but may read the colours of few, so
  nothing is worked out from the cover. Each label brings its own ground, because the colour under it cannot be known.
- **Book lettering is serif, from the device's own faces, on books and on the title of the chosen one.** The owner's
  references have it. The page itself keeps Doto and Space Mono.

- **A thin spine is 28px wide, under the 44px for a touch.** Books all 44px thick would lose the look, and scrolling
  brings any book into reach, where it is wide. It is still over the 24px that packed grids are allowed.

## 2026-12-26: facts about a book

- **An ISBN is stored as thirteen digits**, whichever form was typed, so one edition is never held under two numbers.
- **Open Library is asked for an ISBN first, Google second.** Google without a key refused with its daily allowance at
  nought when it was tried, and Open Library needs no key.
- **The table does not refuse a finish before a start.** A book read once can be started again while it still holds its
  old finish date, until reading again has a place of its own (BOO-F7). The form refuses it for a finished book.
  Finishing it again puts the new day in place of the old one.

## 2026-12-27: covers and details overnight

- **The database decides what is empty, at the moment of writing.** The job sends what it found and `fill_book` locks the
  row and fills only what is still blank, so nothing typed while a book was being looked up can be written over.
- **Every fact comes from one edition**, the one whose cover the book already shows where there is one. A page count from
  one printing beside the ISBN of another would be wrong in a way nobody sees.
- **Open Library alone.** Google Books refuses callers without a key, and a key is one more secret for a second opinion.
- **A cover's copy belongs to one address.** A trigger drops the copy when the address changes, so the page never has to
  compare the two. The files themselves are cleared a day later, by the job.
- **A run is written down when it starts and when it ends**, in `job_runs`. One that stopped half way shows as failed.
  The table is for any job, so the live view (DEV-F8) can use it; the older jobs were left as they are.
