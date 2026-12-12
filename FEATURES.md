# What this site does

A personal site that is also a set of working tools. Present tense only — if it
is written here, it is in the tree and reachable. What is *planned* lives in
`REHAUL_PLAN.md`; why a thing was built the way it was lives in
`REHAUL_HISTORY.md`.

Everything public is readable without an account. Finance is admin-gated end to
end, at the database rather than in the UI.

| Surface | What it is |
|---|---|
| Home | Identity, resume, CV |
| Collections | Ten curated lists, one system |
| Watchlist | TV and film tracking against TMDB |
| Travel | Countries and cities visited |
| News | New AI models, leaderboard, headlines, and what the owner's machines can run |
| Inventory | Gear, wardrobe, kitchen — plus EDC showcase |
| Finance | Private income, tax, spending and wealth dashboard |

---

## Workspace shell

Every page sits in one frame: the header, the page in a middle card, and the
footer. All apps and drop-in portable pages register in one canonical app suite
(`src/apps/`), which drives routing, the header identity, the sidebar, the
mobile App Switcher, the ⌘K palette, and route metadata. The frame gains parts
as the window grows.

On every page, the header keeps the owner identity (avatar, name, and role plus
expanding social links from 700px wide) on the left and returns to Home. On the
right, Home shows the site title and tagline, while any other app shows that
app's coloured icon badge (from 640px wide) alongside the page title and
subtitle; clicking the title opens sign-in. On a phone, below 768px, the header
and footer are each one row: the header keeps the avatar, the page title, a
search button, the App Switcher menu, and the theme toggle; social links sit
inside the menu panel below 700px.

From 768px wide, a collapsible left rail lists all available pages under one
flat `Apps` list (plus `Dev` for signed-in admins), with Display size (`Standard`
or `Larger`), Wide layout (`Auto` or `Centered` on ultrawide displays), and
Search buttons alongside an interactive dot-matrix sphere that opens Search on
click. The rail's own arrow collapses it into a compact icon-only strip, while
the header's grid button hides the sidebar completely into standalone focus mode
(both remembered in the browser), and any app URL accepts `?standalone=1` (or
`?standalone=0`) to open directly with the sidebar hidden (or shown). A search
bar sits above the footer. The theme toggle pairs custom 9×9 dot-matrix sun and moon
icons with a brass pull-cord dangling directly underneath — pulling down spins the icon
faster the farther you pull (gliding over the page on the top layer), and letting go (or
clicking) retracts the cord while the page crossfades and the spin settles upright onto
light or dark mode — header controls share
a morphing tooltip, notifications across sign-in, saves, and errors route
through one stacked toast tray, and shared dot-matrix labels, command-menu
counts, travel itinerary headings, and the footer clock use dot-matrix lettering
and digits; the travel counts on Home use the site's clear data typeface.

From 1280px wide and 600px tall, a selected record opens in an inspector column
to the right of the page. The column widens on large screens, so its details have
more room. Below that size it opens as a sheet over the page.

**Search** opens with ⌘K (Ctrl+K elsewhere) or any search button. It lists the
`Apps` with their coloured icons and provides quick actions to switch between
Light and Dark themes, switch between Standard and Larger reading sizes, and
show or hide the apps sidebar (standalone mode). From two characters it also
lists records, matched on the fields that each collection's own search box uses,
and only in collections the visitor can open. Photos and Beliefs have no search
box, so they are not searched. Picking a record opens its collection with the
search and filters set so the record is on screen. A filter that offers no
option for the record's category goes to All, so the record still shows. Search
reads stored rows only and answers no questions.

On the opening splash, ⌘K (Ctrl+K elsewhere) closes the splash at once and opens
the palette. Holding the keys does not toggle the palette on each key repeat.

In the palette, Tab stays within it and typing stays in the search field. Up
and Down move a highlight
through the apps and then the records, wrapping at either end. Enter opens
the highlighted result and Escape closes the palette. Closing the palette or the
inspector sheet returns focus to whatever opened it.

**Inspector.** A collection card's detail opens in the inspector rather than a
dialog. An admin sees the card's Edit and Delete actions there. Opening another
card, or another Watchlist title, replaces what the inspector shows. Escape, or
the close button, clears the selection. Below 1280px wide or 600px tall the
inspector opens as a swipe-to-dismiss bottom drawer over the page; resizing the
window across either limit with something selected moves it between the drawer
and the side column.

**Install.** The site has a home-screen icon on iOS. Its web manifest gives
installable icons at 192px and 512px, and a maskable 512px icon.

## Home

The name is set in dot-matrix text: Doto as a variable font, where the dots are
circles that fuse as weight increases, so the look is reached for with weight
rather than font-size. The bar above the Overview holds the Download CV button
and the Experience & CV tab; on a phone, where that bar has no room for the
button, Download CV sits under the introduction instead.

Experience and education appear as one timeline, newest first, roles and degrees
interleaved by start date. Entries fill two compact, content-sized columns from left to right when the
card is wide enough, and one column in narrower cards. Both are editable in place when signed in as admin,
skeleton-loaded otherwise. The CV is a PDF in public storage, served from one
fixed address that a new upload replaces; a file that is not a PDF is refused.
Admins also get Add experience, Add education and Upload CV buttons.

The Overview shows a 3D constellation of the sections, which can be dragged to
rotate and paused, with a button per section beneath it. Both name the sections
only; the counts are on the fact cards. Selecting a section shows its summary and
counts in the inspector. Finance is in the constellation for an admin only. It stops animating while it is scrolled out of view.

Fact cards each give one specific fact and open the section it comes from. They
show every country and territory visited, out of 250 (the ISO list plus Kosovo),
with the UN states visited out of 195 beneath it, then cities and the
continents with a UN state visited (opens the Travel map); a favourite film and
a favourite series (opens Watchlist Favourites); the
book being read now, or the last one finished; the current role (opens Experience
& CV); the latest project, when there are projects; and the inventory count. When
signed in as admin, the admin picks the film and the series from their favourites,
and can return either to the daily pick. Otherwise the favourite changes each day,
labelled as today's pick. A card with nothing to show is left out. On a phone the
cards are one swipeable row; from 640px they form a grid.

Three tabs switch the Home views: Overview, Experience & CV, and Biography &
Projects. The last holds the biography with its portrait and a panel that opens
Projects.

## Collections

Ten lists — projects, links, books, articles, inspirations, recipes, photos,
inventory, beliefs, thoughts — that share one card system, one filter model and one data
hook. A collection is defined end to end in a single file under
`src/collections/`, and `registry.ts` is the one place that answers "what does
this site list?" without opening the router.

Each collection has a title pill, item count and admin actions in the same
compact toolbar as the Watchlist Library. Categories use a dropdown with counts;
search fills the available space and has a clear button. Additional filters
open from Filters, and collections with multiple sort orders have a sort
dropdown. Search and filters appear where the collection supports them. Admins
can add, edit and remove items; Inventory’s EDC view keeps its Edit EDC action. Emptying
an optional field in the edit form removes its value.

Media cards show the category badge on the artwork, truncating rather than overlaying text. Admin edit and delete buttons sit in a row beneath the card text, shown on hover or focus with a mouse and always on touch.

Search and filter controls wrap into available space. Cards keep readable widths
as the number of columns changes.

A collection card's detail, and an EDC card's, opens in the workspace inspector
(see Workspace shell). The image sits above the details, no taller than 14rem,
and the details scroll within the inspector. Admins edit and delete a collection
record from its detail as well as from the card.

Links are organised into categories: All, Dev Setup, Websites, iPhone, iPad, Mac.
Link icons resolve at high resolution, displaying an Apple ecosystem mark for
generic Apple addresses when no custom icon is set. Link icons show whole, with
no outline; one whose copy has not been made yet sits on a white plate.

Each link's icon is shown from a copy the site keeps in its own storage, so it
does not break when the source moves. The copy has its background removed where
that can be done safely and sits on the theme rather than on a white square. A
one-colour mark is inverted to show on the theme it would vanish into, and a logo
that is its own coloured square sits on the stage rounded like an app icon. The
owner's browser makes these copies automatically while Links is open. A dead icon
is replaced from the link's own site where the site allows it, and the owner can
keep or remove an icon's background in the edit form. If a copy ever fails to
load, the original icon is shown instead.

Each saved link is checked once a day, at 04:40 UTC. A link is failing after three failed checks in a row. A check fails when the final address, after up to five redirects, answers with a status outside 2xx, or does not answer at all: the domain does not resolve, the connection fails or times out, there are too many redirects, the address is not a web address, or it points at a private network address. Responses of 401, 403, 429 and Cloudflare bot challenges count as working. Only the signed-in owner sees the results. While any link is failing, the Links toolbar shows "N links failing"; it opens a list of each failing link, the reason, and the day it began failing, and each row opens the link (a drawer on a phone, a popover elsewhere). If no link is failing but a link has not been checked for over two days, or the check has never run, the button reads "Link check stalled" and says so. A link whose address is edited starts again from zero. Visitors see none of this.

In the admin add and edit form for a link, the URL field comes first. Pasting a web address into it, or leaving it after typing one, reads that page's head tags and fills an empty Name and Description. A home page gives its declared site name; other pages give their title with the site name removed. The description comes from the page's Open Graph or meta description tag. A line under the URL field says what is happening: "Reading the page…", then "Filled in from the page.", "The page gives no name or description." or "Couldn't read that page. Fill in the name and description yourself." Text the owner typed is never overwritten. If the address changes, values the fill put in follow it. `mailto:` and other non-web links are not read, and an edit whose address is unchanged is not read again. The icon still fills from the address.

In the Recipes add and edit form, Source Link is the first field. Pasting a
recipe page's link fills in whichever of Title, Description, Image URL, Ingredients
and Instructions are still empty, read from the recipe data the page publishes
(schema.org Recipe JSON-LD). Ingredients come one per line as the page lists them;
steps are numbered; a recipe's section names, such as "For the pastry", are
unnumbered headings. A page with no recipe data fills only its title and
description. A line under the link field says what is happening: "Reading the
recipe…", then "Filled in from the page. Check it before saving.", "The page gives
no recipe details." or "Couldn't read that page. Fill in the recipe yourself."
Text the owner typed is never overwritten. "Whose recipe" is Mine or From a
source and sets the Personal or Reference label; an imported recipe is From a
source, and a recipe left unset is the owner's own.

A link field in an admin form takes only an `http`, `https` or `mailto` address, and the form refuses any other value. A saved address of another kind shows without a link. Images uploaded to a collection must be JPEG, PNG, GIF, WebP or HEIC files, judged by their contents rather than their name.

A stored image that stops loading shows the collection's placeholder tile, the
same as a record that never had one. An admin also sees "Image no longer loads.
Edit to replace it." on the card and in the detail. Watchlist posters and EDC
cards do not show this notice.

Beliefs is private: only the signed-in administrator can open the page or read
its entries. The database enforces this as well as the page. A visitor who opens
it is sent to Home. An admin who reloads on Beliefs stays there, because the page
waits for the session to load before it decides.

## Projects

Projects lists what has been built, what is being built and what is planned.
Each project has a status of Done, In progress or Planned, shown as a badge on
its card and used as the filter. A project can carry a summary, a link, an
image and a line of skills, which sit under its title. Search covers the title,
summary and skills. Opening a card shows the summary, and the title links out
when the project has a link.

## Thoughts

Thoughts holds written pieces, filtered by category, and one piece that is
something to use rather than read. **A year in hours** has its own page, opened
from a card marked Interactive that sits first on Thoughts while nothing is
being searched or filtered. It splits the year into needs and free time.
Needs are sleep / time in bed, personal care, eating, housework and errands,
caring for others, work and the commute. The working year sets working days a
week (weekends included), bank holidays, leave and time at work a day, which
counts lunch and breaks whether paid or not. The model uses a fixed 365-day year
of 52 whole weeks, so days off follow from the working week, whichever days they
fall on: 104 for five days, 156 for four. The card gives the working days a year
and the hours in a working week. Free time is what the needs leave; the visitor
chooses what goes in it (exercise as days a week then time each day in 15-minute
steps, learning and socialising) and the rest is still free. The page shows a
ring of the year in five slices (sleep, other needs, work, fitted in, still
free); needs, free time, fitted in and still free as four figures; an average
day as a 24-hour strip; a Your free time list giving each chosen activity and
what is still free as a share of the free time; and a table of every activity
by average day, average week and year, with needs and free time subtotals. A
line under the table explains that the averages spread the whole year, so work
reads below the working week: 34.8 hours against 40 when 34 days go to bank
holidays and leave. A Show in switch gives the ring, the figures, the free-time
list and the table in seconds, minutes, hours, days or weeks, so the year reads
as 31,536,000 seconds or 52.1 weeks. Entering more than a year holds brings a
warning with the excess. The page opens on Dhyan's own year: a 40-hour week on
site five days with a two-hour round trip, eight bank holidays, 26 days' leave,
7.5 hours in bed and an hour and a half of housework. A Start from switch
sets every slider to Dhyan's year or a UK starting point and marks whichever the
sliders match. The UK starting point uses eight hours at work a day (37.5
scheduled hours a week and a 30-minute unpaid lunch), eight bank holidays, 25
days' leave, 7.5 hours in bed, an hour each of personal care and eating, two and
a half hours of housework, five commuting days with a one-hour return journey,
and four hours of socialising a week. Caring, exercise and learning start at
zero. The exercise slider shows the NHS minimum of 150 minutes a week beside the
visitor's own total. Example controls offer on-site, hybrid and remote commuting
patterns, the NHS minimum as five 30-minute sessions, and three one-hour gym
sessions. Commuting excludes leave and bank holidays, pro-rated over the working
week, and can be no more days than are worked; the on-site example is every
working day. A disclaimer and expandable Sources and assumptions distinguish
published statistics from rounded planning assumptions, with source links and
dates. The page uses only what the visitor enters, reads nothing stored, and
keeps nothing.

## Books

Books have separate subject and reading-status filters. Reading status offers
Completed, Currently Reading, To Read and Wishlist; admins can set it when
adding a book or change it in the editor.

Subjects cover Philosophy & Spirituality, Psychology, Personal Growth &
Productivity, Business & Leadership, Money & Investing, Politics & Strategy,
Science & Technology, History & Biography, Fiction, Poetry & Folklore,
Art & Design, and Food & Cooking. Uncategorized includes books without a
recognised subject.

Add Books searches Google Books by title or author, with Open Library as a
fallback when Google returns no results or is unavailable. Results show covers,
authors, publication years and available descriptions. Admins choose a subject and
reading status, then add a result with its available cover, description and
Amazon UK search link. Matching title-and-author entries are marked Added, and an
in-progress save cannot be submitted twice. Search failures show an error;
Manual entry remains available.

The wide book editor groups title, author, reading status and subject together.
Find details offers catalogue matches with cover previews; choosing a match
fills only missing artwork, description and purchase link. Existing details,
reading status and subject stay as entered. Changes remain in the form for
review until Save Changes. Optional metadata fields remain editable by hand.
Book details offer Amazon UK and Waterstones searches by title and author;
these are search links, rather than verified edition or stock listings.

## Watchlist

TV and film tracking backed by TMDB, searchable by title through a server-side
proxy so the API key never reaches the browser.

Today, Library, Discover and Diary sit in one four-destination nav bar on every Watchlist page. Library includes a one-click sub-view strip for Active, Finished, Favourites and Franchises (preserving `/watchlist/library`, `/watchlist/finished`, `/watchlist/favourites` and `/watchlist/franchises`), and Diary switches between Diary, Year in Review and Stats (preserving `/watchlist/diary` and `/watchlist/facts`). Today opens with a deterministic `Watch Tonight` backlog picker that leads with an in-progress series to continue and fills up to three picks from your saved `To watch` backlog, filtered by available time (`Any length`, `≤ 60m`, `≤ 90m`, `≤ 2h`) while boosting titles on your active UK subscriptions, with `Another pick` rotation and 24-hour local `Not tonight` snoozing.

In Discover, the signed-in owner can click anywhere on the full-width search
bar above the suggestions to look up a film or series they have watched. Each
result offers `Seen it`, which asks when it was watched: just now, on release
(on each episode's air date for a series), date unknown, or a picked date. A
new title is added as watched; titles with a future release date cannot be
logged yet. Titles already in the library are dimmed and labelled `Already in
library` or `Already watched`, without a `Seen it` action; their watch dates
are managed from Library. The search follows the `All` / `Films` / `Series`
switch and uses
the same TMDB title lookup as Library. Both searches show results for the
latest query without leaving earlier results on screen. Library's separate Add
search saves titles as unwatched: released titles go to `To watch`, and future
releases to `Upcoming`.

The `For you` tab is one grid of recommendations and `Likely seen` titles, the well-known films and series the owner has probably watched already. Once your dismissals have loaded, up to four early matches appear while other sources are still loading, one per source. The full grid mixes three recommendations per `Likely seen` title when available, with up to four `Likely seen` titles at a time. Each tile keeps its place as the grid grows, and new tiles join at the end. Recommendations are drawn from your library: a title you loved (a favourite, or rated 9 or more) supplies up to six, a title you have seen supplies four, and a title only saved supplies two, so a long backlog cannot crowd out what you have watched. Saved titles not yet out follow the loved and seen ones, and the rest of the library comes after them, seen titles first. `Likely seen` includes titles that at least two of your watched titles point to, when TMDB counts 500 or more votes for a film or 200 or more for a series, and each such tile reads `Like N you’ve watched`. When you mark a title seen for the first time, or rate it 8 or more, its suggestions join the end of the grid straight away, up to twelve per visit, and tiles already on screen stay put; adding a title with `+` does not do this. Every tile has a `+` button to add it to the watchlist, a tick for `Seen it` (which asks when it was watched, then offers a rating) and an `x` for `Not interested`. A likely-seen tile also has an eye button, `Haven’t seen it`. `Skip these` skips every tile on screen. When franchise cards are shown, a subheading above the grid reads `Recommended & likely seen`.

For the signed-in owner, a `Rate what you’ve watched` button sits under that search and shows how many titles in the current `All` / `Films` / `Series` tab have no rating (`N titles unrated`, `N films unrated` or `N series unrated`); it is hidden until ratings have loaded and when nothing is left. It opens a dialog that asks about one title at a time, showing its poster, title, Film or Series, and its watched or last watched date, with the 0.5 to 10 score grid, `Skip` and `Done for now`. Keys 1 to 9 rate, 0 gives 10 and S skips. Titles are asked about in order of most recent watch, then undated titles by TMDB vote count, and skipped titles come last; films marked watched are asked about, and a series once it is `Completed`, `Caught up` or `Stopped watching`. Hidden titles are never asked about, and skips are remembered in that browser only.

**News, Library and Favourites navigation:**

- **News** — a single scrolling page with two tabs, `Following` (the default) and `Discover`, and an `All` / `Films` / `Series` switch that is remembered in the browser. `This week` and `This month` appear on `Following` only. `Following` opens with `Worth your attention`, which shows something out now first, then the pinned countdown title, then the next release; each card layers the title's backdrop behind a gradient with its poster, time, date and platform line, season-run line (`Weekly` or `All at once`, episode progress or count, and finale date for weekly series), plot overview on wider screens, and a separate `View details` button. Below it, a collapsible `Your week` bar previews the seven-day schedule (`WeekStrip` on wider screens, showing up to two thumbnails per day and `+N` overflow) and expands to the full calendar, followed by an auto-fit `OUT NOW` poster card grid, a `UPDATES` feed (one column on narrower screens, two columns on desktop), and `UPCOMING`. The pinned countdown has no card of its own: it is the featured title, or the first `Upcoming` card. `Discover` has two tabs, `Upcoming` (the default) and `For you`, picked with a switch on wider screens or a menu on phones and remembered in the browser. `Upcoming`, the franchise cards and `Likely seen` wait until your dismissals and `Not seen` answers have loaded, so an answered title never shows and then disappears. `Upcoming` puts upcoming franchise sequels and spin-offs with a future release date first (sorted soonest first and labelled `In your franchise` on the tile, with `In your franchise · <franchise name>` in the tooltip and details, drawing on both live-expanded franchises and a nightly server-side check of active film collections across the library, scoped to collections visible in the viewer's library), next future and undated announced films from directors and actors you rated 8 or higher or favourited (`Next from …` / `Upcoming with …`, including date-TBC announcements), followed by future films and series matched to your taste (filtered by your top positive genres, excluding avoided genres, with no six-month cap and including streaming releases as well as cinema), ordered by taste relevance first with sooner releases naturally prioritised (12 tiles, alternating films and series in the All view; the section keeps loading pages until the grid is full), grouped under `This month`, `Next month` and `Later` when they span more than one. `For you` opens with franchise cards under `From your franchises & collections`, which list started film collections, shared film universes such as the Marvel Cinematic Universe, and TV franchises built from titles in your library, each a show's connected spin-offs with its sibling series (`All` and `Series` only, never `Films`; excluding undated instalments not already in your library). The section checks every film collection in your library, most recently active first, until six franchises with something unanswered are on screen. A franchise counts when one of its titles is missing from the library, or, for the admin, in a franchise with a title already watched or in progress (a series marked Stopped watching does not count), when a released film in it is in the library but not yet watched, stopped or answered `Haven’t seen it`. Its collections come from a copy refreshed nightly, so checking them takes seconds even on a first visit; a collection added since the last refresh, or whose copy is more than two days old, is looked up directly, a batch at a time. The franchise cards and Franchises also read TV franchises and shared film universes from a copy refreshed nightly. For a signed-out visitor, the TV franchises come from that copy only while the library's TV shows match the list it was made from; the signed-in owner's spin-offs are always looked up live. Either list falls back to a live lookup when its copy is more than two days old. `Show more series & collections` adds the next six, and a line shows `N of M collections` checked while it walks. A failed batch is retried by that button. A collection TMDB no longer has gets no card. A universe is one card listing its films in release order; a collection that the universe lists in full is shown inside it, and a collection with films outside the universe keeps its own card. Cards are in a responsive multi-column grid. The most recently active come first, by the last time you added, watched, unwatched or re-dated a title in them, or changed its Library visibility; release dates don’t count. Cards with no such activity follow, newest-added first, with films and series taking turns (a film first). For visitors, a card counts only titles visible in the library, so a hidden or stopped title is not shown as in the library. Each card lists its titles in release order, with `N of M watched`, followed by `· K not in library` only when titles are missing, `Next up`, clickable posters and titles to open library details or a TMDB preview for missing instalments, and per-instalment `Add to library`, `Seen it` with the date menu, or `Not interested`. For the admin, a released film already in the library but not yet watched offers `Seen it`, which marks it watched, and, in a franchise with a title already watched or in progress, `Haven’t seen it`, which stops it being asked about while it stays in the library. Below the cards, `Likely seen` titles share the `For you` grid with suggestions: released titles you have probably seen but not logged, taking turns between well-known films directed by, or starring, the people behind the films you have watched most (up to two directors and two actors a week, rotating through the top twelve of each, a film needs 1,000 TMDB votes, and each tile says `By` or `With` whom), titles that at least two of your watched titles point to (500 or more TMDB votes for a film, 200 for a series), and widely watched titles. Widely watched means TMDB's thousand most-voted films and series: the top pages, whose starting point moves on each week, take turns with the pages below them. It also covers your strongest language other than English, when that is at least 3% of your taste profile after what you turned down, so `Not interested` on a language's titles can switch it off. Only its titles with 100 or more TMDB votes count, and they show as `Widely watched · Hindi`, for example. The language is settled when the grid first loads, not with each answer. On the `Series` tab only the last two apply. The `Films` and `Series` filters each load only their own widely watched titles. The browser keeps TMDB result pages for up to 24 hours. Reloading restores completed pages, applies your current answers and library, and fetches missing pages as needed. `Likely seen` tiles also offer `Haven’t seen it`, which stops a title being asked about there without hiding it anywhere else. `Skip these` skips every tile on screen at once, including while `Show more suggestions` is loading. Suggestions exclude instalments, titles already shown as `Likely seen`, titles you already have or favourited, titles marked `Not interested`, and titles skipped in the last 90 days. Each source title contributes the suggestions that best fit your taste, best first: up to six from a title you loved, four from one you have seen, and two from one only saved. Your taste is worked out from your library, separately for films and for series, by genre, decade and original language, when the first suggestions load, and stays with those suggestions until they are next fetched. A watched or part-watched title counts as one watch and a save counts as a tenth. A rating replaces that weight, with 8 to 8.5 worth three watches and 9 or above worth four. A favourite adds four watches of weight unless you rate it below 6, which always counts against it. Stopping an unrated title counts against its genres. A bulk skip carries a tenth of the weight of `Not interested`. Both count against the title's genres, language and decade too, unless the title is in your library or favourites: an answer on a tile keeps the title's genres, language and year, and one on a franchise instalment its year. A title from this year or later does not count against its decade, since `Upcoming` shows only those. What you turn down is weighed as a share of all you turn down against a share of all you like, so a genre counts against you only when it is more than twice as much of what you turn down as of what you like, and a handful of answers barely moves anything. Discover fetches matches while your answers load and applies your answers before showing them. A visitor's profile leaves out hidden and stopped titles. The `For you` ⓘ names it, for example `films lean to Comedy, Action, Adventure · 2010s · English, away from Drama`. After the first batch, Discover checks up to two more batches automatically if it has fewer than twelve recommendations. `Show more suggestions` keeps looking. Most suggestions are built from four kinds of title that take turns: ones you scored 8 or higher, favourites newest first, titles you recently watched, and started series with something still to watch or kept up with as it airs. Higher scores and more recent watches come first in their respective lists, with franchise membership breaking ties. Saved titles not out yet follow, soonest first ("Because you're waiting for X"), then the rest of the library, seen titles first. The strongest 24 rotate weekly, and each batch takes turns between four source titles; once those run out, suggestions continue with TMDB's most-voted titles. Some tiles are wildcards: well-loved titles from a genre outside the ones you usually watch, labelled `Wildcard · <Genre>` in the accent colour, with the details explaining why they are there. There is at most one wildcard for every five other suggestions on screen, so no more than about one tile in six. A wildcard already on screen keeps its place when another tile is answered, and answering one counts in your taste like any other tile. Suggestions use the same poster cards and grid as the Library, with aligned title, subtitle, `Like X` reason and action rows. `Not interested` is on every tile and on every missing instalment, and hides that title across Discover. `Skip these` keeps those titles out of `Upcoming` and the `For you` grid for 90 days, but not out of the franchise cards. Skipping a title already marked `Not interested` leaves it `Not interested`; skipping it again restarts the 90 days. Each answer records which section it came from and when. Answers are remembered in the browser, and for the admin they are saved across devices. The Discover footer includes a `Recent answers (N)` dialog (newest first, filterable by `All`, `Haven't seen`, `Skipped`, and `Not interested`, with timestamps and 1-tap `Revert` per title), alongside the footer tooltip and `Reset Discover answers…` confirmation that shows the breakdown across `Not interested`, skipped and `Haven’t seen it` answers, asks first, and then clears them all. Non-franchise `Upcoming` titles and `Likely seen`'s widely watched pool are ordered by your taste profile (genres and language for `Upcoming`; genres, decade and language for `Likely seen`), `Likely seen`'s watched-film directors and actors are weighted by your personal ratings and favourites, and `For you` suggestions get a small boost to films sharing a director or lead from your highly rated (8+) or favourited films. For the admin, tiles also offer `Add to watchlist` and `Seen it`. `Seen it` asks when it was watched, with the same menu as Mark as watched: `Just now`, `On release date` (for a series, on each episode's air date), `Date unknown`, or `Pick a date`. It adds a title as already watched: a film as watched, a series with every aired episode watched. A picked date cannot be earlier than the title's release (or a season's first air date) or later than today; for a series, an episode that aired after the picked day takes its own air date. A fully watched ended or cancelled series goes to `Finished`; a running series goes to `Up to date`, or to `Upcoming` when its next episode or season has a date. After `Seen it` on a Discover tile (under `For you`), the tile stays in its place and asks for the rating: `Watched — rate it?` for a film, `Seen it — rate the show?` for a series, with `Skip` and `Rate` (0.5 to 10, in halves). Rating or skipping lets the tile go and the next one takes its place, with its neighbours closing up around it; it asks only once your ratings have loaded, and not for a title that already has a rating, and switching between `All`, `Films` and `Series` lets a waiting tile go. `Seen it` from a tile's details closes the details and asks on the tile. Both add actions preserve the fetched director, creator and cast details. Tapping a poster opens its details with the poster, season count, genres, streaming platform, series status, full suggestion reason, synopsis, director/creator and lead cast credits, film runtime, trailer and the same actions. Titles on Stopped watching or Hidden leave News; Paused titles stay. A watched film leaves Out Now and Updates. Discover's own TMDB requests are paced so that your adds, `Seen it` and searches are not starved; a rate-limited request waits and tries again rather than leaving its section empty.
- **Library** — a searchable grid of every title, sorted onto shelves by status: `Watching`, `To watch`, `Upcoming`, `Up to date`, `Finished`, then, separately, `Stopped watching` and `Hidden`. Each title sits on one shelf. `Watching` holds a series part-way through a season (a watched episode and an aired one still to watch) and a series you are keeping up with as it airs (every aired episode of a season you have started watched, and its next episode due within two weeks), even if you skipped earlier seasons. `To watch` holds released titles not started, and a started series between seasons: a season finished with the next one out, or only some seasons ticked. Its pill names where you pick up, such as `S5 next`. Films go straight from `To watch` to `Finished`. `Upcoming` holds titles not out yet, and a series you are up to date on whose return has a date (a new season, or an episode more than two weeks away), soonest first: nothing to watch until then. `Up to date` holds a running series with every aired episode watched and no next date known; once its return has a date it moves to `Upcoming`, and when a new season premieres it moves to `To watch` (`S5 next`), while a next episode due within two weeks puts it on `Watching`. `Finished` holds watched films and ended series watched to the end. An `All` / `Films` / `Series` switch, remembered in the browser, applies to every shelf and its count. Search covers the whole library from any shelf. Favouriting from a card's menu is a single tap that adds or removes the favourite.
A series' details pick a season from short chips (`Specials`, `S1`, `S2`, …) that mark a watched season with a tick and a part-watched one with its count, such as `S4 5/10`; each is announced in full, such as "S4, Season 4, 5 of 10 watched".
A series can be paused from its details (Paused, out of Your Week): it keeps its shelf, and its card carries a Paused label. Films cannot be paused.
Mark as watched for a film, and Mark Season N as Complete for a season, ask when: just now, on the release date (offered only once released), date unknown, or a picked day that is not earlier than the release (or a season's first air date) and not in the future. A single episode tick is recorded as now, and an episode not yet aired gets no date.
- **Favourites** (`/watchlist/favourites`) — a dedicated tab listing the titles you have favourited, with the `All` / `Films` / `Series` switch remembered in the browser, title search (`Search favourites…`) that expands matching language groups, and the automatic category filter alongside its existing groups. Every known language has its own collapsible section, including languages with one title; `Language unknown` holds titles without saved language details. Signed-in admins can add titles via an `Add to Favourites` TMDB search dialog and run `Refresh favourite details` (showing progress while syncing).
- **Finished** (`/watchlist/finished`) — a dedicated tab between Favourites and Diary holding watched films and ended series watched to the end, grouped by language (`LanguageGroupedSections`). Shares the remembered `All` / `Films` / `Series` switch, title search (`Search finished…`), the Filters popover (Platform, automatic Category, Genre and Series status), and sort choices (`Title: A–Z` by default, `Latest releases`, `Your rating` for signed-in admins, and `Recently watched`). Finished is no longer in the Library shelf dropdown, while Library cross-shelf search still includes finished titles.
- **Personal Ratings** — tap-to-rate picker from `0.5` to `10` in `0.5` steps, with `Clear rating`, on movies, TV shows, seasons, and watched episodes. A season can be rated once at least one of its episodes is watched, and an episode only once it is watched. After watching, the app may ask `Watched — rate it?`, `Finished — rate the show?` or `Finished season N — rate it?`, each with `Skip` for that visit. Season pages show an independent episode average, `Episode average: X/10 · Y of Z rated`. Visitors see the owner's rating read-only, beside the IMDb, Rotten Tomatoes, Metacritic and TMDB scores where they are known; only the signed-in owner can set a rating. Watched titles still unrated are queued in News → Discover (`Rate what you’ve watched`).
- **Your Week** — part of News, showing today's plans and days with plans or
  suggested releases. Expand calendar offers week and month views with previous,
  next and current-period controls. Weekly TV plans place one unwatched episode
  on each saved weekday, never before its known release; unfinished episodes
  carry into the current week. Plans end when the known episodes run out.
  Caught-up shows keep their saved weekday dormant for later announced seasons.
  Unknown episode dates are marked TBC without inventing an endless repeat.
  One-off plans appear on their saved date. Dated season premieres and films
  already in the library appear as suggestions until an admin adds them through
  Smart scheduling. Cards open title details; admins can manage saved plans.
  Suggested releases have a Decline action in the agenda and expanded calendar.
  Declined releases stay hidden in this browser across reloads, including when
  their release date changes; another season remains a separate suggestion.
  Restore declined suggestions brings them all back. These choices do not sync
  across devices, and a failed save displays an error.
  Each release is a separate block in the agenda, with its captions and actions
  under its card. A suggested release shows a poster thumbnail and says "Out
  today" or "Not out yet" rather than repeating its day's date; a planned
  episode shows its release date. In a narrow column a card's title takes its
  own line under the poster. In the compact column each day reads as one label,
  such as "Wed 11 Nov", with "Today" at its end.
  Month view uses a seven-column grid on wider screens and an agenda on narrow
  screens. The calendar header and controls stay visible while its body scrolls.
  The former Schedule view opens News.

Library has a compact shelf picker, search field, Filters popover and text-only
sort choices. While searching, the shelf dropdown displays `All shelves (N)` with live match counts per shelf; picking a shelf narrows the search to that shelf without clearing the search query. `/watchlist/library?category=favourites` redirects to `/watchlist/favourites`, and `?category=finished` or `?category=watched` redirect to `/watchlist/finished`. Old category links still open the matching shelf: `?category=tv-shows` and `?category=movies` open To watch filtered to Series or Films, and `currently-watching` opens Watching. Sync opens a popover whose history list scrolls independently. On a phone, the Add and Sync buttons show only their icons, and the search field drops below the shelf picker. Library details for an admin hold a history and rating panel first: the personal rating, Mark as watched for films, a Favourite toggle, and Library visibility (In library, Hidden or Stopped watching). In the details inspector, the top badge row also includes a `Shelf: <shelf>` pill (when different from the status pill) and a `Favourite` heart pill. Schedule, Resync and Delete follow.

In a TV show's details, the signed-in owner can set its series status to Returning series, In production, Ended or Canceled. The chosen status stays through syncs that repeat TMDB's last reported status. If TMDB reports a different status, the new TMDB status takes over.

Library filters include automatic categories for Anime, Cartoon, K-Drama (TV), Action, Sci-Fi and Documentary. A title can match several: its card shows the first, and its details list them all. The categories follow TMDB genre IDs, original language and origin country through reusable rules; the film/series switch and watch-status shelves stay separate. Favourites has the same automatic category filter alongside its existing groups. New additions save these TMDB facts, and the nightly sync fills them for older titles. A title without enough origin data is left out of origin-based categories until those facts arrive.

Each shelf says what it holds under its count. Search looks on every shelf and groups its results under the shelf each title is on. Signed-out visitors do not see the Hidden and Stopped watching shelves, and search leaves those titles out for them. A visitor who follows a link to either shelf lands on Watching, with filters and search cleared.

The sort picker offers different choices on each shelf. Watching and To watch offer Title A–Z, Latest releases, and Quickest to finish for series or Shortest first for films. Finished opens on Title: A–Z (since Diary handles chronological watch order) and also offers Latest releases, Your rating (signed-in owner only), and Recently watched. Stopped watching offers Title and Your rating. Upcoming runs by air date, soonest first, with no sort picker. Up to date offers Title A–Z and Latest releases. A sort choice that a shelf no longer offers, such as Your rating after signing out, falls back to the shelf's first order. Quickest to finish ranks shows by the runtime of every aired episode not
yet watched, across all regular seasons; watched seasons and episodes count for
nothing. A show with a season still airing, one with some episodes out and more
dated, cannot be finished yet, so it is not ranked by the episodes out so far;
it reads "S4 still airing". A season that has not started yet does not count.
Episodes TMDB has not dated yet are not known. Specials and episodes that have
not aired yet are left out. An episode with no stored runtime counts as the
show's median episode runtime, and a total that includes one is marked "~".
While a time order is picked, each card's line under the title shows what it is
ranked by, such as "8 eps · 6h 40m" or "6 eps · ~5h 10m". A show with nothing
aired left reads "Up to date", and one with nothing aired at all reads "Not
aired yet". Shows sort in this order: those with a known time, quickest first;
then those with no runtime to go on, fewest episodes first; then those still
airing; then those with nothing left to watch. Films under Shortest first sort
by runtime and show it on the card. On Watching, Latest releases
orders by each show's latest season date. While a title's detail is open the
order holds still, and it catches up when the detail closes.

Library uses compact poster cards with aligned title, subtitle, platform and
status rows. News release rows place text beside small posters, or below them in narrow columns. Both keep
scheduling actions separate from title details. Titles show up to two lines;
the full title is available in the tooltip, accessible label and details. A title on Upcoming with a known date shows a countdown in its status pill: "S1E8 in 3d" for an episode, "S3 in 2d" for a season premiere, "Out in 33d" for a film. A series you are keeping up with as it airs shows the same countdown to its next episode, such as "S4E6 in 1d". A series between seasons shows where you pick up instead, such as "S5 next", with no countdown. The card's tooltip and the details dialog give the same date in full.
News details support scheduling and episode watched-state controls for admins.

Marking an episode or season watched or unwatched moves the title to the
shelf that matches the saved progress. While its details are open the card
stays where it was, so the details stay open; the grid catches up when they
close. Watched marks change only after the save succeeds. If a save
fails, an error toast appears and the existing watched marks stay unchanged.

Details open in the side inspector, or a sheet on narrower or shorter screens:
the poster and information (including the regular season count and total regular episode count for series in the
subtitle line, and series production status alongside the streaming platform and
personal watch status in the top badge row) sit above the season picker and its
episodes, and the panel scrolls as one. It opens on the first regular season not fully watched, or the last season once all are. Completing a season shows the "Finished season N — rate it?" prompt if unrated, then automatically advances to the next unwatched regular season once rated or skipped (or immediately if already rated). Delete asks for confirmation.

The detail view holds its size while it loads: the synopsis sits in a fixed four-line box with `Read more` and `Show less`, and the synopsis and credits show placeholders until they arrive. On a desktop the docked pop-up opens near the top at a steady height, and on a phone the sheet has a fixed height.

**Both views:**

- Once the library is on screen, one background read fetches every title's synopsis, credits, trailer, backdrop, episode titles and scores. The browser keeps them, so most detail views open with no request.
- Direct provider watch links across all ten tracked UK platforms (`Netflix`, `Prime Video`, `Disney+`, `Apple TV+`, `BBC iPlayer`, `ITVX`, `NOW`, `Paramount+`, `Channel 4`, and `Crunchyroll`): prefers verified per-title deep links stored in `watch_links` (sourced from TMDB `homepage` and Wikidata streaming identifiers in the nightly sync) and falls back to provider search URLs (or service home for Disney+/Channel 4), shown on cards and directly on the clickable platform logo in the title inspector hero
- Owner-only streaming subscriptions (`Services` popover in the Library toolbar): toggling your active subscriptions and free UK TV services promotes subscribed platforms on multi-platform titles, displays titles only on unsubscribed services as `Watch online` paired with a muted provider logo, and unlocks `My subscriptions` and `Watch online (incl. unsubscribed)` platform filters in Library and Finished. Signed-out visitors see raw platform badges only
- Streaming platform recognition with logos (including `NOW`, `Paramount+`, `Channel 4`, and `Crunchyroll`), storing all matched UK platforms per title on add and nightly sync
- Status, episode, season and platform refreshed from TMDB on a daily
  server-side schedule, so the data is current whether or not anyone has the
  page open — and on demand from the page itself
- Trailers: a title's details have one trailer button. For a show it plays the
  selected season's trailer — at first the season you are on, then whichever
  season you pick — or the show's when that season has none of its own, and
  for specials. With neither, there is no button. The trailer plays in a
  dialog in YouTube's privacy-enhanced player, which loads only once the
  button is pressed, with a link to open it on YouTube. The sync picks each
  trailer, English or without a language, trailers before teasers, official
  first, newest first; a title added by hand has its trailer at once
- Credits: a title's details show who made it ("Directed by" for a film,
  "Created by" for a series) and "Starring" with three lead actors — a film's
  top-billed cast, a series' actors in the most episodes across all seasons.
  Over three directors or creators read "and N more". A title added by hand
  has its credits at once; the rest of the library fills from TMDB over the
  nightly sync, a few hundred titles a night, and a title's Resync refreshes
  its credits. A title TMDB lists no one for shows neither line
- Scores: a film's or series' details (and TMDB previews for titles outside
  the library) show score chips with each source's logo for the
  owner's rating (`My score`), IMDb rating and vote count, Rotten Tomatoes
  Tomatometer (fresh tomato or rotten splat), Metacritic score, and TMDB rating
  and vote count. IMDb and Metacritic come from OMDb through
  the nightly sync, which refreshes a few hundred titles a night, oldest first;
  a part OMDb does not have is left out, and nothing shows until the sync has
  reached the title. Rotten Tomatoes and Metacritic are often missing for
  series and for older or foreign films. The TMDB score is stored on the title
  when added and refreshed from TMDB by the nightly sync alongside IMDb, Rotten
  Tomatoes and Metacritic (falling back to the live TMDB record when not yet
  stored). When a series' details open, each episode row shows compact IMDb and TMDB score chips where known (plus `My score` for visitors), the season header shows IMDb and TMDB episode-average chips labelled `avg` (beside the season's `My score` for visitors), and an optional `Hide spoilers` toggle (remembered in the browser) masks unwatched episode titles past your next episode and hides unwatched heatmap scores until revealed.
- Score links: the hero of a title's details shows each source's logo (IMDb, Rotten Tomatoes as a fresh tomato or rotten splat, Metacritic, TMDB) beside its score and compact vote counts (IMDb and TMDB), plus the UK age certificate (BBFC, falling back to US) and tagline, straight on the backdrop with no chip behind it, and each score opens that source in a new tab. Rate, Favourite and the status and shelf labels sit on the backdrop the same way. Below the controls, a compact facts strip surfaces origin language and country, network or studio, film budget and box office, clickable writers and composers, UK rent/buy providers, a collection/franchise link, and an expandable full cast list with character names; watched episode rows also show their watched date.
- Rotten Tomatoes scores: the Tomatometer comes from Wikidata, refreshed nightly, with OMDb as a fallback; a source that has no score never clears one already stored.

**Offline and addresses:**

- The Watchlist works offline. A service worker keeps the site's shell and all Watchlist code. The library, schedule, news, diary, viewing orders, title details and ratings are kept in the browser for 30 days, so it reopens with no connection.
- Marking episodes, seasons or films watched, and setting a personal rating, with no connection, are kept on the device (`Saved on this device`) and sent when the connection returns. A watch marked `now` keeps the time it was marked. Other edits say they need a connection. The owner's controls still show after an offline reload.
- An open title is in the address (`?title=movie-12`). Back, or a phone's back swipe, closes it, and a reload or a shared link reopens it when the page shows that title's card. The Library's shelf, type, search, filters and sort are in the address too. Coming Back to the Library returns to the same shelf and scroll position.

**Sync:**

Watchlist sync runs server-side every night in three parts, ten minutes apart
from 06:00 UTC, each covering a third of the library, and checks every active
film collection on TMDB for newly dated upcoming sequels so Discover's Coming
soon catches them across the whole library; the sync-history panel
labels each part and flags a part that logged nothing as missed. The sync never removes a season or episode you have watched or rated, even when TMDB no longer lists it. Manual
full-library syncs are limited to one per 10 minutes; syncing a single title is
limited to 20 per minute. Bank transaction syncs are limited to one per 15
minutes. Sync buttons on the Watchlist,
Dashboard and Bank Accounts pages (and the Bank Sync Status panel) show a live
countdown ("Sync in 12m 05s") during the cooldown window and are disabled until
the next sync is allowed.

**Diary and Year in review** (`/watchlist/diary`, public):

- **Diary** opens in a poster-filled **Month Calendar** view (7-column month grid on desktop with mini posters and `+N` overflow per watched day; compact month agenda on mobile) with a **Calendar / List** toggle and a collapsible 12-month year overview heatmap (tap a month or active day to jump there). Selecting a day focuses that day's entries, collapsing a show's episodes watched on one day to a range such as "S2 E1–E4" with runtime totals and admin date editing. Watches with no date are counted but not listed.
- **Year in review** opens with a watch-time hero bento tile (with film vs series split), supporting count tiles, highlight cards for busiest day and longest streak, an interactive 12-month rhythm chart with peak-month callout, a poster-led Top Shows shelf, poster-thumbnail Top Rated Films and Seasons cards, and Genres / Where they stream now breakdowns. Only dated watches count. Scores are shown to visitors read-only.

**Franchises** (`/watchlist/franchises`): featuring a sticky Watchlist toolbar with category pills/select (`All`, `Film Series`, `TV & Spin-offs`, `Viewing Orders`, and `Library Franchises` when present, each with counts), search with clear button, completion status filter (`All status`, `In progress`, `Completed`, `Not started`), and sort toggle (`Largest`, `Most watched`, `A–Z`). An overview `MetricTile` strip (`Franchises tracked`, `In progress`, `Completed`, `Entries watched`), `Expand all` / `Collapse all` button, and cards showing kind badges (`Viewing Order`, `Film Universe`, `Film Series`, `TV Universe`, `Library Franchise`), completion/percentage badges, a progress bar, an `Up next` callout with release year, poster strip with `+N` overflow badge, smooth disclosure, and an inline `All (N)` / `Remaining (M)` entry filter inside expanded franchises with 4+ entries and both watched and remaining titles. Connected TV series and spin-offs discovered from the TV library and TMDB film collections found in the library are listed in release order and can be saved as a viewing order. For the admin, a released film in the library but not yet watched offers `Seen it` with the date menu.

**Cool facts** (`/watchlist/facts`): an overview bento with one large `Total watch time` tile (hours in a dot-matrix figure, equivalent days of screen time, and a `Films` / `Series` split bar with hours and %) beside four tiles: `Films watched` (hours and average runtime), `Series started` (hours of episodes), `Series finished` (% of series started), and `Episodes watched` (average per series). Two record cards, `Most binged series` (episodes and hours) and `Longest film watched` (runtime, year and minutes), show the poster first over a faded poster backdrop. `HIGHEST RATED WATCHED` switches between `My score`, `IMDb`, `TMDB`, `RT` and `Metacritic` to show your top five watched titles for each rating source. `PEOPLE & COLLABORATORS` has `Cast`, `Directors` and `Creators` leaderboards, filtered by name or title (`Name or title…`) and by an `All roles` / `Cast` / `Directors` / `Creators` switch. Rank 1 in each board is a spotlight with a large photo, title count, poster fan and titles; ranks 2 and up are compact rows with a bar relative to rank 1. The top 5 show, and `Show all` expands the board. Selecting a person opens their library titles and TMDB filmography. `TASTE, PLATFORMS & ERAS` shows `Top genres` and `Top platforms` bar lists, and `Release decades` as one chronological column chart with the peak decade highlighted.

In a film's or show's Library details, the owner can keep its main Franchise and add or remove up to 20 Other franchises. A title can therefore appear in several Library Franchise cards, such as both `Star Wars Trilogy` and `Star Wars`; films and series can share a card. Each card appears once two visible library titles carry its name. Franchise and Other franchises open a searchable list of the library's names; typing a new name offers `Add “name”`. Picking saves at once, and a name already on the title is refused in any letter case. The groups are separate: adding a title to one does not add it to another automatically. An admin's Franchise picker on a series with no Franchise of its own names the Wikidata spin-off group it sits in (Gen V shows `The Boys Universe`), and picking another franchise moves it out of that group. An admin's Franchise picker on a film with no Franchise of its own names the shared universe it belongs to, such as the Marvel Cinematic Universe, or else its TMDB collection, such as `A Haunted House Collection`, and says where the name comes from. Picking another franchise adds it alongside that name, and the film stays on its collection or universe card; a film with its own Franchise notes `Also in` its collection or universe. Universe names are offered in the picker, collection names are not.

**Import history** (admin, from the Diary header) reads Letterboxd CSV exports (diary, watched and ratings; watchlist and likes are skipped, and only "Watched Date" is a watch date) and Trakt JSON. Each title is matched to the library and to TMDB, paced to the proxy's limit. A review list comes before anything is saved: library matches are ticked, new titles are not, unsure matches can be picked, a Trakt rating with no watch is unticked, and titles not found or failed lookups are listed. Saving adds the ticked titles and writes their watches and ratings. An earlier watch date already stored is kept, and an existing rating is never overwritten. Matching reads the saved library, and the import stops with an error, matching nothing, if that library cannot be read.

## Travel

Countries and cities visited, rendered as maps by continent and by city, with
membership and region groupings.

**Map appearance** switches the globe and flat map between 9 distinct surface styles: Classic, Topographic, Ocean floor, Satellite mosaic, Street map, Night lights, Tactical recon, Military staff, and Tabletop realms. The menu previews each look with a hex swatch and remembers the choice in this browser. Classic is the default and adapts to the site theme — rendering 19th-century antique ochre/amber parchment engraving with an antique teal-parchment ocean in light mode, and a Prussian-blue cyanotype blueprint with chalk-white drafting ink in dark mode. Topographic uses NASA/GEBCO elevation bands at world scale, switching to AWS Terrarium Digital Elevation Model tiles decoded into the exact 8-band hypsometric palette at fine zoom. Ocean floor renders Earth drained of water using AWS Terrarium Digital Elevation Model tiles (`z=2..15`) decoded from −10,000 m trenches to +6,000 m peaks with per-pixel 3D hillshading across both the seabed (via a dedicated WebGL2 ocean-mesh pass composited behind land hexes and borders on 3D globe and 2D projections) and land relief, highlighting trenches, abyssal plains, mid-ocean ridges, seamounts, and continental shelves with a five-step Trench-to-Peaks colour key. Satellite mosaic uses NASA Blue Marble imagery, switching to Esri World Imagery tiles at fine zoom with per-fragment blending so deep zooms resolve crisp fields, roads, and towns. Street map renders OpenStreetMap / CARTO Voyager tiles. Night lights streams NASA VIIRS Black Marble city lights at regional zooms and glows with sodium-gold road filaments at street level. Tactical recon applies a deep ultraviolet/phosphor-green command console grade streaming inverted OpenTopoMap contours with CRT scanlines and thermal FLIR blooms. Military staff renders enhanced OpenTopoMap contours with NATO APP-6 markers. Tabletop realms quantizes satellite and biome data into painted board-game biomes with beveled hex grooves and golden capital crests. Colour-coded surface modes display a compact colour-scale legend pill beneath the appearance menu. All tile modes stream Web Mercator tiles dynamically into an expanded 6x6 (1536x1536) WebGL2 texture atlas with latitude-corrected longitude foreshortening, symmetric centering, a 256-tile LRU cache, and parent-zoom fallback.

In every look, individual hexes mark visited cities. An outline follows each visited country’s borders and coastlines, leaving its interior visible. Country outlines are gold in Classic and orange in the geographic looks. In the geographic looks a visited city is solid orange at world scale. When its hex grows large enough, an orange outline reveals the terrain inside. The legend in the top left identifies both marks and shows the visited-city count. The place name above the map stays on one line as the pointer moves.

On screens 640px wide and up, the flat map has a projection menu on its label. The choices are Equal Earth (the default), Winkel Tripel, Robinson and Mercator, and each shows a line on what it keeps and what it gives up. The choice is remembered in the browser. Mercator is cut at 84°N and 60°S, so Antarctica and anything reaching past those latitudes is left off the flat map. Switching keeps the same place in the middle of the view. Hovering and clicking pick the hex under the pointer in every projection. The globe is the same whichever is chosen. On a phone the menu is not shown, and the flat map is drawn in the remembered choice.

At 1024px wide and 600px tall, the map sits beside the country list, which scrolls on its own. On a screen 2200px wide and 600px tall or taller, unless the wide layout is set to centred, the list keeps a fixed width and the map fills the rest of the row. Narrower or shorter, the map sits above the list in one scroll. Stacked, the city list's header scrolls with the list. Each country row keeps its UN marker and city count in fixed columns, so they line up down the list whether or not a row has either.

Stacked, on a phone or a short window, each continent folds to one row showing its flags, and opens on tap. On a phone the flat map fills the height of its box and drags sideways. While the map is not zoomed in, a vertical swipe over it scrolls the page. Country borders are drawn clearly at every zoom. A selected city is shown as its dot in green, at the size it would have anyway; a place too small for a dot of its own, such as Gibraltar, lights its grid square's dot instead.

The page has three tabs. Places shows the visited map, the country list, and an optional Routes overlay. Clicking the visited counter (`24/250`, styled seamlessly with no underline) opens a World flags dialog showing all 250 ISO 3166-1 countries and territories with their flags in full colour, ISO codes, and capital cities — visited places highlighted with a brass frame and inline check beside the ISO code (leaving every flag unobstructed, and clickable to jump to that country on the map), with search across country name, capital, or ISO code and an `All` / `Visited` / `Unvisited` filter. A `Capitals` toggle above the map marks all 245 world capitals as violet H3 hexes (with a matching legend swatch and zoomed-in city labels) across both the 3D globe and 2D flat maps. Search matches every country and territory by name or code, marks each result "✓ Visited" or "Not visited", and opens that country's details when chosen. A search with no match says the visited map is unchanged.

**Routes overlay** draws great-circle arcs (or actual recorded GPS/ADS-B waypoints when attached) and H3 hex-mapped airport or stop markers directly over both the 3D globe and all 2D flat-map projections (with antimeridian splitting on flat maps and spherical elevation for flights). Airports and future transport hubs use distinct mode-coded hex colours (with matching legend swatches) and collision-avoided IATA code pills, snapping to the active H3 hex grid at every zoom tier (120 km down to 1 km) so nearby hubs merge at world scale and separate as you zoom in, with translucent fills at street level so runways remain visible. Signed-in owners can attach a Flightradar24/FlightAware KML, GPX, or track CSV to any journey from its detail inspector (parsed and simplified locally in the browser) so both static routes and Replay follow the exact path flown or sailed. A Routes toggle above the map reveals completed journeys, with a period filter (All time, Decade, Year), a transport-mode filter when more than one mode is recorded, and a Replay button that animates journeys in chronological order with aircraft-type silhouettes (and MarineTraffic-style ship / rail / road icons), an optional Follow camera, and `1× / 2×` speed control while updating the readout live. Hovering an airport hex highlights its connected routes; flight lines never block hovering countries or cities underneath. Airport coordinates load lazily from a built-in OurAirports table.

**Wrapped** summarises completed journeys for All time, any Decade, or any Year (plus a mode filter when multiple modes exist). Its bento overview shows total distance (with Earth circumferences and Moon percentage), total journeys and unique routes, time aloft (clearly marked estimated when computed from great-circle distance), airports and countries touched, newly unlocked airports and countries for that period, a monthly or yearly rhythm chart with peak callout, longest and shortest legs, latitude extremes, on-time and delay stats when recorded, and top routes, airports, airlines and aircraft leaderboards. A Play Wrapped button opens a keyboard- and tap-navigable slide deck with a final summary card. Signed-in owners can publish or unpublish all completed flights in one click.

Choosing a country turns the 3D globe to it and zooms in, or pans and zooms the flat map, and the view holds there while the country stays selected. Opening a city's journal turns closer to that city and shows its dot in green. Countries and cities too small for a dot on the map are still turned to and marked the same way, and going back zooms out. After about twelve seconds untouched with nothing selected, the globe slowly starts turning again where WebGL2 is available, gently easing its tilt to the equator and zooming out smoothly back to the 1.0× whole-world view.

The globe and flat map draw their cells and borders with WebGL2, so drag, zoom, spin and the morph between the two are run on the graphics card. Where WebGL2 is missing, or the browser drops the graphics context, they draw with canvas 2D instead, and that fallback does not idle-spin. The map redraws only while something is moving (a drag or its momentum, a zoom or focus ease, the morph, the idle spin), and it stops while it is scrolled off screen. Hovering or clicking picks the exact hex under the pointer; over the sea, a small island within about 8 px is picked too.

In Classic on the WebGL2 path the sea has its own colour, a soft blue (navy in the dark theme), and every land hex sits on a solid ground colour (cream, or warm grey in the dark theme), so land and water read apart and the sea never shows through the land. On the globe the sea is a disc, lighter towards the middle; on the flat map it fills the projection's own outline. The two cross-fade as the map turns between globe and flat.

With WebGL2, Auto follows the zoom on the globe and flat map through hexes spaced about 120, 45, 17, 6, 2 and 1 km apart, down to 350 m (Res 9) and 130 m (Res 10) synthesized on demand in the browser. Each visible patch gains detail when its finer hexes are large enough to read. Satellite mosaic streams Esri World Imagery up to Web Mercator z=19 (30 cm HD in metro and airport areas) and Street map streams up to z=18, preferring cached child tiles on zoom-out so sharp views never flash blurry. When you jump straight to 6 km in Topographic or Satellite mosaic, the regional terrain stays visible while the finer imagery loads. You can keep navigating or change the appearance mid-load. City marks, country outlines and terrain follow the displayed resolution as the map zooms in and out. Reduced motion makes zoom and view changes immediate and disables idle rotation. The Canvas fallback keeps the 120 km hexes.

On screens 640px wide and up, − and + zoom about the middle of the map. The hex-size readout opens a menu with Auto and the four sizes. Choosing a finer size zooms in far enough to see it. Zooming back out still allows coarser hexes, returning to 120 km at the whole-world view. The readout distinguishes the requested size from the one on screen. The browser remembers the choice. The size picker needs WebGL2.

Over the globe, a padlock button in the same bar holds the globe still for two minutes: it stops the slow idle spin and the drift back to level, then lets go by itself, or sooner on a second press. A live-location button requests browser geolocation, centers the 3D globe or 2D flat map on the user's coordinates without forcing a zoom jump, and highlights the exact H3 hexagon at the current resolution tier across all map appearances with a glowing sky-blue outline and fill, "You" legend swatch, and "You are here" hover readout. Once hexes are about 6 px across or more, the hex under the pointer is outlined, so a name on hover plainly belongs to that hex.

Hovering highlights only the hex under the pointer. Its label lists any visited cities there, including coastal cities matched to nearby land in their country. Otherwise the label gives its largest town and state or province, a nearby town in the same country, or the region and country. GeoNames town and region labels load on demand for the visible hex size. The map credits GeoNames beside the legend.

For the owner, a country's details also show the flights flown and planned through its airports, its three most used airports with their counts (and how many others), and the first and latest flight dates. Cancelled flights are not counted. Airports are matched to countries from a built-in list that includes closed airports, such as Berlin Tegel. Only a flight's airport codes are matched; a place typed by hand is never read as an airport.

Trips & memories lists published trips for visitors, each with its dates, status, notes, city stays, linked memories and unassigned itinerary items. Search covers trips, cities and memories. The unassigned list folds to one line giving its flight count and first and last year; opening it shows rows grouped by year, oldest first, and typing a search opens it. A trip's itinerary uses the same one-line rows. Choosing an item opens its details in the side panel, or a sheet on a phone: departure and arrival with date, time and zone (or "local time" where the zone is unknown), from and to with the airport's country where it is known, the trip, status and notes. The owner also sees visibility and source, and assigns, edits or deletes the item there.

The owner adds, edits and deletes trips (title, dates, planned, completed or cancelled, notes, published or private), city visits, memories, favourites and photos. Choosing a city opens its city journal in the side panel, with Overview, Visits, Favourites and Photos tabs. Its visit count includes only confirmed visits: transit and planned visits are left out, and so are visits on planned or cancelled trips. A city marked visited before any dates were recorded, with no counted visit, reads "Visited · dates not recorded".

Photos are JPEG, PNG or WebP, up to 20 MB. Each is resized to at most 2,400 px on its longest side, saved as a JPEG, and uploaded with its metadata stripped. A city has one cover photo. Photos stay private until their memory is published.

The owner imports itinerary from a Flighty CSV, a structured itinerary CSV or an .ics calendar file (up to 5 MB and 2,000 rows). Flighty imports capture airline, flight number, aircraft type, cabin class, owner-only seat, and arrival delay alongside scheduled local times, while never importing reservation codes, passenger details or source notes. The review lists rows in date order, and the owner chooses which to save and sets each one's status, or marks every selected row completed at once. Everything is saved private, and flight records create no city visits. On a re-import, rows already saved and unchanged are hidden: the summary counts them, a button shows them, and any already-saved flights missing newly supported metadata can be updated in place without overwriting status, trip links or notes. The status chosen at review is kept and is not read as a change; a journey newly cancelled at its source is, and is labelled as cancelled at source.

Backup & restore is owner-only. A complete archive holds the resized photos (up to 60 MB); a metadata-only export lists photo paths without image files. Both cover up to 10,000 records. Restore adds the records with their publication settings and refuses any record whose ID already exists.

Visitors receive only published trips, visits, memories and itinerary items. Completed flights may be published by the owner; planned and cancelled flights stay private at the database level, and seat numbers and source identifiers are never sent to visitors.

## News

AI models, benchmark scores and headlines, at `/news`. The page sits in the
apps group after Travel. It has four sections, in this order.

**New models** lists models added to OpenRouter in the last 30 days. Each row
shows the name, author, when it was listed, a licence chip (Closed, or Open
source or Open weights with its licence), size for open-weight models (total
parameters, and active parameters for mixture-of-experts models), context
window, input and output price per million tokens, and the LMArena score when
the model is on the leaderboard, or "Not rated yet". Eight show at first;
"Show more models" reveals the rest.

**Headlines** shows the newest AI headlines from nine feeds: OpenAI, Google AI,
Google DeepMind, Hugging Face, Mistral AI, Simon Willison's blog, The Verge (AI),
Ars Technica (AI) and MIT Technology Review (AI). Each has its source, relative
time and a two-line summary, and opens the article in a new tab. Twelve show at
first, up to 60 with "Show more headlines". The info button lists the sources.

**Leaderboard** compares models across four public benchmarks: LMArena Text (style-controlled), LMArena Code (WebDev), LMArena Vision (style-controlled), and the Epoch Capabilities Index (ECI, a composite of 57 objective benchmarks under CC BY 4.0). Overview shows all four scores side by side per model with clickable column sorting and OpenRouter pricing; switching to Text, Code, Vision or ECI shows that benchmark's rank, score with its 95% interval, vote count (for LMArena boards), and OpenRouter price. All, Open and Closed filter the list; 15 rows show at a time.

**Run it yourself** works out what the owner's own computers can run. Each
computer in Inventory whose specs list RAM is one machine. For each it shows the
memory available at full speed, the slower system RAM beside it, and the largest
dense model that runs at 4-bit at full speed. Below is a table of open-weight
models with their size (total and active), the memory needed at 4-bit and 8-bit,
and for each machine a verdict: Runs well (20 tokens a second or more), Usable
(5 or more), Too slow, Fits (it fits, but the machine's memory speed is not
known, so there is no speed estimate), or Won't fit. A model that spills into
system RAM is called Too slow whenever the RAM alone would hold it under 5
tokens a second. A row also gives the precision, whether it
spills into system RAM, and an estimated tokens a second. "Runs on mine" is the
default; "All open models" removes the filter. The info button explains the
estimate: weights at the chosen precision, plus 10% and 1 GB for context, with
speed taken as 60% of memory bandwidth divided by the weights read per token.
The figures are estimates, not measurements.

Headlines, models and scores are refreshed on a schedule by a server job, from
public sources that need no key. A model's size and licence come from its
Hugging Face model card; where that card cannot be read, the row shows neither.

## Inventory and EDC

Inventory opens on EDC: selected everyday-carry items from the inventory,
grouped by category, including Tech, Jewellery and Toiletries. The showcase is
read-only and shows all selected items without an Owned, Wishlist or All filter.
Wishlist items never appear in the EDC view or its category filter, even when
flagged for EDC. Other inventory categories retain their ownership filters.
Every EDC card is the same height, with a square picture frame and room for a two-line name.

Admins use Edit EDC to search owned inventory items and filter by category,
then add or remove items from EDC. A wishlist item still flagged for EDC is
listed as "Wishlist · not shown in EDC" with Remove only, and leaves the list
once removed. Each selection saves automatically. The editor wraps long item
names and brands on narrow screens and keeps focused controls fully visible.
The item edit form refuses Include in Everyday Carry (EDC) set to Yes on a
wishlist item, with the message "Wishlist items cannot be in your EDC".

Each product picture, on the cards, in the details and in the EDC showcase, is
shown from a copy the site keeps in its own storage, so it does not break when
the shop moves or removes the original. The copy has its studio background
removed and is trimmed, so the product sits on the theme with a soft shadow. A
shot that cannot be cut out safely, such as a white product on white or one with
a large opening, is shown whole on a plate of its own background colour, dimmed
in the dark theme. Photos with busy or coloured backgrounds are left as they are.
While the owner has Inventory open, their browser copies any picture that has no
copy yet, a couple at a time, with a "Cleaning images · N left" line in the
toolbar. A picture that no longer loads is replaced with the one the item's own
product page shows, where the shop allows the page to be read. The edit form
offers "Keep original background" or "Remove background" for a saved picture.
If a copy ever fails to load, the card shows the original picture instead.

---

## Admin sign-in

`/auth` signs in the site's one administrator with a password. Once that account
has a verified authenticator app, the password is followed by a code step: the
six digits from the app. The code field takes digits only, so a pasted code with a
space is read as its six digits. Verify Code stays off until six are entered. A
wrong code is refused and the field clears. Cancel signs the password session out,
and a reload keeps the code step. Until an authenticator is set up, the password
alone signs in.

When signed in as the administrator, `/auth` shows a two-factor panel. It says
whether an authenticator is on. When it is off, Set up two-factor shows a QR code
and a manual key; a six-digit code from the app confirms it, and Cancel backs out.
When it is on, the panel says so and points to the Supabase dashboard for removal.

With a verified authenticator, the database gives admin rights only to a session
that has passed the code step. Finance and every admin write depend on those
rights, so a password alone reaches neither.

## Private API status

The private `/dev` page shows what each external API is doing now: OK, slow, near
its limit, some errors, rate limited, timing out, failing, or no calls yet. Status
is judged from each API's latest burst of calls, not from a fixed time window, so
an API that is called once a week still reads by its last calls. Each API shows its
last call and its last problem (when, the result and the endpoint), its request
timeout, and its limit. TMDB's limit shows the calls used this minute and when the
window resets.

A History button, on the page or on one API, opens calls over the last 1h, 24h, 7d
or 30d, bucketed into 5 minutes for 1h, hours for 24h and days for 7d and 30d, and
split into OK, rate limited and error. Overview also lists the busiest endpoints,
and Call log lists recorded calls. The API and range filters apply to Overview and
Call log. The This tab view lists the latest 30 calls this browser tab made, with no
filter.

Every external call the site makes is counted. The page has cards for Book
Catalogues, Streaming Availability (RapidAPI), News sources (LMArena, OpenRouter,
Hugging Face, Epoch AI and the RSS feeds), Saved links and images, and Images and
map tiles. The last card covers what the browser loads from other hosts (posters,
flags, covers, map tiles and analytics), counted by hostname. Cross-origin image
loads show counts and timings, not failures.

Overview's 7d and 30d windows read per-day totals, which are kept without an end,
so they reach back as far as the totals do. Those windows cover whole London
calendar days, so they can run up to a day past 7 or 30 days. The 1h and 24h
windows, and Call log, read individual calls, which are kept for 30 days, plus each
API's newest 50.

---

## Finance

Admin-only. Five routed surfaces, seventeen sections — each one linkable, each
one a real URL with a working back button.

Finance opens with its money hidden. The Show figures / Hide figures button in its
toolbar paints over every £ amount in text, charts, dialogs and toasts, the
animated headline figure on each surface included. Labels, dates, percentages,
rates and hours stay readable as text; every number field blurs until you click
into it. Showing lasts for the browser tab, through reloads, and a
freshly opened tab starts hidden again. Values stay in the page for screen readers and hover
tooltips, so this is a screen-privacy aid, not a lock. Browsers without support show
figures and no button.

Home, Spending, Plan, Wealth and Income each lead with one headline figure. Switching between them rolls that figure from its previous value to the new one.

### Home

A standing summary that compares like-for-like calendar month-to-date windows:
actual received, spent, net, and the biggest category movement. Every figure is
computed from ledger rows. In-app alerts surface what needs attention: debt
charging 10% APR or more while cash sits above the emergency fund target (with
an estimate of annual interest on spare cash that could cover it), and credit
card utilisation above 30% of known limits (naming the most-used card). A
bureau whose most recent credit score is dated in one of the two calendar
months before the current one is named in `Credit scores not logged this month`
from the start of each calendar month until a score dated this month or later
is logged for it, with a `Log scores` link to Wealth, Accounts. The alert
clears on its own once that score is logged; there is nothing to dismiss. A
bureau whose latest score is older than that is treated as no longer used and
stays quiet until a newer score is logged for it.

The surface and section navigation wraps as space narrows. Wide budget and
membership tables scroll horizontally within their panels.

### Spending

Transactions, budget, recurrings and transfers. From 1024px wide, the Transactions list and the selected transaction's details sit side by side, with the details pinned in their own scrolling pane. Narrower, the list scrolls with the page, and a transaction's details open in a bottom sheet when it is tapped, opened with Enter or Space (including Enter after moving the highlight with J or K), or followed from a link on Home. Moving the highlight alone never opens the sheet. Escape or the sheet's close button closes it and returns focus to the row. Budgets build from preset groups
rather than a blank form. Budget items and recurring bills can have an optional provider name (up to 60 characters), shown after the item name — for example, "Phone · O2". Logos come from a fixed list of public
brands and chains found in the ledger, looked up once through a server-side cache; people,
transfers and independent shops get a coloured monogram instead, and their names are never
sent to the logo service. Confirmed transfers are left out of spending and income everywhere figures are shown: Home, Budget history and Cash Flow. Transaction lists still show them.

Recurring payments are suggested from repeated spending at the same merchant and account in imported bank records, without an AI key. Weekly, monthly and quarterly patterns need at least three payment dates; annual patterns need two. Suggestions show their payment history and latest amount, and flag older patterns as possibly stopped. Review each suggestion to confirm whether it is active and when you last paid, or dismiss it as not recurring. The confirmed payment date stays separate from the latest payment seen in bank records. You can add bills manually, edit them, and restore inactive or dismissed entries. A payment dismissed as not recurring stays out of suggestions until you choose to show it as a suggestion again. Only active bills contribute to recurring totals. Adding, editing, deleting or marking a recurring bill paid leaves bank balances unchanged.

Paid is decided per period: a month, quarter or year, labelled by the bill's due date. A bill shows Paid only when a recorded payment covers the current period, so a bill ticked before any payment date was recorded shows Unpaid until it is ticked again. Marking a monthly, quarterly or annual bill paid records the period the payment covers, so a late payment for last month does not mark this month paid. A tick never covers the next period. Marking the bill unpaid returns that period to unpaid. Weekly bills count as paid for a payment made in the last seven days, today included.

From seven days before a bill's next due date, a bill that is paid for the current period shows a "Paid 1 Nov early" button in its row, in both Due this month and Future / Scheduled. It records today's payment against that next period. Marking the bill unpaid then hands back only that early payment, so the current period stays Paid.

Editing a bill keeps the period its payment covers. Changing the due day or month keeps that period, including an early payment, and keeps the bill's tick. Correcting the last-paid date works out the covered period again from the corrected date, and Paid is decided again from it. Changing the frequency never stretches a payment over a longer period, and never brings back a payment that was marked unpaid.

The Recurrings section has a calendar of bills: a month grid from the current month to eleven months ahead. Days with bills are marked, and selecting one filters the list below to that day. Each bill shows one of four statuses, written out as well as marked: Paid, when that period is confirmed paid; Seen in bank, when a matching bank payment settles it, counted from up to a week before its due date (three days for a weekly bill); Not confirmed, for a past date with neither; or Due. Bills settled by a matching bank payment count as paid in Recurrings totals and overdue alerts automatically, without requiring a manual tick. The summary reads the scheduled total and the amount still to pay, labelled as a forecast. Bills that cannot be placed on a date are named beneath the calendar.

A quick failure loading finance profiles is retried automatically twice; if it still fails, or the database does not answer within 15 seconds, a persistent error offers “Try again”. A finance section that fails to display, or takes more than 15 seconds to load, offers “Reload page”, and its message says whether it could not load or ran into a problem. If Finance itself fails, its error is a plain full-screen message: “Finance could not load.” after a failed download, or “Finance ran into a problem.” after a display error, with “Try again” and “Back to home”. Opening /finance again retries on its own. “Try again” first waits for any save still being sent, showing the loader, so Finance reopens with that save included. Both full-screen errors, Finance's and the page's, move focus to their heading when they appear.

When a data collection fails to load, saves are refused with a "Not saved" message instead of overwriting stored data. If a table fails to load after a profile switch, on the first load, or after a load that failed part-way, it shows empty rather than the previous profile's rows, and a notice at the top of Finance names what did not load (for example "Not loaded for Demo: bank accounts.") with a "Try again" button that reads everything again. If nothing the profile owns loads, the notice says its finance data did not load and the figures stay hidden until it does. Budget categories and items, and goals and their contributions, count as one. Tax rates and other shared reference data are named only if they have never loaded since sign-in. A failed refresh of the same profile keeps its own last-loaded rows, and empty states for those tables say the data did not load rather than that there is none. A profile's reset to defaults clears settings and holidays for the current profile, plus the shared reference tables (tax configurations, recurring templates, credit bureaus, holiday defaults, and budget presets); accounts, transactions, budget, bills and goals are not affected. Reset asks for confirmation before proceeding.

Marking, categorising or editing a transaction or bank account saves only the rows you changed and only the columns you edited, scoped by profile. Deleting a transaction or account removes just that one by id, not a collection. This ensures that rows added by a bank sync — which writes in parallel — are never removed by a save from a tab loaded before the sync ran. Goals, goal contributions, memberships, debts, credit scores and leave save only the rows and columns you changed. When another device loads an older page and edits it, your rows are not deleted or reverted. A bank sync keeps review marks and any category you set on an existing transaction.

High-confidence transfers between the owner's own accounts — credit card repayments, exact pairs where the bank or description names a transfer or the counterparty account, and single-leg movements to unambiguous investment/savings platforms (such as Trading 212, Kraken, Vanguard and Moneybox, including the "Trading TwoOneTwo" and "Payward" spellings), and, on the owner's own profile, single-leg payments to or from the owner by full name, by surname and initial when only a number or one of the owner's banks follows, or to one of the owner's accounts by its name ("To Boosted account") — are auto-linked at read time and excluded from spending and income automatically, with a collapsible audit list ("own money moving (auto)") and 1-click Undo. A third party paying the owner, a relative sharing the surname, and a different title ("Mrs D …") stay counted. Ambiguous pairs whose rows are not already excluded, cross-currency FX transfer candidates (within ±5% and two days), and remaining one-sided transfers appear in Transactions for review, and each can be confirmed, dismissed, or restored. Refund candidates (a merchant inflow within 60 days up to the original purchase amount) can be matched in one click to net out spending without mutating raw bank rows. Settled bank-synced and statement-imported rows are trusted by default; the Transactions progress bar and Home alerts track uncategorised exceptions rather than every settled row.

Bank-synced transfers are labelled "Transfers" rather than a spending category, and a category you change on a synced transaction stays changed after the next sync.

A transaction added by hand is dated the day chosen in its date picker, read in the browser's local time, and "today" is the current local day.

The page loads the complete transaction ledger, however large, and displays 100 at a time with "Show 100 more"; search, filters and bulk selection cover every matching transaction, and a transaction opened from Home is always shown. "Select all on page" is a label as well as a checkbox, so tapping its text toggles the page's selection. Transfer links, transfer dismissals, one-sided transfers, transfers between profiles, payslips and their bank matches, net-worth history, goal contributions, investment activity and debt balance records also load in full, however many there are.

The Transactions toolbar wraps onto further lines when its card is narrow, rather than squeezing its buttons below their labels; the search box sits beside the buttons when there is room and above them when not. Import, Add and Export are named for screen readers ("Import a statement", "Add a transaction", "Export as CSV"), so they are announced on a phone, where the Import and Add text is hidden.

Home's transaction list shows the same merchant mark as the Transactions tab: a logo
where one is known, otherwise a coloured monogram. The list links to the Transactions
tab: clicking a row's name opens that transaction with the row selected and scrolled
into view. The list's
"Transactions" heading opens the tab, carrying Home's current view: pending-only
unless "View All" is on, plus the chosen account. Both views share the same data
and filter logic; the navigation is read once and cleared.

Category rules, local ML, Transaction fixes and Merchant Dossiers:
- The View filter in Transactions offers "Needs attention" and "Uncategorised only" to triage uncategorised exceptions. Transfers, whether linked by the owner or auto-linked, do not count as uncategorised in the Transactions progress bar or either filter.
- Known public brands show a budget group as their category: Food & Drink, Shopping, Transportation, Travel, Entertainment, Subscriptions, Home, Self Care or Other. Supermarket forecourts file as Transportation. A brand's bank, mobile, money, betting or venue arm (Tesco Bank, O2 Academy) stays uncategorised, as does a brand named by an everyday word when other words follow it (Apple Tree Cafe, Three Horseshoes). People, employers, banks and brokers are never filed from the brand list. Transactions still labelled with the old "Wants" or "Needs" buckets count as uncategorised, and their row label reads "Uncategorised".
- A shown category is saved to the transaction only once the owner edits it or marks the row reviewed, and marking it reviewed keeps the category on screen. Category rules take precedence over the brand list, and a category the owner chose is never overridden.
- Every category picker (the inspector, the bulk Category menu, Add transaction and the Rules dialog) lists each budget group, then its items, then Income, Business Expense and Other.
- A "By merchant" button beside the uncategorised count opens "Categorise by merchant". It lists up to 40 merchant groups of uncategorised rows, largest first, grouped by their first two words after bank wording such as "CARD PAYMENT TO" or "THE", skipping order and terminal references ("AMAZON.CO.UK*AB1CD2" groups as "amazon"). Each group shows its payment count, total, an example bank description, and, when the rule would change more rows than the group, how many rows it changes in all. Money in is labelled and can be filed as Income. A line states what share of uncategorised spending the listed merchants hold. Choosing a category and File saves a spend-only or income-only category rule.
- Category rules keep their direction, account and amount limits after a reload. A rule saved from the merchant dialog also matches bank text with reference numbers between its words (SUBWAY 44424-0 LEE).
- Transactions inspector pane provides an inline Category Rule helper ("Always for this merchant") showing live row impact before saving, plus a "View merchant history" link opening a lifetime Merchant Dossier (net spend, visit count, average basket, refunds, monthly spend chart, and full transaction history across all accounts).
- A "Rules" dialog in the Transactions toolbar manages profile-scoped composable merchant category rules with pattern matching, optional direction (spending/income) and min/max £ bounds, target category, optional merchant rename, live match counts, and impact preview.
- An in-browser personal classifier learns locally from the profile's rows that carry a real category (zero external APIs). It guesses only from the merchant's own agreeing rows in the same direction, or from words that mean the same category across several different merchants ("parking", "bar", "petrol"). Towns that end the text of merchants of different kinds, payment wrappers such as PayPal, and order references are not evidence, and a brand's bank, cash machine or betting arm is never guessed. Two agreeing rows of the merchant's own, or a word four merchants share, fill uncategorised rows at read time without overriding manual edits or rules; thinner evidence is offered as a Transaction fix; with none, or evidence pointing two ways, it does not guess.
- A 1-click "Transaction fixes" card on Home and Transactions surfaces refund matches (with full dates including year, excluding generic bank transfer descriptions) and bank-vs-history category disagreements with single-row or batch Dismiss / Fix actions persisted per profile.
- A Subscription Radar at the top of Recurrings stitches recurring payments across all accounts by canonical merchant (preserving history across switched cards), showing active count, monthly/annual burn, lifetime spend, cancelled subscriptions, 2020–now timeline bars, price-creep deltas, and 14-day renewal badges.
- A 1-click "Budget suggestions" (Rebalance) card on Home and Budget detects sustained 3-month category drift, shows a 6-month trend comparison chart and net monthly delta, and updates category budgets in one click.
- A deterministic Insights card on Home surfaces duplicate same-day charges, recent subscription price hikes, upcoming annual renewals, and 12-month FX/bank fee leaks without requiring an AI key.
- Finance Home also provides a Treasury.sh-style "Ask your money" query bar (instant deterministic answers for subscriptions, merchant spend, year-vs-year comparisons, ISA/Pension allowances, and net worth with zero AI key), a Copilot-style Spend Pacing & Safe-to-Spend card (Payday-cycle or Calendar-month cumulative spend vs. usual pace and budget pace, plus checking cash minus unpaid bills and live credit card float), and a 2020–now reconstructed Historical Net Worth card (Student Loan include/exclude toggle, 12-month savings vs. market attribution, and UK £20k ISA & £60k Pension allowance bars).

### Plan

**Cash flow** — income, spending and net come only from recorded transactions, with confirmed transfers left out; recurring bills are not added on top. The detail drawers list each year in the chosen period with that year's total and monthly average. "Where it went" shows the period's income flowing into spending categories (top five payers and top eight categories, the rest grouped as "Other"), with what was kept or drawn from balances; below tablet width it shows as a table, and on wider screens the table is one click away.

**Forecast** — the projected balance of the checking accounts for each of the next 60 days. It starts from their balances today, takes off each active bill not yet paid or seen in the bank, and adds modelled take-home on each payday. It shows the lowest point, the first day below zero and the balance in 60 days, with a chart and a list of pay and bills by date. Day-to-day spending is not included. Bills paid from another account, and past bills not confirmed, are listed rather than subtracted. Pay that has already arrived a few days before payday is not counted twice. If take-home pay cannot be modelled, the forecast says pay is not included. A warning appears when transfers fail to load, because bills may then not match their bank payments.

**Goals** and a "what if" scenario engine for testing a change before making it.

Budget and recurring defaults are generic UK: Home section covers Rent, Council Tax, Energy, Water, Internet, Phone; Transport covers Car Insurance, Fuel, Public Transport; Entertainment includes 10 streaming services (Netflix, Prime Video, Disney+, Apple TV+, Sky, NOW, Paramount+, Discovery+, YouTube Premium, Crunchyroll); Subscriptions starts empty. Payslip employer logos are matched from experience and education rows by whole-word slug (with support for configured experience `aliases`, camelCase/unspaced compound names, and multi-word initialisms of 3 or more letters), longest match wins.

### Wealth

- **Accounts** — bank accounts, reward memberships and credit reports, each a
  self-contained section with its own inspector. Clicking any bank account or
  credit card opens its inspector with account age (from an optional opened date
  or earliest recorded transaction), all-time spend, year-to-date spend, monthly
  average, peak month, a monthly spending bar chart since the first recorded
  spend (with All/24M/12M zoom when history exceeds a year), and a yearly spend
  breakdown — all computed from the transfer-excluded spending ledger alongside
  scheduled bills and recent transactions. Credit cards take a credit limit
  (entered by hand, or filled from the bank for synced cards); the account view
  shows it or "Not known". On bank-synced accounts the bank fills in the name,
  emoji and colour once; changes you make to them, and any annual fee or opened
  date you enter, are kept through later syncs. Each account card shows the
  bank's logo before the account name, plus its UK sort code (`XX-XX-XX`) and
  last four digits of the account or card number (`••1234`) when known — filled
  from TrueLayer sync or entered in Edit Account — so accounts that share a name
  at one bank can be told apart. A Cashback earned card beneath the accounts
  list sums money-in cashback, rebate, and Chase rewards payouts across all
  accounts, with yearly totals, a filterable monthly bar chart, and a
  per-account breakdown.
- **Debts** — mortgages, car finance (PCP), cards and personal loans. Opens on
  total owed, monthly total and a debt-free year. One row per debt with balance,
  clear year and share repaid. Projections step forward from verified anchors
  rather than a floating balance; rate periods and PCP balloon payments are
  modelled. Drift against a real statement resolves to an implied annual
  interest rate through a numerical solver. Inline balance recording with a form
  showing the expected balance on that date and the gap against the actual
  statement
- **Student Loan** — SLC charges Plan 2 interest at RPI during the tax year; the
  income-linked part accrues monthly and lands in a later month (typically 6
  after the tax year ends, editable as "Income-linked interest lands"). The
  headline builds the end-of-month figure from SLC's balance on its date, one
  item at a time: borrowing, refunds, interest charged (with its rate when one
  rate applied to every month), income-linked interest that has landed, payslip
  deductions up to the latest payslip, and an estimate from pay for months with
  no payslip. Income by tax year is derived from payslips and sets each year's
  Plan 2 rate. Two views: your loan showing balance from latest SLC
  statement, accrued interest, and payslip deductions replacing modelled ones up
  to the latest payslip, plus how much you borrowed (summed from recorded
  borrowing, or the amount entered when none is recorded) and how far the current
  balance sits above or below it; and a simulator for any loan with course details.
  The simulator and inferred course end ignore draws with invalid calendar dates
  or non-finite amounts, while retaining valid negative and zero draws.
  Month-by-month timeline with a scrubber and play control, showing balance,
  interest rate, monthly payment and repaid-so-far. Totals: total repaid,
  written off, peak balance, interest added. Refunds and payments made outside
  payroll are recorded inline. Published rates editor stores dated rows for
  each rate change (from, RPI, cap, Plan 2 threshold, Plan 2 full-rate income,
  Bank Rate), and a notice appears when no row covers today — the yearly update
  step. Rate rows are matched at month end so threshold changes apply from their
  effective date. Interest is derived from published SLC rates, and the rate and
  write-off date each show how they were determined. The course end date is
  inferred and carries the write-off boundary. Assumptions panel: inflation, RPI,
  income-linked landing lag, Plan 2 full-rate income threshold growth

  Repayments are worked out from current pay, from the current tax year onward, so a low-paid month earlier in the year does not lower the deductions after it. The year's income still sets that year's Plan 2 interest rate. Loan pay is gross less salary sacrifice when your pay settings say salary sacrifice, both in the projection and for payslip income. A note appears when the latest payslip's deduction shows a different pay basis from the pension type in Tax & Income.

  A Repaid and interest card shows, by month and by tax year, what was repaid, the interest added (including income-linked interest still to come), the net change in what is owed, and the balance. Estimated months and years carry an est. tag, and a lead sentence says what this month did.

  Checking SLC's figures compares recorded SLC balances with the model. For each pair of balances it works out the rate SLC charged and sets it against the model's rate. When SLC's rate is higher, it says whether a payslip deduction HMRC has not yet passed on, or income-linked interest the model expected to land by then, explains the gap. When borrowing is recorded, it rebuilds the balance from that borrowing and compares it with SLC's figure.

  Recording a balance shows the balance the model expects on that date, replayed from the previous reading, the gap against it, and the rate that gap implies.

- **Investments** — profile-scoped holdings, optionally linked to a broker or
  exchange account. An investment account's balance is deliberately described
  as uninvested cash so positions and cash cannot be counted twice. The
  importer never invents a price: a missing or non-GBP cost stays explicitly
  unknown and is excluded from returns until reviewed
- **Retirement** — projection from current position

### Income

- **Money Hub** — a private comparison under Finance → Income covering 41 cities
  in 22 countries, grouped by country. A collapsible coverage list shows every
  tax jurisdiction with its cities, currency, tax period and whether pay is
  calculated. Choose a baseline and a destination city (initially London and
  Berlin). Salary can be the same gross salary (starting at £50,000) converted
  into local currency, the same number in local currency, or a separate offer in
  local currency for each city. Each city has eight monthly budget categories
  (housing, utilities and connectivity, groceries and household goods,
  transport, healthcare, leisure, local taxes and household charges, and other
  commitments); blank costs stay unknown and an explicit zero means no cost.
  Complete budgets show monthly surplus or deficit, the difference against the
  baseline, housing share of take-home (blank when salary is zero or missing)
  and the largest monthly cost category (blank when all costs are zero). Each
  jurisdiction names its local charges (Council Tax in Great Britain, Domestic
  rates in Northern Ireland, and Local taxes & household charges elsewhere),
  shows its healthcare note, and links its official tax-authority pages.

  Six jurisdictions calculate take-home locally: England, Scotland, Wales,
  Northern Ireland, Germany and the Netherlands. The UK uses the 2026/27 engine:
  Scottish bands apply to Scottish cities, and Wales and Northern Ireland use
  the England bands. Its settings are employee pension percentage (0%–100%),
  pension method (salary sacrifice, net pay or relief at source), pension
  earnings basis (full salary or qualifying earnings £6,240–£50,270),
  undergraduate student loan plan (None, Plan 1, Plan 2, Plan 4 or Plan 5),
  postgraduate loan toggle, and base personal allowance before the £100,000
  taper (including £0 for BR/0T codes). Germany shows a 2026 annual income-tax
  assessment estimate under §32a EStG, with the solidarity surcharge and
  employee pension, unemployment, health and care insurance up to the 2026
  ceilings, for a single adult without children; age (23 or over adds the
  childless care surcharge) and the health fund's additional rate are options.
  Children, church tax, private health insurance and payslip withholding
  (Lohnsteuer) are not modelled, and at or below €2,000 a month the calculator
  declines and asks for net pay. The German figure is an annual assessment
  estimate, not monthly withholding. The Netherlands uses 2026 Belastingdienst
  tables for income brackets and the general and labour tax credits, with the 8%
  holiday allowance included in gross; the 30% ruling and occupational pension
  are not modelled. Each calculated card lists that jurisdiction's own monthly
  deductions and offers a `Use my own net figure instead` switch. Every other
  city takes a monthly net figure you enter for the shown gross; changing the
  gross clears it, and its deductions are not estimated.

  Exchange rates are one dated snapshot of rates you enter, each quoted per one
  unit of an anchor currency (GBP by default). Any of 15 currencies can be
  compared: GBP, EUR, CHF, SEK, DKK, NOK, PLN, USD, CAD, AUD, NZD, SGD, HKD, JPY
  and AED. The page asks only for the currencies the comparison touches. A
  missing rate or date leaves conversions unknown and shows an alert. No rates
  are live or built in. In `Same salary, converted` the rates set each city's
  gross, and so the tax worked out on it; they also convert surpluses and the
  target for the gross needed. Living costs come from each city's own budget,
  not from the rates. The currency that results are shown in changes
  presentation only.

  `Gross needed to match <baseline>'s surplus` solves in any destination with
  calculated pay (UK, Germany or the Netherlands): the gross salary between 0
  and 10,000,000 a year in the destination's currency that funds the destination's monthly basket and matches
  the baseline's surplus, with the baseline surplus converted at the rate
  snapshot. It reports when the answer falls in a band the calculator does not
  model, when it is outside the bound, when no gross reproduces the surplus
  within 0.005 a month, or when the destination needs calculated pay. It also
  states when a gross of 0 already leaves a smaller deficit than the baseline.

  Each city card with a complete budget shows a collapsible housing sensitivity
  breakdown: break-even monthly housing cost (take-home minus non-housing
  costs), the destination housing cost that matches the baseline's monthly
  surplus at the current exchange-rate snapshot, and ±10% / ±20% housing cost
  cases holding non-housing costs constant, each with its resulting monthly
  surplus or deficit and housing share of take-home. Each city card also
  provides a collapsible upfront relocation cash & deposit calculator that
  separates refundable deposits tied up (tenancy deposit and other utility or
  key deposits) from one-off consumed moving expenses (visa and legal fees,
  travel and shipping, agency and admin fees, and initial setup and furnishing),
  showing total upfront cash required and how many months of positive monthly
  surplus — and on non-baseline cards, how many months of positive monthly
  surplus gain over the baseline — are needed to earn back the consumed moving
  expenses.

  Benefits, services and protections are assessed for all six calculated
  jurisdictions — England, Scotland, Wales, Northern Ireland, Germany and the
  Netherlands — across Employer package, Public benefits & services, and
  Employment protections. Each item applies only where its source covers it. UK
  cities share workplace auto-enrolment pensions, UK State Pension qualifying
  years, Universal Credit and working-age cash benefits, and statutory 5.6-week
  annual leave (noting 8 bank holidays in England and Wales, 9 in Scotland and
  10 in Northern Ireland); statutory sick and parental leave covers Great
  Britain, with Northern Ireland not assessed. Healthcare is NHS England for
  English cities and NHS Scotland (with free prescriptions) for Scottish ones;
  Wales and Northern Ireland have no healthcare item yet. Local charges are
  Council Tax in England (bands A to H, 1991 values) and Wales (A to I, 2003
  values), Scottish Council Tax with water and sewerage billed alongside it, and
  Northern Ireland domestic rates assessed on 2005 capital values. Germany covers occupational pension (*Betriebliche Altersversorgung /
  Entgeltumwandlung* with the 15% mandatory employer social-saving top-up),
  statutory health and care insurance (*GKV & Pflegeversicherung*, included in
  calculated deductions, with 2% and 1% annual co-payment caps), statutory
  pension and unemployment insurance (*DRV & Arbeitslosenversicherung*, included
  in calculated deductions), and statutory annual leave (*Bundesurlaubsgesetz*,
  20 days for a 5-day week plus state-varying public holidays) and 6-week 100%
  employer sick pay (*Entgeltfortzahlungsgesetz*). The Netherlands covers the
  statutory 8% holiday allowance (*vakantiegeld*, included in annual gross),
  second-pillar occupational pension (*CAO*, not assessed and not deducted, so
  take-home is overstated for a scheme member), mandatory private basic health
  insurance (*Zorgverzekeringswet / basisverzekering*, paid from net income and
  entered in the Healthcare budget category, plus the €385 annual *eigen
  risico*), AOW state pension and national insurance (*volksverzekeringen*,
  included in calculated first-bracket deductions), and statutory leave (4×
  weekly hours, 20 days for a 5-day week) and 104-week employer sick pay
  (*loondoorbetaling bij ziekte*, at least 70% of wages). Each item shows its
  eligibility state (`Included in estimate`, `Potentially eligible`, `Not
  eligible under these assumptions` or `Not assessed`), statutory baseline,
  employer comparison note, separate charges and limits, regional variation
  note, and official source link. Local charges and Dutch basic health insurance
  premiums are included only as you enter them in each city's budget; non-cash
  entitlements and unassessed benefits are not added to take-home or surplus.
  The remaining 25 user-supplied jurisdictions state that they are not yet
  assessed.

  A one-click `Copy my Tax & Income & Budget` button, available for a UK
  baseline only, copies the active profile's Tax & Income settings (salary or
  baseline offer, pension percentage, method and basis, student loan plan,
  postgraduate loan and tax-code personal allowance). It maps active non-savings
  Budget items into the baseline city's eight monthly cost categories, with
  provenance badges (`Copied from Budget`, `0 from Budget` for unmatched
  categories, `Manual` once edited). Each category copies the total the Budget
  screen shows for it. `Reset to defaults` returns to the £50,000 London and
  Berlin starting point. The button
  is disabled while Hide Figures is on, and hiding figures after copying clears
  the whole scenario back to its defaults. Hide Figures masks inputs and
  outputs. Costs and exchange rates have no built-in market estimates. Inputs
  clear when you leave the screen or switch profiles; they do not change your
  saved finance records.

- **Tax and income** — income tax, National Insurance and student loan repayments
  use the 2026/27 rules built into the site, the same rules the Tax Calculator
  uses. A Scottish profile gets Scotland's six bands. The personal allowance is
  the one set in Settings. Typing a tax code fills it from the code's number: plain,
  S or C prefixed, and L, M, N or T codes all do, including the X, M1 and W1 emergency
  markers, which add a note that each month is taxed on its own. 0T is £0. K, BR, D0,
  D1 and NT codes leave the allowance as typed, so it can be 0 for a BR code. Under relief at
  source, 80% of the pension contribution comes out of pay and every band from
  the basic rate up is widened by the whole contribution. The income tax and National
  Insurance figures do not use the bands saved in Settings, though the National
  Insurance row's note still shows the saved NI bands. The Student Loan section's
  repayment threshold and rate come from the tax rates saved in Settings.
  Contractual package items persist on the salary profile. Each is Cash or
  Benefit in kind. A preset dropdown (Annual Bonus defaulting to 10%, Private
  Medical Insurance, Dental Cover, Travel Insurance, Equity/RSUs, Car Allowance,
  Gym & Wellness, Tech/WFH Allowance, or Custom) pre-fills the form, kind
  included, for editing before confirming. Items can be edited or removed after
  adding; an item saved before the kind existed reads as Benefit in kind. A Cash
  item is paid through payroll, so its income tax, National Insurance and student
  loan come off it. It shows its own after-tax value and stays out of salary
  take-home. A Benefit in kind is not paid: the tax on its value is the extra
  income tax that value causes, taken from take-home as a `Benefit-in-kind tax`
  deduction row. When the tax code's allowance is below £12,570, that tax is shown
  as collected through the code and is not taken from take-home again. Tax on a
  benefit is never typed in. The summary shows the year's take-home, described as modelled from salary settings, with the next payday beside it: date, days left, schedule, and a "brought forward" note when the usual day is a weekend or bank holiday. The Total Compensation card carries the tax region and the Benefits and Settings buttons. The Breakdown Rates table shows how gross salary becomes take-home,
  organised into three groups: package (base salary, employer pension contributions,
  benefits and perks), deductions (personal pension, income tax, National Insurance,
  student loan repayments, and benefit-in-kind tax when it applies), and net pay. Totals separate the groups; only additions,
  total deductions and take-home carry colour. A toggle sets the days-counted method
  (Normal, Include Paid Leave, Exclude Paid Leave); another selects the period shown
  (Annual, Monthly, Weekly, Daily, Hourly). On narrower screens, the table shows one
  period at a time via the switch, so it never scrolls sideways. Pension contributions
  show their type: Net pay arrangement, Salary sacrifice, or Relief at source.
  A Take-home by tax band card under Breakdown Rates shows the same figures
  sliced by tax band (see Tax calculator).
- **Payslips** — stored with optional line items and viewable natively, with summary
  figures extracted from PDF in the browser. A PDF attached in the add or edit form is read and parsed before
  saving; the date, employer and any blank or zero fields are filled from the PDF
  and employer logos matched from experience rows. Payslips can be deleted from the
  detail or edit dialog. Totals group by tax year (the default), calendar year or employer, each group with
  its own sums. The four headline figures cover the newest tax year, the newest
  calendar year, or all time when grouped by employer, and are labelled with that
  scope. A student loan line, always for the newest tax year, sets the year's
  deductions against what each payslip's own pay owes: the plan's rate on the pay
  above a month's threshold, after salary sacrifice, rounded down to whole pounds.
  The full history shows in the page, without a scroll box of its own. The list
  gives take-home prominence in the headline cards. Each group has a heading
  with its earned and take-home totals, followed by full-width payslip rows
  showing the date, employer, gross and take-home without clipping the gross.
  In tax-year and calendar-year groups, a matched employer logo appears beside
  the employer name; employer groups show it in their heading. Rows label bank
  matches and archived PDFs beside the figures.
- **Jobs** — with the Payslips page grouped by employer, each employer's row opens a job window. It shows the dates the job ran (part-month pay gives the day a job started or ended), and the About-page roles at that employer as a progression, with the salary runs under each. Where pay rose or fell 3% or more in a month that no About-page role starts, it asks whether that was a promotion and links to Experience & CV. The window then shows monthly base, your and the employer's pension, earned and take-home, recurring and one-off payroll items with pay above base, and a package breakdown. For the current job the package adds the benefits list, and on salary sacrifice its employer pension leaves out the sacrificed amount the payslip prints inside it. Months with no payslips show between employers, labelled with any degree on the About page that overlaps them, and About-page roles with no payslips are listed as such.
- **Tax calculator** — a what-if calculator for 2026/27 UK rules. Type any salary
  or self-employed profit in the box, or drag the slider up to £250,000, and it
  shows take-home, effective rate, marginal rate and how many pence of the next
  pound you keep as cash, with the pence that go into a pension shown beneath it.
  A **Start from** switch opens on **Standard**: an ordinary
  employee with no salary filled in, on the standard tax code (1257L), the
  auto-enrolment minimum pension, no student loan, and no benefits in kind,
  children or marriage allowance. Standard shows only the salary, where you live,
  how the pension is paid (relief at source to begin with, or salary sacrifice or
  net pay) and the student loan fields. **Yours** fills every field from your Tax & Income
  settings (salary, region, pension type and percentage, student loan plan,
  benefits and the tax-code allowance), and every field stays editable.
  Changing them here never changes those settings. Each view keeps its own edits;
  **Reset** (Standard) or **My settings** (Yours) returns that view to its starting
  point. While finance figures are hidden, Yours starts with no salary, pension or
  benefits, since the chart marker and slider would otherwise show your salary;
  showing figures fills them in. The **You** marker and the step badge appear only
  once a salary is entered.

  The inputs are employed or self-employed; England, Wales & NI or Scotland, with
  Scotland's six rate bands; a pension contribution, entered as a gross percentage
  of pay and worked out afresh at each income, paid by salary sacrifice, net
  pay or relief at source (a self-employed profit has relief at source only); an
  undergraduate loan on Plan 1, 2, 4 or 5, and a postgraduate loan; benefits in
  kind for employees; the number of children claiming child benefit; childcare
  support a year, up to £20,000, which is lost once adjusted net income passes
  £100,000; and whether you receive a marriage allowance from a partner.

  The breakdown has a year and a month column for income tax with its personal
  allowance, National Insurance (Class 1 for employees, Class 4 for the
  self-employed), student and postgraduate loans, child benefit and any High
  Income Child Benefit Charge, the pension, take-home, and take-home with
  childcare support. Pointers appear only when they apply: how far adjusted net
  income is into the £100,000 personal allowance taper, and the pension
  contribution that would restore the allowance; the headroom before the taper,
  when within £10,000 of it; with children entered, where child benefit stands
  against its £60,000–£80,000 clawback (how far before it starts, how much the
  charge takes and the fall in adjusted net income that would clear it, or that
  it has all gone); and the two cliffs, childcare support at £100,000 and
  marriage allowance eligibility, each with what one more pound costs. A note
  under the children field states the clawback and the childcare cliff.

  A **Take-home by income slice** card, also on Tax & Income, shows how each slice
  of gross pay is split between income tax, National Insurance, student loans,
  pension and, where children are entered and the charge applies, the child
  benefit charge; and how much of it you keep. Slices break wherever a rate
  changes: the personal allowance, each tax band (Scotland's six included), the
  £100,000–£125,140 allowance taper, the NI thresholds, each student loan
  threshold and, with children entered, £60,000 and £80,000 of adjusted net
  income, where the child benefit charge starts and ends. A pension contribution
  or benefit in kind that spans a threshold is split there too, so no row shows
  an averaged rate for income tax, National Insurance, student loans or pension.
  The child benefit charge rises in £200 steps of adjusted net income, so a
  slice's charge rate is the average across it. The charge is paid through Self
  Assessment rather than from the payslip. Child benefit itself and childcare
  support are not pay and are left out; when there are children, the card names
  the child benefit amount beneath the table. A toggle switches
  between **After pension & benefits** and **Salary only**. The headline gives
  take-home as a share of cash pay, with a coloured bar and legend for each
  deduction's share. Pension and benefit-in-kind rows show the change they make
  to cash take-home, which is negative when they cost cash; benefit-in-kind
  rows are labelled as tax from cash pay. When the tax code already collects
  benefit-in-kind tax, the card says so.

  One chart, **What each salary keeps**, plots two lines across incomes from £0 to
  £200,000 (wider for higher incomes) on one percentage axis, with your income
  marked: the share of salary kept as cash after the pension, tax, National
  Insurance and loans (green), and the **marginal rate**, what the next pound loses
  to tax, National Insurance, loans and the child benefit charge (stepped, in ink). Each line is
  named at its right-hand end. Hovering any income shows take-home in pounds a
  year and a month, the share kept with what takes the rest (pension, income tax,
  National Insurance, student loan and child benefit charge), and the marginal
  rate; with childcare support entered it also shows take-home with that
  support. A legend gives both lines' figures at the salary entered, and a note
  under it splits the rest at that salary.

  **Compare with** adds one dashed line of the share kept: No student loan, No
  pension, a pension five points higher at every income (named by the share it
  comes to, such as Pension at 10%) or Pension by salary sacrifice. Each option
  appears only when it changes something, and its share at your income is in the
  legend. With children entered, the chart shades the child benefit clawback, and
  cliffs are drawn as dashed lines; the legend names the shading and each cliff
  line ("Child benefit clawback", "Childcare lost", "Marriage allowance lost"). A
  note says the child benefit charge is paid through Self Assessment, not the
  payslip.

  Under the chart, a list gives each stretch of income where the marginal rate
  holds still: its income range, the total rate, the rate each deduction takes
  there (income tax, National Insurance, student loan, postgraduate loan and child
  benefit charge), a sentence on what changed to make that step, and a "You" tag on
  the step your income falls in. Hovering or focusing a step shades its range on the
  chart. Notes under the list say how a pension (net pay, salary sacrifice or relief
  at source) or benefits in kind move the steps away from the headline thresholds.

  It does not model savings, dividends, rent or gains, the pension annual
  allowance, employer National Insurance, Universal Credit or other benefits, or a
  partner's income, and it does not check childcare eligibility. In Yours, the
  personal allowance field starts from the tax-code allowance in Settings (left empty, it
  is the standard £12,570), so with the same inputs it agrees with Tax & Income.
  Standard pays the auto-enrolment minimum (5% of pay between £6,240 and £50,270,
  by relief at source) at every income, including below the £10,000 earnings
  trigger, as if you had opted in; employer contributions are on top and not
  shown. Child benefit
  counts the 53 benefit weeks in 2026/27. Its rules follow the Tax Policy
  Associates UK tax calculator. Its £ figures sit under the Show figures toggle
  like the rest of Finance.
- **Holiday tracker** — Books full and half days of annual leave, sick leave, and a paid Birthday Day Off (+1 day that does not deduct from standard annual leave). When booking a single day, a Length toggle offers Full day, Morning, or Afternoon. Morning and Afternoon are disabled for weekends and bank holidays. Calendar cells fill only the half they take — left half for mornings, right half for afternoons — with a dashed border, and the legend shows "Half Day (AM left, PM right)". Entry lists and tooltips show "morning" or "afternoon". Month badges and allowance left reflect half-day deductions.

  Booking and editing open a dialog. Its calendar takes the first click as the first day and the second as the last; a click before the first day starts again. The First day and Last day fields sit under it, and a last day before the first is refused with a message. Bank holidays are marked and underlined, weekends are muted, and screen readers hear ", bank holiday" or ", weekend". A range that crosses New Year skips the bank holidays of every year it touches, so 21 Dec 2026 – 1 Jan 2027 counts 7 working days. A line under Days counted explains the count, for example "7 working days, skipping 2 weekend days and 3 bank holidays (25 Dec, 28 Dec, 1 Jan)". When the count differs from what the dates give, that line says "Saved as 8; these dates count 7." or "These dates count 7." and offers a Use 7 button. Changing a date recounts the Days counted field, so a typed count stays only while the dates do.

  Multi-day holiday bookings offer a one-click toggle to cover one eligible working day of the trip with the Birthday Day Off, saving one day of annual leave. A Birthday Day Off booked on a day inside an existing holiday is attached to it, taking that day (or half day) off the holiday's count; a holiday booked over an existing Birthday Day Off keeps the birthday and charges one less day; moving the birthday out of a holiday gives the day back. Attaching or detaching birthday leave preserves a custom holiday count, adjusting it by the birthday’s full or half day, and an invalid or insufficient count is refused. Deleting an attached birthday restores that amount to the first regular holiday covering its date. A holiday of a single working day cannot share its day with the birthday and is refused with a message. Sickness and birthday leave cannot cover the same half day, preventing double-counted leave. Changing a holiday's dates keeps its attached Birthday Day Off while the new range still allows one.

  The header's Book leave button starts on today in the current year, or on 1 January in other years. On an expanded month, a click on a day edits the entry there, with a birthday or sick entry taking precedence over the holiday around it, or starts a new booking from that day. Collapsed months still expand on click, and an open month still has its Book Leave and Record Sick Day buttons. The header and the four leave tiles (Allowance, Left, Bank, Sick) follow the card's width: four tiles across when they fit, otherwise two by two. On touch screens calendar days fill their column, so they do not overlap.

  Configurable birthday leave usage rules: on the day (or nearest working day if it falls on a weekend or bank holiday), within ±1 week, within the birthday calendar month, within ±30 days, or floating anytime in the year, using day and month only (in UK `DD / MM` order, never storing a full date of birth) and highlighting the birthday and eligible booking window on the calendar.

  A year switcher allows viewing and planning any current or future leave year with UK bank holidays (including deterministic future-year calculation and weekend substitute bank holidays) and UK (`en-GB`, day-first, Monday–Sunday) date formatting throughout. The tracker always opens on the current calendar year. The year chevrons and the Plan Full Year shortcut change only the year on screen. The tax year saved in Settings, which also sets the weekend and bank holiday counts behind the pay rates, changes only in Settings. Bank holidays for the year on screen follow the profile's region: UK bank holidays are stored in Supabase and refreshed quarterly from gov.uk, so the saved year reads from that table (falling back to deterministic calculation), and any other year is calculated for that region. Future years carry a note that these dates follow the usual rules and may change for one-off holidays or new rules.

  The leave planner is expanded by default in January and collapsed otherwise. Its headline gives the best plan for the year, with its leave, the days off it buys, and what is left after, and a **Book all** button that books every recommended break. Each recommended break is a card with its dates, the leave it needs, the days off it gives, its efficiency, the dates to book and its return-to-work date, and a strip of its days: to book, booked or planned, bank holiday, or weekend. Breaks whose days overlap a recommended break are shown under it as "Or" rows, each with its own Book button. A break that needs more leave than is left cannot be booked, and says how many days it needs. Once the year's allowance is used, the planner says so and offers to plan the next year. Sick days are not counted against the plan. Strategy, break style, reserve, extending booked trips, the planning window (remaining or full year), preferred and avoided months, and minimum and maximum break length sit under **Plan preferences**, which shows a one-line summary of the current settings.

- **Leave insights** — a section under the holiday tracker, shown once a year has leave booked. It covers each year with bookings, plus this year and next, and for each: allowance used and sick days, then leave booked into days off with efficiency (days off per leave day). A bar compares the booked figure with the best plan the planner finds for the same number of days, and a line says what the remaining allowance adds with the planner's default settings. Each year lists its breaks with their efficiency, and names the best-value break. Warnings flag bookings that count twice against the allowance, and entries whose end date falls before their start. Where one booking can safely go, a Delete button removes it after confirmation; partly overlapping bookings get no button.

### Getting data in

Four routes, in decreasing order of automation:

1. **Open banking** — multiple banks connected simultaneously through
   TrueLayer, each with its own card, logo, consent countdown and individual
   disconnect. Each connected bank has a Reconnect button that renews its
   consent at that bank directly and keeps its imported transactions; the
   button is highlighted when consent has expired or ends within 14 days. A
   cancelled or refused bank sign-in says "Bank not linked" when you return.
   Connecting a further bank opens its consent in a new browser
   tab on computers, phones and tablets alike, and leaves the current page
   where it is; when the link finishes, open pages refresh their bank
   connections. If the browser blocks the new tab, the link runs in the same
   tab instead. Connecting the first bank stays in the same tab. Each
   connection's detail line also says how far its history
   import has got: "Importing history · checked to <month>" while older
   transactions are still being fetched, further back with each sync, then
   "History imported" once the bank has no older history to give or will not
   send older transactions; such a bank counts as finished, not failed, and
   its new transactions keep syncing. Balances,
   transaction history and daily snapshots refresh on a server-side schedule
   at 05:00 UTC without the browser being open; one
   provider failing does not make the others stale. A sync history popover on the
   Transactions toolbar and beside "Sync All Banks" in Wealth lists each run with
   its trigger, new transactions and time ("Today 18:57"); hovering a run shows
   how many banks it read and how long it took. The popover also shows consent
   expiry within 14 days, next nightly run time, and a manual sync trigger. A red
   dot on the trigger marks when the newest run or newest nightly run is not a
   success. Bank names, emoji and colours are filled from TrueLayer once on
   initial sync, and any later edits you make are kept through future syncs.
   The connections list shows each bank's logo, taken from the site's own
   merchant-logo cache and never from the bank's or TrueLayer's servers; a bank
   not yet cached shows its initials. Logos are recognised for Lloyds, American
   Express, Barclaycard, Trading 212, HSBC, Santander, Revolut, Kraken, Monzo,
   Chase and Vanguard, and the cache fills them in after a bank sync
2. **Statement import** — CSV, OFX and QFX parsed locally, preserving the
   ledger's sign convention. Reaches back further than an open-banking provider
   returns
3. **Broker export** — Trading 212 and Kraken CSVs read locally, reviewed before
   writing. Re-importing an overlapping export does not duplicate
4. **Payslips and credit reports** — folder import with review-before-write;
   reports archived beside the captured score, signature-checked, never exposed
   through a public URL. The payslip reader works from the label wording UK
   payslips share rather than any one employer's layout: it tells the
   employee's National Insurance and pension from the employer's in prefix,
   suffix and abbreviated forms (Ees/Ers, EE/ER), skips NI-able pay, NI
   numbers and running totals, and books a salary sacrifice as pension only
   when its label names no other scheme. It never fills "other deductions"
   itself; a payslip that does not add up is shown as not adding up

Reconciliation between a payslip and a bank transaction is user-confirmed,
one-to-one, and penny-exact. Bank payment candidates come from the pay month
and within five days either side of it, to account for early or late payment
around calendar boundaries. When a payslip has exactly one matching bank payment
for its take-home on the pay date itself, a button confirms all such matches at once.
Expense reimbursement lines can be entered against an existing payslip when
its PDF did not capture that detail. For each clearly labelled payment line,
the page suggests penny-exact spending from the preceding 120 days; a person
confirms the link. One expense can be linked to one reimbursement line, and a
confirmed expense is marked in the transaction ledger. Changed line or expense
details cause the confirmation to show as needing review. These controls appear
when the reimbursement link table is available.

---

## Interactions

The theme toggle switches between light and dark mode. The sun and moon each
rise from the right and set to the left over 700ms. Supported browsers crossfade
the page between palettes over 350ms; other browsers switch the palette immediately.
The moon rises smoothly into place without overshooting. Reduced-motion
preferences skip the animation.

Finance charts draw their grid lines, axes and reference lines in the current theme's colours.

Explanations open from an ⓘ beside a heading or figure: a popover anchored to it on a pointer, a bottom drawer on a phone. Hovering does not open them.

From 700px the header's "+" button opens the social links to its right; between 700 and 1023px the page title fades out to make room. Below 700px there is no social button, and the links sit at the foot of the menu panel. On phones the header stays one row: the page title wraps between words beside the avatar and the controls.

Every route's content sits in one "middle card" between the fixed header and footer. The card is the page's only vertical scroller. From 768px wide it has a fine border, 24px corners and a quiet tint. Below 768px there is no frame and the ordinary page gutter is the inset.

Section controls (filter bars, Finance's two nav rows) sit inside the card at its top. From 768px they pin as a frosted band, but only while they take at most a quarter of the card's height. Otherwise they scroll away with the content.

Shared form controls keep keyboard focus outlines inside their edges. Long
select and button labels wrap, and dialogs reserve a top strip for the close
button. Finance form fields stack on narrow screens; payslip lists and details
wrap long labels and values. The Watchlist search field keeps its placeholder
readable on narrow screens.
Long lists show in full and scroll with the card rather than in boxes of their
own: payslip history, published student-loan rates (the table keeps its sideways
scroll), a goal's contribution ledger, and the benefits and payslip dialogs. The
holiday tracker scrolls on its own from 1024px, where it sits beside the pay
breakdown. The 404 page uses the site frame, with the navigation menu.

Footer labels and the clock use larger, matching text, with extra vertical
spacing and a responsive size for phones and wider screens.
From 768px wide, the footer shows "Designed by Dhyan Shyam" and keeps London
and the clock centred in the space between the copyright label and the credit,
with equal blank gaps on either side. The credit stacks "Designed by" above
"Dhyan Shyam" at 768–1023px and appears on one line from 1024px, using the same
larger text as the other footer labels. The credit is hidden on phones.
Shared content widths and gutters keep large monitors readable across phones,
tablets and desktops. Card actions remain visible on touch devices,
with larger touch targets. Checkboxes and switches keep their drawn size on touch screens and in Larger mode, each with an invisible 2.75rem tap area around it; a table row holding one is then as tall as that area, so neighbouring rows do not overlap. "Skip to content" lands after a section's own controls.

The footer's copyright mark opens a dialog with Privacy and Credits tabs, focus
trap and Escape to close. The Privacy tab lists Cookies, Personal Data, Analytics,
Admin Sign-in and Copyright (the current year, the owner, and that all rights
are reserved) as fact rows with no section headings. Credits
shows an "Inspired by" label and three link cards. Both tabs fit on screen
without scrolling; on phones, type and spacing tighten, and in landscape the
credit cards align in one row.

The menu offers persistent Standard and Larger display sizes. Larger increases
text and controls while retaining ordinary browser keyboard navigation.

Dialogs maintain rounded corners and a gutter at all screen widths. A dialog
body that scrolls shows a thin scrollbar, which on dialogs with the default
padding sits in the right padding, clear of the content. Tapping or clicking
the backdrop of a dialog closes it without activating anything behind it.
Dragging across the backdrop does not dismiss it. Dialog and sheet headers keep
titles and text clear of the close button; on phones, a date beside a title
moves beneath it, as in sync run details.

---

## How it is built

Vite, TypeScript, React, Tailwind and shadcn-ui on the front. Supabase behind
it — Postgres with row-level security as the actual authorization boundary,
plus Auth, Storage, Edge Functions and pg_cron. Deployed to GitHub Pages from
`main` through GitHub Actions, which will not deploy without lint at zero,
both typechecks, tests and a clean build.

A tab left open across a deploy reloads itself when a page it opens has been replaced: the page's file is gone, and the site now serves a newer build. It reloads once per build, and not at all when the file failed for another reason, such as being offline. A page that still fails, offline, partway through a deploy, or from a bug, shows a plain screen saying so, with Reload page and, away from the home page, Back to home. Opening another page clears it.

Other pages are fetched in the background. Once the first page has loaded and the browser is idle, the site downloads the code for Travel and Watchlist, and the data for Home, Travel, every collection page, and Watchlist's Library and News. Once that has finished, opening Home, Travel, a collection page, Library or News shows its content from data already in memory, and refreshes it behind the scenes. Signed in as admin, the site also downloads the code for Finance and each of its sections, so switching sections does not wait for a download, and finance data loads in the background from any page and stays loaded while signed in. Returning to Finance shows that data at once and refreshes it behind the scenes if it is over a minute old. Signing out clears it. A browser that asks to save data skips the warm-up entirely.

## What the product guarantees

These are architectural, not aspirational — the reasoning is in `AGENTS.md`.

- **It works with no AI key set.** Every figure shown is computed locally from
  rows, deterministically, and covered by tests. A model may choose, phrase and
  explain; it may not compute, because a wrong number reads exactly like a
  right one
- **Documents are stored, never sent.** PDFs and exports are parsed in the
  browser before anything is uploaded
- **What could ever reach a model is an allowlist**, not a row with fields
  stripped off. Never included: National Insurance number, account and sort
  numbers, card numbers, addresses, employer references, payroll numbers, dates
  of birth, or any third party's name
- **No financial document is readable without admin.** Every finance row
  carries a profile, CHECK-enforced; the anonymous role holds no write grant on
  any finance table
- **Impossible birthday and benefit rows are refused by the database.** A
  Birthday Day Off is one day, a full day or a half; a birthday day must exist in
  its month, 29 February included; package benefits are stored as a list
