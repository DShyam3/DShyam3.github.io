# What Books does

Books opens as a shelf. The book being read comes first, large and turned to
the reader, with its page and a bar for how much is read. Of several, the one
started last is shown, and a button counts the others and leads to them. Below
it the chosen books stand side by side by their spines. Each spine is made from
the left edge of its own cover and lettered with the title and the author's
last name; it is as thick as its page count says, or middling when that is not
known. A book with no cover, or one that no longer loads, is bound in plain
cloth with its title printed on it.

The book in reach turns to show its cover, with its title above the shelf: the
one under the pointer with a mouse, the nearest as the shelf is scrolled or the
one tapped with a finger, and the next one along with the arrow keys, Home and
End. Pressing a turned book opens it. With reduced motion nothing turns, and
pressing a spine opens the book. Searching and filtering leave only the
matching books standing. One button swaps the shelf for the list of covers, and
the choice is kept. An opened book shows the book on one side and its details on
the other, or above them on a phone; it has its own address, and Back closes it.

An opened book that is being read shows its page and the day it was started. An
admin types the page there, or presses Finished today, which files it under
Completed with that day's date. A book not started has a Start today button, or
Carry on reading when it was started before, which keeps that day. A finished book shows
the dates it has, and nothing when it has none. Only then can the admin give it one to five stars, where pressing the same star
again takes them away, and a takeaway of up to 500 characters. Both are optional, and visitors can see them. The page is asked for only while a book is being read, and a finish date only once it is
completed; all of them can be corrected in the editor, which refuses a page past
the end, a finish before the start, or a day still to come. Page numbers and
reading dates can be seen by visitors, like the rest of a book.

Every night a few books are looked up on Open Library, and what they are missing
is filled in: a cover, the number of pages, the ISBN and the blurb. Only a book
whose title and author match is used, and nothing already there is changed. A
book that is not found is asked for again after a month, or as soon as its title
or author is corrected. The same job keeps a copy of each cover in the site's own
storage. The shelf shows that copy, and the cover's old address when the copy
will not load. Changing or removing a cover lets go of its copy. Dev lists the
job with how many tasks it completed, and an admin can run it from there.
Identical catalogue requests share one answer during a run. Each book keeps
its own result. A failed lookup waits three days before another attempt.
[Dev](../dev/FEATURES.md) shows coverage for covers, page counts, ISBNs and descriptions.

Books stand newest first. They can also stand A to Z, by the author's last name,
or highest rated first, which is offered only when a book shown has a rating;
unrated books follow. The shelf and the list keep the same order, and the shelf
starts again at its first book when the order changes.

**Year in books** stands under the shelf and the list: books finished, pages, how
many days a typical book takes and pages a day while reading, then the books of
each month, their subjects and the books themselves, latest first, each opening
its book. Books with no page count are counted and said so. A book belongs to the
year it was finished, so one without a finish date is not in it. With more than
one year a list picks between them. Searching and filtering do not change it.
Visitors see it once one finished book has a date; until then the admin sees a
line saying how it starts.

Books have separate subject and reading-status filters. Reading status offers
Completed, Currently Reading, To Read and Wishlist; admins can set it when
adding a book or change it in the editor.

Subjects cover Philosophy & Spirituality, Psychology, Personal Growth &
Productivity, Business & Leadership, Money & Investing, Politics & Strategy,
Science & Technology, History & Biography, Fiction, Poetry & Folklore,
Art & Design, and Food & Cooking. Uncategorized includes books without a
recognised subject.

Add Books takes a title, an author or an ISBN of 10 or 13 digits, with or
without dashes. An ISBN finds that one edition, on Open Library first and Google
Books second, and says when one of its digits is wrong. Words search Google
Books, with Open Library as a fallback when Google returns no results or is unavailable. If Google limits
requests, searches in this tab go straight to Open Library for the suggested
wait or one minute if Google gives no usable wait time. Results show covers,
authors, publication years, page counts and available descriptions. Admins choose a subject and
reading status, then add a result with its available cover, description, page
count, ISBN and Amazon UK search link. A matching title and author, or the same
ISBN, is marked Added, and an
in-progress save cannot be submitted twice. An Open Library result's
description is fetched when the book is added; if it cannot be fetched, the
book is still added without one. Search failures show an error; Manual entry
remains available. Manual entry refuses a title and author already in the
library and says so; the match ignores case, accents and punctuation.

The wide book editor groups title, author, reading status and subject together.
Find details offers catalogue matches with cover previews; choosing a match
fills only missing artwork, description, page count, ISBN and purchase link. Existing details,
reading status and subject stay as entered. A book with no category opens showing
Uncategorized, and saving it keeps it uncategorised. Changes remain in the form
for review until Save Changes. Optional metadata fields remain editable by hand.
Book details offer Amazon UK and Waterstones searches by title and author;
these are search links, rather than verified edition or stock listings.
