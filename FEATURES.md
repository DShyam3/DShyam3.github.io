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
| Finance | Private income, tax, spending, net worth and plan |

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

**Where you were.** Leaving an app or a page and coming back, by the menu, the
app's own tabs or a reload, shows it as it was left: the page, its view, filters
and sort, and how far down it was read. Pressing the app or the tab that is
already open starts it plain, from the top. This is kept in this browser for a
day and forgotten on signing out. Words typed into a search box, names and
amounts are never kept: Finance's payments come back with their month, account,
kind, order and budget category, while a search or a shop comes back only with
Back. A link that asks for something, such as one category's payments or one part
of Plan, opens there and not where the page was left. A visitor's browser keeps
public pages only.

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

A failed list load offers a retry. The site confirms edits and removals against
the saved record. Retrying a failed form submission reuses the uploaded picture
while the same file stays selected. Photos keeps downloadable originals and
uses smaller previews where available.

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

Thoughts holds written pieces, filtered by category, and two pages to use rather
than read, both pinned as cards marked Interactive that sit first on Thoughts while
nothing is being searched or filtered. **Money Hub** opens at `/thoughts/money-hub`:
a public comparison of a salary across 41 cities, with no personal data and nothing
saved. **A year in hours** has its own page, opened from its card. It splits the
year into needs and free time.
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
fallback when Google returns no results or is unavailable. If Google limits
requests, searches in this tab go straight to Open Library for the suggested
wait or one minute if Google gives no usable wait time. Results show covers,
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

Today, Library, Discover and Diary sit in one four-destination nav bar on every Watchlist page. On a phone the four share one row and show their names without icons. Library includes a one-click sub-view strip for Active, Finished, Favourites and Franchises (preserving `/watchlist/library`, `/watchlist/finished`, `/watchlist/favourites` and `/watchlist/franchises`), and Diary switches between Diary, Year in Review and Stats (preserving `/watchlist/diary` and `/watchlist/facts`). Today opens with a deterministic `Watch Tonight` backlog picker that leads with an in-progress series to continue and fills up to three picks from your saved `To watch` backlog, filtered by available time (`Any length`, `≤ 60m`, `≤ 90m`, `≤ 2h`) while boosting titles on your active UK subscriptions, with `Another pick` rotation and 24-hour local `Not tonight` snoozing.

The library loads the first two pages of films together. For TV, the library loads episode details in a compact format grouped by season. If that data is unavailable or fails validation, the library uses the original query. Both paths show the same watch progress and latest watch date. If a season or episode list reaches the database limit, Watchlist checks the full history for that series.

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

In `Upcoming`, switching between `All`, `Films` and `Series` reuses matching release pages loaded in this tab within the past hour.

Discover loads active feedback in one request. It groups skips together and keeps genre, language and year details for `Not interested` answers. While the answers are cached in this tab, a refresh downloads only the groups that changed.

When you’re signed in as the owner, Discover uses idle time to prepare `For you` matches for your saved `All`, `Films` or `Series` filter. It uses your library, favourites, ratings and previous `Not interested` answers to rank matches. The first four titles it draws from for films and for series each include a recent watch when eligible. An unrated watch or one rated at least 8 can count as up to one extra watch for your genre, language and decade preferences. The extra weight fades over 90 days. Dismissing titles in a language you haven’t shown a preference for gives that language no advantage. When `For you` includes films, Discover also prepares matches from directors and leads in your favourites and highly rated films. Those connections help decide which films make the cut. Credits that arrive later leave the titles already on screen in place. If you last selected `Upcoming`, Discover prepares the first page of releases too. A full grid can prepare one more batch for `Show more`. Those extra titles stay out of the grid after a reload until needed, and `Skip these` only affects displayed titles. Background preparation is off for visitors and browsers with Data Saver enabled.

Discover learns separately from films and series. Your rating for a series takes precedence over the average of its rated seasons. Using cached credits, `For you` can include a favourite or a title you rated 8 or higher among the first four titles it draws from when another watch or favourite shares its director, creator or lead actor.

Matching a favourite or highly rated title’s exact genres and original language gives a suggestion a small boost. An equally close `Not interested` answer counts more in the other direction. Repeated genre pairs in the same language also count, even when other tags differ. Repeated dismissals lower those partial matches. Skips only hide titles. When you’re signed in as the owner, `For you` also favours genre and language combinations you watched in the past 90 days and distinctive words that recur in the plot summaries of your favourites and highly rated titles.

`For you` can also show one film and one series `Trending this week`, plus one popular film and one popular series released in the last 30 days, labelled `New release`. The Films and Series filters limit these picks too. Each pick needs a genre you like and a positive match score. Weekly trends load alongside your library and appear only after Discover checks your ratings, skips and dismissals. On a return visit, saved recommendations from your library keep their place ahead of trends. New releases start loading once library recommendations are under way. A title that qualifies twice appears once, and later arrivals leave visible titles in place. On the `Series` filter, when fewer than twelve direct matches are found, popular series in genres you like fill the gap, labelled `Popular in your genres`. They need 100 or more TMDB votes, a past release date and your most-liked language, and kids, news, reality, soap and talk shows appear only in genres you like. Titles you own, have watched, skipped or dismissed never appear, and genres you avoid are never used. If the first three pages leave gaps, Discover checks up to two more batches of three pages. `Show more suggestions` looks for another twelve series even without direct matches, and `Skip these` starts a fresh set of up to twelve.

The `For you` tab is one grid of recommendations and `Likely seen` titles, the well-known films and series the owner has probably watched already. Once your dismissals have loaded, up to four early matches appear while other sources are still loading, one per source. When several matches come from the same title, the grid takes turns across the different titles that inspired them. The full grid mixes three recommendations per `Likely seen` title when available, with up to four `Likely seen` titles at a time. Each tile keeps its place as the grid grows, and new tiles join at the end. For recommendations drawn from your library, a title you loved (a favourite, or rated 9 or more) supplies up to six, a title you have seen supplies four, and a title only saved supplies two, so a long backlog cannot crowd out what you have watched. Saved titles not yet out follow the loved and seen ones, and the rest of the library comes after them, seen titles first. `Likely seen` includes titles that at least two of your watched titles point to, when TMDB counts 500 or more votes for a film or 200 or more for a series, and each such tile reads `Like N you’ve watched`. When you mark a title seen for the first time, or rate it 8 or more, its suggestions join the end of the grid straight away, up to twelve per visit, and tiles already on screen stay put; adding a title with `+` does not do this. Every tile has a `+` button to add it to the watchlist, a tick for `Seen it` (which asks when it was watched, then offers a rating) and an `x` for `Not interested`. A likely-seen tile also has an eye button, `Haven’t seen it`. `Skip these` hides the displayed batch for 90 days without changing your preferences. When franchise cards are shown, a subheading above the grid reads `Recommended & likely seen`.

For the signed-in owner, a `Rate what you’ve watched` button sits under that search and shows how many titles in the current `All` / `Films` / `Series` tab have no rating (`N titles unrated`, `N films unrated` or `N series unrated`); it is hidden until ratings have loaded and when nothing is left. It opens a dialog that asks about one title at a time, showing its poster, title, Film or Series, and its watched or last watched date, with the 0.5 to 10 score grid, `Skip` and `Done for now`. Keys 1 to 9 rate, 0 gives 10 and S skips. Titles are asked about in order of most recent watch, then undated titles by TMDB vote count, and skipped titles come last; films marked watched are asked about, and a series once it is `Completed`, `Caught up` or `Stopped watching`. Hidden titles are never asked about, and skips are remembered in that browser only.

**News, Library and Favourites navigation:**

- **News** — a single scrolling page with two tabs, `Following` (the default) and `Discover`, and an `All` / `Films` / `Series` switch that is remembered in the browser. `This week` and `This month` appear on `Following` only. `Following` opens with `Worth your attention`, which shows something out now first, then the pinned countdown title, then the next release; each card layers the title's backdrop behind a gradient with its poster, time, date and platform line, season-run line (`Weekly` or `All at once`, episode progress or count, and finale date for weekly series), plot overview on wider screens, and a separate `View details` button. Below it, a collapsible `Your week` bar previews the seven-day schedule (`WeekStrip` on wider screens, showing up to two thumbnails per day and `+N` overflow) and expands to the full calendar, followed by an auto-fit `OUT NOW` poster card grid, a `UPDATES` feed (one column on narrower screens, two columns on desktop), and `UPCOMING`. The pinned countdown has no card of its own: it is the featured title, or the first `Upcoming` card. `Discover` has two tabs, `Upcoming` (the default) and `For you`, picked with a switch on wider screens or a menu on phones and remembered in the browser. `Upcoming`, the franchise cards and `Likely seen` wait until your dismissals and `Not seen` answers have loaded, so an answered title never shows and then disappears. `Upcoming` puts upcoming franchise sequels and spin-offs with a future release date first (sorted soonest first and labelled `In your franchise` on the tile, with `In your franchise · <franchise name>` in the tooltip and details, drawing on both live-expanded franchises and a nightly server-side check of active film collections across the library, scoped to collections visible in the viewer's library), next future and undated announced films from directors and actors you rated 8 or higher or favourited (`Next from …` / `Upcoming with …`, including date-TBC announcements), followed by future films and series matched to your taste (filtered by your top positive genres, excluding avoided genres, with no six-month cap and including streaming releases as well as cinema), ordered by taste relevance first with sooner releases prioritised. Up to 24 suggestions share one grid across release months, with dates on the cards. The All view alternates films and series. As you dismiss titles, available matches fill the gaps. `Skip these` hides the displayed batch from Discover suggestions for 90 days. Titles waiting to be shown remain available. Use × for `Not interested` on an individual title. `For you` opens with franchise cards under `From your franchises & collections`, which list started film collections, shared film universes such as the Marvel Cinematic Universe, and TV franchises built from titles in your library, each a show's connected spin-offs with its sibling series (`All` and `Series` only, never `Films`; excluding undated instalments not already in your library). The section checks every film collection in your library, most recently active first, until six franchises with something unanswered are on screen. A franchise counts when one of its titles is missing from the library, or, for the admin, in a franchise with a title already watched or in progress (a series marked Stopped watching does not count), when a released film in it is in the library but not yet watched, stopped or answered `Haven’t seen it`. Its collections come from a copy refreshed nightly, so checking them takes seconds even on a first visit; a collection added since the last refresh, or whose copy is more than two days old, is looked up directly, a batch at a time. The franchise cards and Franchises also read TV franchises and shared film universes from a copy refreshed nightly. For a signed-out visitor, the TV franchises come from that copy only while the library's TV shows match the list it was made from; the signed-in owner's spin-offs are always looked up live. Either list falls back to a live lookup when its copy is more than two days old. `Show more series & collections` adds the next six, and a line shows `N of M collections` checked while it walks. A failed batch is retried by that button. A collection TMDB no longer has gets no card. A universe is one card listing its films in release order; a collection that the universe lists in full is shown inside it, and a collection with films outside the universe keeps its own card. Cards are in a responsive multi-column grid. The most recently active come first, by the last time you added, watched, unwatched or re-dated a title in them, or changed its Library visibility; release dates don’t count. Cards with no such activity follow, newest-added first, with films and series taking turns (a film first). For visitors, a card counts only titles visible in the library, so a hidden or stopped title is not shown as in the library. Each card lists its titles in release order, with `N of M watched`, followed by `· K not in library` only when titles are missing, `Next up`, clickable posters and titles to open library details or a TMDB preview for missing instalments, and per-instalment `Add to library`, `Seen it` with the date menu, or `Not interested`. For the admin, a released film already in the library but not yet watched offers `Seen it`, which marks it watched, and, in a franchise with a title already watched or in progress, `Haven’t seen it`, which stops it being asked about while it stays in the library. Below the cards, `Likely seen` titles share the `For you` grid with suggestions: released titles you have probably seen but not logged, taking turns between well-known films directed by, or starring, the people behind the films you have watched most (up to two directors and two actors a week, rotating through the top twelve of each, a film needs 1,000 TMDB votes, and each tile says `By` or `With` whom), titles that at least two of your watched titles point to (500 or more TMDB votes for a film, 200 for a series), and widely watched titles. Widely watched means TMDB's thousand most-voted films and series: the top pages, whose starting point moves on each week, take turns with the pages below them. It also covers your strongest language other than English, when that is at least 3% of your taste profile after what you turned down, so `Not interested` on a language's titles can switch it off. Only its titles with 100 or more TMDB votes count, and they show as `Widely watched · Hindi`, for example. The language is settled when the grid first loads, not with each answer. On the `Series` tab only the last two apply. The `Films` and `Series` filters each load only their own widely watched titles. The browser keeps TMDB result pages for up to 24 hours. Reloading restores completed pages, applies your current answers and library, and fetches missing pages as needed. `Likely seen` tiles also offer `Haven’t seen it`, which stops a title being asked about there without hiding it anywhere else. `Skip these` skips every tile on screen at once, including while `Show more suggestions` is loading. Suggestions exclude instalments, titles already shown as `Likely seen`, titles you already have or favourited, titles marked `Not interested`, and titles skipped in the last 90 days. Each source title contributes the suggestions that best fit your taste, best first: up to six from a title you loved, four from one you have seen, and two from one only saved. Your taste is worked out from your library, separately for films and for series, by genre, decade and original language. In `For you` and `Upcoming`, each `Not interested` answer immediately helps rank unseen matches while the remaining tiles keep their order. A watched or part-watched title counts as one watch and a save counts as a tenth. A rating replaces that weight, with 8 to 8.5 worth three watches and 9 or above worth four. A favourite adds four watches of weight unless you rate it below 6, which always counts against it. Stopping an unrated title counts against its genres. `Not interested` counts against the title’s known genres, language and decade unless the title is in your library or favourites. A tile supplies genres, language and year. A franchise instalment supplies only its year. Repeated dismissals of titles with the same combination of genres and language push close matches further down the list. A title from this year or later does not count against its decade, since `Upcoming` shows only those. What you turn down is weighed as a share of all you turn down against a share of all you like, so a genre counts against you only when it is more than twice as much of what you turn down as of what you like, and a handful of answers barely moves anything. Discover fetches matches while your answers load and applies your answers before showing them. A visitor's profile leaves out hidden and stopped titles. The `For you` ⓘ names it, for example `films lean to Comedy, Action, Adventure · 2010s · English, away from Drama`. After the first batch, Discover checks up to two more batches automatically if it has fewer than twelve recommendations. `Show more suggestions` keeps looking. Most suggestions are built from four kinds of title that take turns: ones you scored 8 or higher, favourites newest first, titles you recently watched, and started series with something still to watch or kept up with as it airs. Higher scores and more recent watches come first in their respective lists, with franchise membership breaking ties. Saved titles not out yet follow, soonest first ("Because you're waiting for X"), then the rest of the library, seen titles first. The strongest 24 rotate weekly, and each batch takes turns between four source titles; once those run out, suggestions continue with TMDB's most-voted titles. Some tiles are wildcards: well-loved titles from a genre outside the ones you usually watch, labelled `Wildcard · <Genre>` in the accent colour, with the details explaining why they are there. There is at most one wildcard for every five other suggestions on screen, so no more than about one tile in six. A wildcard already on screen keeps its place when another tile is answered, and marking it `Not interested` affects your preferences like any other tile. Suggestions use the same poster cards and grid as the Library, with aligned title, subtitle, `Like X` reason and action rows. `Not interested` is on every tile and on every missing instalment, and hides that title across Discover. `Skip these` keeps those titles out of `Upcoming` and the `For you` grid for 90 days. Franchise cards stay available. The pause survives a reload and ends even while the page stays open. Skipping a title again restarts its 90 days. Discover leaves expired skips out when loading feedback and keeps the saved history intact. Skips, including past ones, have no effect on taste and never override `Not interested`. Use `Revert` in `Recent answers` to remove a dismissal and its effect on recommendations. Each answer records which section it came from and when. Answers are remembered in the browser, and for the admin they are saved across devices. The Discover footer includes a `Recent answers (N)` dialog (newest first, filterable by `All`, `Haven't seen`, `Skipped`, and `Not interested`, with timestamps and 1-tap `Revert` per title), alongside the footer tooltip and `Reset Discover answers…` confirmation that shows the breakdown across `Not interested`, skipped and `Haven’t seen it` answers, asks first, and then clears them all. Non-franchise `Upcoming` titles and `Likely seen`'s widely watched pool are ordered by your taste profile (genres and language for `Upcoming`; genres, decade and language for `Likely seen`), `Likely seen`'s watched-film directors and actors are weighted by your personal ratings and favourites, and `For you` suggestions get a small boost to films sharing a director or lead from your highly rated (8+) or favourited films. For the admin, tiles also offer `Add to watchlist` and `Seen it`. `Seen it` asks when it was watched, with the same menu as Mark as watched: `Just now`, `On release date` (for a series, on each episode's air date), `Date unknown`, or `Pick a date`. It adds a title as already watched: a film as watched, a series with every aired episode watched. A picked date cannot be earlier than the title's release (or a season's first air date) or later than today; for a series, an episode that aired after the picked day takes its own air date. A fully watched ended or cancelled series goes to `Finished`; a running series goes to `Up to date`, or to `Upcoming` when its next episode or season has a date. After `Seen it` on a Discover tile (under `For you`), the tile stays in its place and asks for the rating: `Watched — rate it?` for a film, `Seen it — rate the show?` for a series, with `Skip` and `Rate` (0.5 to 10, in halves). Rating or skipping lets the tile go and the next one takes its place, with its neighbours closing up around it; it asks only once your ratings have loaded, and not for a title that already has a rating, and switching between `All`, `Films` and `Series` lets a waiting tile go. `Seen it` from a tile's details closes the details and asks on the tile. Both add actions preserve the fetched director, creator and cast details. Tapping a poster opens its details with the poster, season count, genres, streaming platform, series status, full suggestion reason, synopsis, director/creator and lead cast credits, film runtime, trailer and the same actions. Titles on Stopped watching or Hidden leave News; Paused titles stay. A watched film leaves Out Now and Updates. Discover's own TMDB requests are paced so that your adds, `Seen it` and searches are not starved; a rate-limited request waits and tries again rather than leaving its section empty.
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
  screens. The calendar header and controls stay visible while its body scrolls. Days in the week and month views have no box round them. Each shows its number in the middle at the top, with titles, posters or dots beneath; today is a filled circle and the picked day is outlined.
  The former Schedule view opens News.

Library has a compact shelf picker, search field, Filters popover and text-only
sort choices. While searching, the shelf dropdown displays `All shelves (N)` with live match counts per shelf; picking a shelf narrows the search to that shelf without clearing the search query. `/watchlist/library?category=favourites` redirects to `/watchlist/favourites`, and `?category=finished` or `?category=watched` redirect to `/watchlist/finished`. Old category links still open the matching shelf: `?category=tv-shows` and `?category=movies` open To watch filtered to Series or Films, and `currently-watching` opens Watching. Sync opens a popover whose history list scrolls independently. On a phone, the Add and Sync buttons show only their icons beside the shelf picker, and the filters take two lines: films and series beside Filters, then search beside the sort. Finished has the same two lines. Library details for an admin hold a history and rating panel first: the personal rating, Mark as watched for films, a Favourite toggle, and Library visibility (In library, Hidden or Stopped watching). In the details inspector, the top badge row also includes a `Shelf: <shelf>` pill (when different from the status pill) and a `Favourite` heart pill. Schedule, Resync and Delete follow.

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

- For the signed-in owner, the library loads synopses, credits, trailers, backdrops, episode titles and scores in the background after the first results appear. Data Saver skips this step. The browser keeps them, so most detail views open with no request.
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
  stored). When a series' details open, each episode row shows compact IMDb and TMDB score chips where known (plus `My score` for visitors), the season header shows IMDb and TMDB episode-average chips labelled `avg` (beside the season's `My score` for visitors), and an optional `Hide spoilers` toggle (remembered in the browser) masks unwatched episode titles past your next episode and hides unwatched heatmap scores until revealed. On a phone (under 640px), a series with one or two seasons shows its episode scores as tiles, up to five across, each with its episode number; three or more seasons keep the season-by-episode grid at full width, and one with too many seasons to fit scrolls sideways. The creator and cast names sit three across on a phone.
- Score links: the hero of a title's details shows each source's logo (IMDb, Rotten Tomatoes as a fresh tomato or rotten splat, Metacritic, TMDB) beside its score and compact vote counts (IMDb and TMDB), plus the UK age certificate (BBFC, falling back to US) and tagline, straight on the backdrop with no chip behind it, and each score opens that source in a new tab. Rate, Favourite and the status and shelf labels sit on the backdrop the same way. Below the controls, a compact facts strip surfaces origin language and country, network or studio, film budget and box office, clickable writers and composers, UK rent/buy providers, a collection/franchise link, and an expandable full cast list with character names; watched episode rows also show their watched date.
- Rotten Tomatoes scores: the Tomatometer comes from Wikidata, refreshed nightly, with OMDb as a fallback; a source that has no score never clears one already stored.

**Offline and addresses:**

- The Watchlist works offline. A service worker keeps the site's shell and all Watchlist code. The library, schedule, news, diary, viewing orders, title details and ratings are kept in the browser for 30 days, so it reopens with no connection.
- Marking episodes, seasons or films watched, and setting a personal rating, with no connection, are kept on the device (`Saved on this device`) and sent when the connection returns. A watch marked `now` keeps the time it was marked. Other edits say they need a connection. The owner's controls still show after an offline reload.
- An open title is in the address (`?title=movie-12`). Back, or a phone's back swipe, closes it, and a reload or a shared link reopens it when the page shows that title's card. The Library's shelf, type, search, filters and sort are in the address too. Back to the Library returns to the same shelf and scroll position.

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

- **Diary** opens in a poster-filled **Month Calendar** view (7-column month grid on desktop with mini posters and `+N` overflow per watched day; compact month agenda on mobile) with a **Calendar / List** toggle and a collapsible 12-month year overview heatmap (tap a month or active day to jump there). Selecting a day focuses that day's entries, collapsing a show's episodes watched on one day to a range such as "S2 E1–E4" with runtime totals and admin date editing. Watches with no date are counted but not listed. Its days have no box round them either: the number sits in the middle at the top, with posters beneath, today is a filled circle and the picked day is outlined.
- **Year in review** opens with a watch-time hero bento tile (with film vs series split), supporting count tiles, highlight cards for busiest day and longest streak, an interactive 12-month rhythm chart with peak-month callout, a poster-led Top Shows shelf, poster-thumbnail Top Rated Films and Seasons cards, and Genres / Where they stream now breakdowns. Only dated watches count. Scores are shown to visitors read-only.

**Franchises** (`/watchlist/franchises`): featuring a sticky Watchlist toolbar with category pills/select (`All`, `Film Series`, `TV & Spin-offs`, `Viewing Orders`, and `Library Franchises` when present, each with counts), search with clear button, completion status filter (`All status`, `In progress`, `Completed`, `Not started`), and sort toggle (`Largest`, `Most watched`, `A–Z`). An overview `MetricTile` strip (`Franchises tracked`, `In progress`, `Completed`, `Entries watched`), `Expand all` / `Collapse all` button, and cards showing kind badges (`Viewing Order`, `Film Universe`, `Film Series`, `TV Universe`, `Library Franchise`), completion/percentage badges, a progress bar, an `Up next` callout with release year, poster strip with `+N` overflow badge, smooth disclosure, and an inline `All (N)` / `Remaining (M)` entry filter inside expanded franchises with 4+ entries and both watched and remaining titles. Connected TV series and spin-offs discovered from the TV library and TMDB film collections found in the library are listed in release order and can be saved as a viewing order. For the admin, a released film in the library but not yet watched offers `Seen it` with the date menu.

**Cool facts** (`/watchlist/facts`): an overview bento with one large `Total watch time` tile (hours in a dot-matrix figure, equivalent days of screen time, and a `Films` / `Series` split bar with hours and %) beside four tiles: `Films watched` (hours and average runtime), `Series started` (hours of episodes), `Series finished` (% of series started), and `Episodes watched` (average per series). Two record cards, `Most binged series` (episodes and hours) and `Longest film watched` (runtime, year and minutes), show the poster first over a faded poster backdrop. `HIGHEST RATED WATCHED` switches between `My score`, `IMDb`, `TMDB`, `RT` and `Metacritic` to show your top five watched titles for each rating source. `PEOPLE & COLLABORATORS` has `Cast`, `Directors` and `Creators` leaderboards, filtered by name or title (`Name or title…`) and by an `All roles` / `Cast` / `Directors` / `Creators` switch. Rank 1 in each board is a spotlight with a large photo, title count, poster fan and titles; ranks 2 and up are compact rows with a bar relative to rank 1. The top 5 show, and `Show all` expands the board. Selecting a person opens their library titles and TMDB filmography. `TASTE, PLATFORMS & ERAS` shows `Top genres` and `Top platforms` bar lists, and `Release decades` as one chronological column chart with the peak decade highlighted.

In a film's or show's Library details, the owner can keep its main Franchise and add or remove up to 20 Other franchises. A title can therefore appear in several Library Franchise cards, such as both `Star Wars Trilogy` and `Star Wars`; films and series can share a card. Each card appears once two visible library titles carry its name. Franchise and Other franchises open a searchable list of the library's names; typing a new name offers `Add “name”`. Picking saves at once, and a name already on the title is refused in any letter case. The groups are separate: adding a title to one does not add it to another automatically. An admin's Franchise picker on a series with no Franchise of its own names the Wikidata spin-off group it sits in (Gen V shows `The Boys Universe`), and picking another franchise moves it out of that group. An admin's Franchise picker on a film with no Franchise of its own names the shared universe it belongs to, such as the Marvel Cinematic Universe, or else its TMDB collection, such as `A Haunted House Collection`, and says where the name comes from. Picking another franchise adds it alongside that name, and the film stays on its collection or universe card; a film with its own Franchise notes `Also in` its collection or universe. Universe names are offered in the picker, collection names are not.

**Import history** (admin, from the Diary header) reads Letterboxd CSV exports (diary, watched and ratings; watchlist and likes are skipped, and only "Watched Date" is a watch date) and Trakt JSON. Each title is matched to the library and to TMDB, paced to the proxy's limit. A review list comes before anything is saved: library matches are ticked, new titles are not, unsure matches can be picked, a Trakt rating with no watch is unticked, and titles not found or failed lookups are listed. Saving adds the ticked titles and writes their watches and ratings. An earlier watch date already stored is kept, and an existing rating is never overwritten. A watch date more than a day ahead, or on a title not yet released, is not stored; the title is still marked watched. Matching reads the saved library, and the import stops with an error, matching nothing, if that library cannot be read.

## Travel

**Places** pairs a personal atlas with an index of visited countries. Expand or collapse each continent to browse flags, city counts and progress. Territories have their own section. On desktop, **Expand map** hides the index and **Show places** brings it back. On smaller screens the map sits above the index.

**Find a place** searches country names, codes and capitals, plus visited cities and journal cities you can see. Accents are optional. **Show more** reveals another eight matches at a time. Choosing a country centres the map and shows its cities and available flight details in the Places panel. Choosing a city opens its journal and zooms in, keeping any hex size you’ve chosen to hold. Closing the journal leaves the map centred on the city. Using the zoom buttons or choosing a finer hex size keeps the city centred. The visited count and **World flags** both open a searchable flag collection with filters for visit status.

Stars surround the globe. Outlines trace visited countries and hexes mark visited cities. **Layers** lets you add capitals, airports and ports. The legend, sources and map controls sit below the map.

**Planner** keeps the owner’s saved places and packing lists private even when a trip is published. **Paste from Notes** reviews lines like “Paris – Café” and shared Apple Maps or Google Maps links, skips duplicates and saves only checked entries. A guide stays a link. Places without coordinates stay on the list until you enter coordinates or pick a point on the atlas. **Layers → Wishlist** shows unvisited pins on the globe and flat map. **Drop a pin** starts a new place.

Choose a trip to group saved places, activities and journeys by day. Undated entries come last. **Preview trip** shows its pins and replays mapped journeys, including planned journeys. Packing accepts custom items and items from Inventory. Deleting a trip removes its packing list.

**Layers → Photo heatmap** reads GPS coordinates from local JPEG, HEIC and PNG files. Brighter areas show clusters. Photos stay on the device and the map forgets the locations when you clear it or leave Travel.

**Map appearance** offers six looks with colour previews. Classic uses parchment and teal by day and bronze and deep teal at night. Topographic shows elevation bands. Satellite combines NASA Blue Marble with Esri World Imagery at close range. Street uses OpenStreetMap. **Military survey** combines Tactical Recon and Military Staff in one contour map with woodland shading. Tabletop uses painted terrain and bevelled hexes. The browser remembers the choice.

On the Satellite globe, **Live daylight** shades the night side of Earth, with a soft twilight band and lights at visited cities. It follows the sun, updating every minute. It starts on and remembers your choice independently of the site theme. Switch it off to see the full imagery.

Switch to the flat map to choose Equal Earth, Winkel Tripel, Robinson or Mercator. The browser remembers the projection. Switching between 3D and 2D fades from one complete view to the other, keeping your zoomed-in location visible. Mercator covers 60°S to 84°N. The zoom buttons centre on the map, while wheel and pinch zoom follow the pointer or gesture. The globe stays where it is while a place or route is named above it or open. Zooming in holds the globe still. At world scale it turns slowly after twelve idle seconds. On a phone, tap the sea to clear a name. The padlock holds the globe still for two minutes. Reduced motion disables idle rotation and makes changes of view immediate.

With WebGL2, Auto brings in finer hexes as you zoom, from about 120 km down to 50 m. The next size loads ahead of the zoom, and a fast zoom steps through the sizes in between. Where space allows, choose a size to hold it and zoom to that level. Zooming out temporarily uses coarser cells. The Canvas fallback keeps 120 km cells.

Hexes of 350 m and smaller also cover harbourfronts and reclaimed land that the world outline leaves in the sea. They fill in from OpenStreetMap once the map has settled.

On both the globe and the flat map, continent and ocean names give way to countries, mountain ranges, peaks and cities as you zoom in. Visited cities take priority over other city labels. Classic and Military survey fade into detailed maps with their own labels. Street shows atlas names at world scale and uses the names on its map tiles as you zoom in. The overview marks the selected city with a hexagon. When Classic, Street or Military survey shows names printed on the tiles, two small chevrons frame the city from above and below, leaving the name clear. Satellite, Topographic and Tabletop add OpenStreetMap town names at regional scales and neighbourhoods and suburbs at 1 km and finer. Cached imagery fills gaps while new tiles load.

Hovering a hex shows visited cities first. At 50 m it names the building, business or house number in the hex nearest the pointer, then the neighbourhood, village or town. A house number appears only where its street is clear, and without one it gives the nearest street. How many doors have names depends on OpenStreetMap: most do in London, Paris and New York, about a third in Tokyo and almost none in Lagos. At 350 m and 130 m it gives the street that runs furthest through the hex, or a river where there is no street, then the neighbourhood, village or town it belongs to. At 2 km and 1 km it gives the biggest place labelled inside the hex, or the one it best fits by distance. GeoNames supplies town names for larger hexes, and a hex with no named place shows its region and country, or the country alone near a regional border. The location button requests browser permission, centres the map on the reported coordinates and shows a blue dot, the device’s accuracy estimate and the local place name when available.

**Routes** shows completed journeys by period and transport mode. Hovering a stop highlights its connections. A journey follows its recorded track when available, otherwise it follows a great circle. The owner can attach KML, GPX or CSV tracks in the journey details. The browser reads the file locally, skips rows with no coordinates, and refuses a CSV with broken quoting instead of storing part of the route. A track is drawn only when it has 2 to 500 valid points; otherwise the map, replay and a flight's boarding pass show the great circle, and the owner sees `Invalid coordinates. Replace or clear the track.` with both buttons. `Clear track` shows an error if saving fails.

**Replay** follows journeys in chronological order, with the current journey’s details above the map. Aircraft silhouettes vary by type, and ferries, trains and road journeys have distinct markers. Each marker turns along the route and advances by distance. A solid line shows the path travelled and a dashed line shows what lies ahead. Only the current journey’s stops are marked.

Pause and resume, skip to the previous or next journey, or switch between 1× and 2×. Moving the progress slider pauses playback at the chosen point. **Follow** moves closer for short crossings. Dragging or zooming the map turns Follow off. **Stop** brings back the route filters. With reduced motion, replay shows one still per journey.

**Wrapped** summarises completed journeys by year, decade or all time, with a transport filter when several modes are present. Total distance appears beside a diagram of the longest journey. Select a month or year in the chart to see the journey count and distance. The summary covers unique routes, travel time, stops, countries, first visits, extremes, delays and leading routes, airports, airlines and aircraft. Estimated flight time is marked. Play Wrapped opens a slide deck you can navigate by touch or keyboard. Its passport map shows stops and routes, following recorded tracks when available. Yearly slides compare distance and stop counts with the previous year when the data supports a comparison. The owner can publish or unpublish all completed flights together.

For the owner, a country's details also show the flights flown and planned through its airports, its three most used airports with their counts (and how many others), and the first and latest flight dates. Cancelled flights are not counted. Airports are matched to countries from a built-in list that includes closed airports, such as Berlin Tegel. Only a flight's airport codes are matched; a place typed by hand is never read as an airport.

Trips & memories lists published trips for visitors, each with its dates, status, notes, city stays, linked memories and unassigned itinerary items. Search covers trips, cities and memories. The unassigned list groups journeys by year, most recent year first, with undated items last. It starts open when there are no trips and folds to a count and year range. A trip's itinerary uses the same one-line rows. Choosing an item opens its details in the side panel, or a sheet on a phone: departure and arrival with date, time and zone (or "local time" where the zone is unknown), from and to with the airport's country where it is known, the trip, status and notes. The owner also sees visibility and source, and assigns, edits or deletes the item there.

The owner adds, edits and deletes trips (title, dates, planned, completed or cancelled, notes, published or private), city visits, memories, favourites and photos. Choosing a city opens its city journal in the side panel, with Overview, Visits, Favourites and Photos tabs. Its visit count includes only confirmed visits: transit and planned visits are left out, and so are visits on planned or cancelled trips. A city marked visited before any dates were recorded, with no counted visit, reads "Visited · dates not recorded".

Open a city photo to browse the album with the arrow keys or the previous and next buttons. The Photos tab filters the album by trip and visit. Journal uploads accept JPEG, PNG or WebP, up to 20 MB. Each is resized to at most 2,400 px on its longest side, saved as a JPEG, and uploaded with its metadata stripped. A city has one cover photo. Photos stay private until their memory is published.

The owner imports itinerary from a Flighty CSV, a structured itinerary CSV or an .ics calendar file (up to 5 MB and 2,000 rows). Flighty imports capture airline, flight number, aircraft type, cabin class, owner-only seat, and arrival delay alongside scheduled local times, while never importing reservation codes, passenger details or source notes. The review lists rows in date order, and the owner chooses which to save and sets each one's status, or marks every selected row completed at once. Everything is saved private, and flight records create no city visits. On a re-import, rows already saved and unchanged are hidden: the summary counts them, a button shows them, and any already-saved flights missing newly supported metadata can be updated in place without overwriting status, trip links or notes. The status chosen at review is kept and is not read as a change; a journey newly cancelled at its source is, and is labelled as cancelled at source. A row the owner unticks and leaves out of a save stays out of later exports that repeat it: the summary counts rows left out before, a button shows them, unticked and labelled, and ticking one saves it. A file whose new rows are all unticked can be saved just to leave them out.

Backup & restore is owner-only. Journal archives exclude saved places, packing lists and local photo locations. A complete archive includes the resized photos and checks its 60 MiB limit as each photo arrives; a metadata-only export lists photo paths without image files. Both cover up to 10,000 records. Restore adds the records with their publication settings and refuses any record whose ID already exists.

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

Each LMArena board refreshes independently. A timed-out page gets one retry per
board. If the feed is incomplete or repeats a page, the previous scores stay visible.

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

**Loading and storage** shows how many completed preloads a view uses in this
tab. It counts each preload once and separates results that were ready when
needed from requests still in progress. It also shows fresh cache hits,
refreshes after invalidation, table write results and errors. The query error
count excludes cancelled reads, including those stopped when you leave a page.
Finance shows how long the ledger took to load and whether it was ready on
the first visit.

**Confirmed saves** shows the count, latest time and average time from submit
to confirmation, including uploads and time spent waiting in a queue. It covers
manual Leave bookings, Finance Setup, Travel journal entries, Inventory forms
and online Watchlist ratings. Reloading or signing out clears the tab's counters.

**Review private files** compares documents with payslips
and credit reports, and photos with Travel memories. It lists missing files
and unmatched files at least seven days old. It counts newer or undated files
separately. The review never deletes anything.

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

Book Catalogues shows when Google Books limits requests and Open Library
answers a search in the same burst. Saved links and images identifies a
source website refusing image access (403). Wikidata lists the TV spin-off
lookup limits of 30 seconds live and up to 60 seconds overnight.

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
animated headline figure on Debts and Student loan included. Labels, dates, percentages,
rates and hours stay readable as text; every number field blurs until you click
into it. Showing lasts for the browser tab, through reloads, and a
freshly opened tab starts hidden again. Values stay in the page for screen readers and hover
tooltips, so this is a screen-privacy aid, not a lock. Browsers without support show
figures and no button.

The Debts and Student loan pages each lead with one headline figure, which animates to its new value.

Every section of the site uses the site's own colours and fonts, in light and dark, with cards that have large rounded corners and soft shadows, and pill buttons. Most forms and details that a pill button opens appear as a card growing out of that button, and shrink back into it when closed; Escape or the close button closes the card and focus returns to the button. With reduced motion the card only fades in. On a phone, opening one does not bring up the keyboard until a box is pressed, and the card stays above the keyboard.

### Linked cards

Every payment, shop, category, account, bill, goal, debt, payslip, day and month opens the same kind of card wherever Finance names one. A card shows its figure, usually a month chart with previous and next month buttons, and links to what it touches: its payments, the right page already filtered, and the other things it is linked to. Its share button saves its rows as a spreadsheet file or copies them to paste into one.

A card can be edited where it stands:

- a payment's details;
- a shop's category rule;
- a budget group's monthly amount;
- the balance of an account not linked to a bank, or what a credit card owes now;
- a bill marked paid, marked not paid after all, or edited;
- a goal's money added, its target and its monthly amount;
- a debt's balance today, where the last one recorded on a day is the one that counts;
- a payslip's file opened;
- a day's payment added, or the day booked off.

Cards stack, with a back trail of links to the cards before. Browser Back and Escape close the newest card; the close button closes them all. The open cards live in the browser's history, not the address, so names and amounts stay out of the URL.

### Today

Finance opens here, at `/finance`. Safe to spend sits beside Needs you and the month's money, with the calendar beneath. On a phone they follow in that order.

**Safe to spend** is a ring of what the current accounts hold, with the bills before payday and the card balances marked round it. It is the lowest the current accounts reach before the next payday, after the bills the forecast places before then, less what the credit cards owe. The figure under the ring is what is left to spend, or what is still to find when it is short, with the date it runs to. Pressing it opens its card: each step with the bills and accounts behind it, and a "Not counted" line for late bills, bills with no date or amount, and bills paid from other accounts. A card balance that a bill already covers is counted once, and the card says how much more is in the bills. Closed accounts are left out. The figure shows "—" until bills and transactions have loaded, or when no forecast can be made.

**Needs you** asks one question at a time, starting with whether a payment that reached the bank is your pay, then worst first: late or due bills, alerts and insights, transfers to confirm, shops to file, and up to three payments that look like a bill nobody saved ("Is … a monthly bill?"). It stays on the question you were on when you change tab or come back later. Charged twice and bank charges list the payments themselves, and Check opens the payment. A short emergency fund and its missed date are one question. A shop is filed from a list with the likeliest category first; a person can be filed as Friends, and a payment to a card company as Paying my credit card, which is not spending. Transfers and shops are asked about only when they have a payment in the last 14 days; the rest wait behind one line, "N older to sort, when you like", which opens Review. Each answer saves in place. Previous and next buttons step through the questions. "Is this your pay?" shows when a payslip's exact take-home reached the bank and the two are not linked yet. Yes links them, and No is remembered for that pair.

**The month's money** is one bar as long as what comes in, shared between bills, spending, goals and what is spare, solid for what has gone and pale for what is to come. Under it each part has a row with its total and what is still to come, and opens its card or its page; when the parts add up to more than comes in, a row says how much it is short. Money in is what has landed this month plus the pay still expected. Card repayments are left out, because the spending they pay was already counted. Payments dated ahead are not counted yet. Under the rows are what is left of the month's budget and of every card's limit added up, each with a bar. They open Budgets and Your credit, which show the same figures. Cards with no limit saved are not in the sum, and it says how many cards are. Past either one, it says how much over in red. A side with no budget or no limits set is left out.

**The calendar** has one figure over it: what is still to pay this month, what is due or expected in a month ahead, or what was spent in a month that is over. When some of it pays off a card it says how much, because the month's money leaves that out, and what a card with no bill is expected to take is named beside the figure, not in it. It goes back to the first payment and eleven months ahead.

**Add to your calendar**, under it, makes a private link that Apple Calendar and Google Calendar can subscribe to. It holds bills, paydays and expected payments for this month and the eleven after it, by name and date, never an amount. A repeat that is not saved as a bill is in it only when it is a well-known company or one of your cards. Opening an entry leads to that day on Finance. The link is brought up to date whenever Finance is open, and can be replaced or stopped, after which the old one no longer works.

- Each day shows what was spent, what is due or what came in. The day's number sits in the middle at the top, in the same place on every day, and what lands on the day sits under it: up to three logos in one stack, pay and bills first, then the shops paid that day, largest first and each once. A logo is drawn only where it is known, except for a late bill, or a bill on a day when no bill has one. A bill's logo stands for the bill, and a wallet for pay. Where there is room, a tick shows once every bill that day is paid. A late bill has a red ring. Days off are one green bar that takes in the weekends and bank holidays they run into, half a day off is a lighter one, a bank holiday is a day off by itself, and sick days are red. A key under the month names only the marks in it.
- Days that have been go by what the bank shows; days ahead go by the schedule. A bill the bank shows sits on the day it was taken. A bill ticked by hand with no payment sits on its due date. Pay sits on the day it reached the bank, with the sum the bank had. Until it comes it shows, paler, on the next payday, and pay that comes early takes the place of that payday, here, in the forecast and in Safe to spend.
- What the bank shows repeating is expected on its usual day before anyone saves a bill for it: subscriptions, direct debits, a fee that is given back each time ("comes back"), and the day each credit card is usually paid. It is drawn paler and joins the month's figure, but nothing counts it in safe to spend or the forecast until Needs you is answered Yes. A card payment shows what the card owes for the next one, then no amount, and no amount either while a payment to it has not reached its own rows.
- Beside the month, or under it on a phone: Coming up, with late and due bills, what is expected and pay, by date; Paid so far, with the bills, subscriptions and pay that have been; and the biggest purchases that are none of those. Five show, or 10, 20 or 50 when picked beside the title, and this browser keeps the choice. A month that is over shows what was paid and its biggest purchases.
- Pressing a day opens a bubble that grows out of its number, over the dimmed month: its total and up to five of its bills, payments and pay. Pressing another day moves it there; Escape or anywhere else closes it. Everything on this day opens the day's card, with all its payments, the bills and payslip it touches, and what is left in the current accounts after it for the next sixty days, before everyday spending.
- The square, the bubble and the day's card show the same figure (on Bills the squares count bills alone): what is late, then pay, then what is due, then what was spent, then what is only expected. The open day is in the address, and Back closes it. Arrow keys move by day and week, Home and End along the week, Page Up and Page Down by month.

The alerts that feed Needs you include costly debt while cash sits above the emergency fund target, and credit card
utilisation above 30% of known limits (naming the most-used card). Closed cards are left out of it. When every
current and savings account holding money states its interest rate (AER), debt
is costly when its APR is above the best of those rates, and the estimate is the
yearly saving after the interest that cash stops earning. If any such account
leaves its rate out, debt charging 10% APR or more is costly, and the estimate is
a year's interest on the debt the spare cash could clear. A
bureau whose most recent credit score is dated in one of the two calendar
months before the current one is named in Needs you as `No credit score this month`
from the start of each calendar month until a score dated this month or later
is logged for it, with a `Log it` link that opens the log form on Net worth, Accounts. The alert
clears on its own once that score is logged; there is nothing to dismiss. A
bureau whose latest score is older than that is treated as no longer used and
stays quiet until a newer score is logged for it.

Two alerts come from Income's People page: money from people still to match, with its count and total (linking to Match), and open shares on confirmed splits, with their count and total (linking to People). Payslips to match and the tax code check link to Income's Payslips page. The alerts give counts and totals only, never names.

Below 1024px the five sections sit in a bar along the bottom of the screen, in the footer's place; from 1024px they are a column beside the page. Sub tabs sit in a row under the title and scroll sideways when they do not fit. Budgets and memberships fit any width without scrolling sideways.

### Add, find and export

Finance's header has three buttons on every page: **Add**, **Find or ask** and **Export**. Below 1024px Add is also on the bottom bar.

- **Add** opens one card. Type a payment in one line, such as "12.50 coffee yesterday"; the card shows how the line was read before it is added, and a notice says it was added once it is saved. Or pick Payment, Bill, Goal, Account, Debt or Day off: Payment and Bill open their forms, and the others open their page. Or choose a file, or drop one anywhere on the page. A bank statement (CSV, OFX or QFX) opens the statement import, payslip PDFs are added as payslips, and Trading 212 or Kraken CSVs open the broker import.
- **Find or ask** opens one box. It finds a shop, a bill, an amount or a page by name, and answers questions on the device without a model.
- **Export** saves or copies payments, payslips, net worth over time, bills, accounts, goals or debts, for this month, a tax year, this year or everything. Payments, payslips and net worth over time are limited to the period; the others are the whole list.

Every Finance page starts with the same first row: its title, search, Show figures and the profile. On phones and tablets the page's own buttons sit beneath it.

### Spending

Spending is one page. The chart, the categories, the shops and the payments all narrow each other: pressing a month, a category or a shop changes the rest of the page, and pressing it again lets go. A picked category or shop is highlighted in its list and named under the page's figure, where its name opens its card and "Show all" lets go of it. Review and Bills open from the page's header, Budgets, Cash flow, Shops and Between profiles (with two or more profiles) from the part of the page they belong to, and each leads back to Spending. Each keeps its own link, an old link still opens the page it named, and the old Year in review link opens Cash flow.

The first card shows what was spent, what is left of the budget and what earlier months added or took off. Its chart has a bar for each of twelve months with a line at that month's budget, and its arrows reach older months. **Years**, beside Months, has a bar for each year there are payments for, with what was spent and what that is a month. Picking a year shows its categories, shops and payments, and how much more or less it was than the year before; the year still running is measured against the same days of last year. "2026 in review" opens that year on Cash flow. With a category or shop picked, the years are that category's or shop's. Categories are grouped into Needs, Wants and Put away, each with its share of the spending and a bar against its budget; the picked category lists its lines. Money put away is shown but not counted as spent. Shops are listed by amount. A shop's or a search's part of the spending is not measured against a budget.

**Carry-over.** Overspending in a category comes off next month's budget for it, and money left over is added. Each month's budget is worked out again from the payments and the budgets set over time, so a corrected payment corrects every month after it. A month with no budget starts again from nothing, and money put away never carries. A category's card shows what was carried, and "Forget earlier months" starts it again from this month. Renaming a category or a line, or moving, adding or deleting one, also starts it again when that changes which earlier payments count. The form says first how many payments move, between which categories, and whose earlier months will no longer count. Months before December 2026 are drawn against the first budget and carry nothing. Spending with no budget is named beside what is left rather than taken off it.

**Payments** is one list, newest first by default, with search (shop, amount, note, tags or category) and one Filter card for month, account, category, kind (all payments, money out, money in, own money moved, no category), order and dates. Select marks several payments to file under one category or delete together, and Export saves the payments listed as a spreadsheet file. Importing a statement and adding a payment are under Add. Opening a payment opens its card, which files, splits, matches, edits or deletes it. J and K move, X selects, Enter opens, and R accepts a guessed category.

**Splitting.** Money out can be shared across two or more categories from a payment's details. The parts must add up to the payment to the penny: the form shows what is left over, and the database function that saves them checks it again. Search still finds the payment as one. Spending and Cash flow count each part under its own category. The Shops page, Bills, subscriptions, refunds, transfers and payday count the whole payment. A matched refund is shared across the parts in proportion. If the payment's amount changes, the split stops counting, the payment shows its single category again and offers to fix the split. A split payment is never a transfer and never gets a category suggestion. Where the split table is not on the server, splitting is not offered.

**Review** is one list of what needs a decision. No category lists payments with no category, grouped by shop. Transfers asks about possible transfers between the owner's accounts, to confirm or mark not one. Refunds and fixes offers refunds to match to a payment and categories to fix. Your rules lists the category rules and how often each has been used. Decided transfers and refunds, and dismissed refunds, can be checked and undone in a list under their section.

**Budgets** opens on what is left to spend this month, with the share used, the days to go, what came over from last month, and any category that is over. Below it each category in Needs, Wants and Put away shows what is left, a bar, what was spent of what it had, and what came over. Categories with a budget come first, then those with spending and no budget, then the rest. On a wide screen the groups stand in two columns.

The first card has a Month / Year switch. Year shows what was spent this year against the budgets for the year: each category's twelve months against its budget, and its lines, with what each costs a year, how many times it was paid, what that came to and about when it is next due. A **Comes round** card lists every line that does not come round monthly. When the lines come to more than the category's budget and one of them comes round, a link sets the budget to what the lines come to. **Comes round again** on a payment's card opens that line's form filled in; saving files the payment under the new line, with the shop's other payments too if ticked.

A row opens in place to change its budget with − and + or by typing. A ready-made savings line is listed once it has an amount, an account or a bill; until then it is offered when a line is added. The box shows what the change leaves this month and what it leaves spare each month before it is saved, offers the category's usual spending as the amount, links to its payments, and has "Forget" for what earlier months carried over. Its lines are below, each with a name, an optional provider name (up to 60 characters), shown after it, for example "Phone · O2", and what it usually costs, or for money put away, how much each month. A line is every month unless it comes round every 1 to 8, 10 or 12 weeks, every 3 or 6 months (13 or 26 weeks), or once a year (52 weeks). For a line that comes round, the form takes what it costs each time and shows what that is a year and a month, for example a £30 haircut every 8 weeks. A category has a name, a kind (Needs, Wants or Put away), an emoji and a budget, and can start from a common one. A rename that would leave payments behind says how many before it is saved. Put away lists every goal that gets money, each with a link to Plan to change its monthly amount; those goals count in the total and in what is spare. A savings line with a goal's name does not count a second time, and cannot be saved while that goal gets money. Put away also shows what was seen going in; transfers between your own accounts are not counted there.

**Logos.** Logos come from a fixed list of public
brands and chains found in the ledger, looked up once through a server-side cache, after a sync you
press and every night. A brand one logo service lacks is looked for in the App Store, then as its
website's own icon; one found nowhere shows initials and is tried again each month. Money moved
between your own accounts, interest and card payments wear the bank's logo: the bank at the other
end of the transfer when it is known, otherwise the bank the row is on. Cash gets a plain sign.
An employer or school on the About page wears its logo from there on its payments too. Everyone else
gets grey initials, and their names are never sent to any logo service. **Review** has a No logo list
of the shops showing initials, most used first, with each shop's payments counted. Add logo saves a
picture for a shop, and every payment to it wears that picture from then on; the added ones can be
checked and removed there. Ticking shops writes a request to copy into any AI agent, asking it to
find their logos: it holds the ticked names and nothing else. The list is not counted in the things
to check. Confirmed transfers are left out of spending and income everywhere figures are shown: Today, Spending and Cash flow. The payments list still shows them.

**Bills** holds bills and subscriptions on one page. Its header shows what is left to pay this month, what is paid, subscriptions a year, and the dearest month ahead. A weekly bill counts once for each of its weeks in the month, and its row says how many are paid and shows the first that is not. Below come this month's bills, the months ahead, a calendar, subscriptions by yearly cost and suggestions. Recurring payments are suggested from repeated spending at the same shop in imported bank records, without an AI key. One subscription is one suggestion, whatever the bank calls it: bank names of the same shop with the same rhythm are joined, across accounts too, as long as they were not being paid side by side. Two that were, such as two plans at one shop, stay apart, and the bank's own wording tells them apart. So does one that begins more than two payments' time after the other ended, when no price of one is within twice a price of the other: it is another service, not the first one back. Where it does not, as with Apple, which charges every subscription under one name, price does, for shops whose name is known; each needs three payments at its price first, and two at the same price are not found. A new name, card or price a month later on about the same day is followed, so a student plan that becomes a full one stays one subscription. A name another bill already has is left with that bill. Weekly, monthly and quarterly patterns need at least three payment dates; annual patterns need two. Each suggestion shows its payment history and latest amount, and older patterns fold away under Looks stopped. When one looks like a new bank name for a bill you have, it says so and offers Link; a bill the bank has shown no payment for yet has to have the same price too; "Same as…" links it by hand to any bill, or joins it with another suggestion. Linking a newer payment moves the bill to its price, how often it is paid, its day and its account. Add makes it a bill; No dismisses it as not recurring, and a dismissed payment stays out of suggestions until it is shown again from Not active. You can add bills manually, edit them, and restore inactive or dismissed entries. The bill card asks for a name, which can be anything, an amount, a category and how often. The rest is filled in from the bank: the day and the account. A bill the bank knows by several names lists them with ticks, so a wrong one can be taken off; it stays off, and can be ticked again. Other bills from the same shop are listed under "Also from", each with Edit, and closing one goes back to the first. More holds the day, the name on the bank statement, the account, the budget line and the open credit card it pays off. A weekly bill typed by hand also asks when it last went out. "Stopped paying it" and "Paying it again" are in a bill's More menu. Last paid is the newer of the day it was ticked and its latest payment at the bank. Only active bills count toward the totals. Adding, editing, deleting or marking a bill paid leaves bank balances unchanged.

Paid is decided per period: a month, quarter or year, labelled by the bill's due date. A bill shows Paid only when a recorded payment covers the current period, so a bill ticked before any payment date was recorded shows Unpaid until it is ticked again. Marking a monthly, quarterly or annual bill paid records the period the payment covers, so a late payment for last month does not mark this month paid. A tick never covers the next period. Marking the bill unpaid returns that period to unpaid. In a linked card a weekly bill shows its next date rather than paid.

From seven days before a bill's next due date, a bill that is paid for the current period shows a "Paid 1 Nov early" item in its More menu on the Bills page. It records today's payment against that next period. Marking the bill unpaid then hands back only that early payment, so the current period stays Paid.

Editing a bill keeps the period its payment covers. Changing the due day or month keeps that period, including an early payment, and keeps the bill's tick. Changing the frequency never stretches a payment over a longer period, and never brings back a payment that was marked unpaid.

The calendar is the one on Today with bills alone. A month other than this one lists its bills underneath. In the month's table each bill shows one of four statuses, written out as well as marked: Paid, when that period is confirmed paid; Seen in bank, when a matching bank payment settles it, counted from up to a week before its due date (three days for a weekly bill); Late, for a past date with neither; or Due. Bills settled by a matching bank payment count as paid in the Bills totals and overdue alerts automatically. Bills that cannot be placed on a date are named beneath the calendar.

**Subscriptions, by yearly cost** lists each live subscription with its price, how often it is paid, a year's cost, and when it next renews. A price rise in the last year shows the increase and the month it happened. A part refund does not change the price; it comes off what has been spent. A share someone pays back does lower it. The cancelled count opens the list of cancelled subscriptions, with what each last cost and when it was last paid. Living costs such as rent and council tax are left out. The total reads a year and a month.

**Cash flow** shows money in, money out, kept and own money moved for this month, the last 3 or 12 months, a chosen year, or chosen dates. Income, spending and net come only from recorded payments, with confirmed transfers left out; recurring bills are not added on top. A chart of money in and out by month names the category behind an unusually high month. Where it went lists spending by category, as a table or a flow, with the smaller categories behind one row. Where it came from lists the payers. Category and payer rows link to those payments on Spending. Picking a year adds that year's review at the foot: best and dearest month, net worth at the start and end, the net worth step passed that year, subscription spending, the top merchant and payments to people, with a link to Shops. A year still running is marked as so far.

**Shops**, by year, has a year picker (the three latest years, earlier years in a list, or All) and one row per merchant: rank, category, visits, average, amount spent with its share of spending, and change on the year before where that year had spending, or "new". Amounts are gross: money in from a merchant, such as a refund, is not netted off and counts as money in on Cash flow. Payments to people are one row, "People, not shops", with a link to People; a payee hidden on People is listed as a merchant again. Shares are of all spending, payments to people included. Each merchant name opens its full history. A split payment counts here in full.

A quick failure loading finance profiles is retried automatically twice; if it still fails, or the database does not answer within 15 seconds, a persistent error offers “Try again”. A finance section that fails to display, or takes more than 15 seconds to load, offers “Reload page”, and its message says whether it could not load or ran into a problem. On a fresh open, and after a switch to another profile, each section says “Loading section…” until that profile’s data arrives, along with the lists read beside it: transfers and refunds, payslips with their bank matches and repayments, net worth history, hidden suggestions and student loan rates. A transfer never counts as spending, and no zero, “none yet” message, default rate or other profile’s figure shows before then. A list that takes more than 10 seconds stops holding the sections back: the notice names it as not loaded, and it fills in by itself when it arrives. The main data is still waited for; if that takes more than 60 seconds, the section offers “Reload page” too. A section whose file fails to download is tried once more automatically; if that try fails too, the error shows on that section only. If Finance itself fails, its error is a plain full-screen message: “Finance could not load.” after a failed download, or “Finance ran into a problem.” after a display error, with “Try again” and “Back to home”. Opening /finance again retries on its own. “Try again” first waits for any save still being sent, showing the loader, so Finance reopens with that save included. Both full-screen errors, Finance's and the page's, move focus to their heading when they appear.

When a data collection fails to load, saves are refused with a "Not saved" message instead of overwriting stored data. If a table fails to load after a profile switch, on the first load, or after a load that failed part-way, it shows empty rather than the previous profile's rows, and a notice at the top of Finance names what did not load (for example "Not loaded for Demo: bank accounts.") with a “Try again” button that reads everything again. The notice also names any of those lists that did not load, and Review says which transfer and refund lists did not. While the hidden suggestions list is missing, no suggested fix, refund match, budget change, insight or repayment match is offered, so one you dismissed does not come back, and Needs you says suggestions may be missing instead of “All caught up”. When the budget did not load, Finance says so rather than “No budget set”. A confirmed transfer, a dismissed pair or a matched refund shows as soon as it has saved, without waiting for the list to be read again. If nothing the profile owns loads, the notice says its finance data did not load and the figures stay hidden until it does. Budget categories and items, and goals and their contributions, count as one. Tax rates and other shared reference data are named only if they have never loaded since sign-in. A failed refresh of the same profile keeps its own last-loaded rows, and empty states for those tables say the data did not load rather than that there is none. A profile's reset to defaults clears settings and holidays for the current profile, plus the shared reference tables (recurring templates, credit bureaus, holiday defaults, and budget presets); accounts, transactions, budget, bills and goals are not affected. Reset asks for confirmation before proceeding.

Marking, categorising or editing a transaction or bank account saves only the rows you changed and only the columns you edited, scoped by profile. Deleting a transaction or account removes just that one by id, not a collection. If the database does not answer in time, the app says it could not confirm the delete and refreshes the list about 30 seconds later to show whether it went through. This ensures that rows added by a bank sync — which writes in parallel — are never removed by a save from a tab loaded before the sync ran. Goals, goal contributions, memberships, debts, credit scores, leave, budgets, recurring bills and investment holdings save only changed rows and columns. A budget category cannot be removed while it still contains items. Account saves wait for confirmation. Failed payslip imports stay available for retry. Replacing or removing a credit report or payslip checks for other references before releasing the old file. When another device loads an older page and edits it, your rows are not deleted or reverted. A bank sync keeps review marks and any category you set on an existing transaction.

High-confidence transfers between the owner's own accounts — credit card repayments, exact pairs where the bank or description names a transfer or the counterparty account, and single-leg movements to unambiguous investment/savings platforms (such as Trading 212, Kraken, Vanguard and Moneybox, including the "Trading TwoOneTwo" and "Payward" spellings), and, on the owner's own profile, single-leg payments to or from the owner by full name, by surname and initial when only a number or one of the owner's banks follows, or to one of the owner's accounts by its name ("To Boosted account") — are auto-linked at read time and excluded from spending and income automatically, with a collapsible audit list ("own money moving (auto)") and 1-click Undo. A third party paying the owner, a relative sharing the surname, and a different title ("Mrs D …") stay counted. Ambiguous pairs whose rows are not already excluded, cross-currency FX transfer candidates (within ±5% and two days), and remaining one-sided transfers appear in Review, and each can be confirmed, dismissed, or restored. Refund candidates (a merchant inflow within 60 days up to the original purchase amount) can be matched in one click to net out spending without mutating raw bank rows. A refund suggestion that was dismissed can be brought back from the "dismissed refunds" list under Refunds and fixes in Review. Settled bank-synced and statement-imported rows are trusted by default; Review and Needs you on Today track uncategorised exceptions rather than every settled row.

Bank-synced transfers are labelled "Transfers" rather than a spending category, and a category you change on a synced transaction stays changed after the next sync.

A transaction added by hand is dated the day chosen in its date picker, read in the browser's local time, and "today" is the current local day.

Spending loads the complete transaction ledger, however large, and draws 50 at a time with "Show more"; search, filters and bulk selection cover every matching transaction. A payment's or category's card opens Spending on the month it shows. "Select all on page" is a label as well as a checkbox, so tapping its text toggles the page's selection. Transfer links, transfer dismissals, one-sided transfers, transfers between profiles, payslips and their bank matches, net-worth history, goal contributions, investment activity and debt balance records also load in full, however many there are.

Payments lay out to the width of their list rather than the window: a card for each day when narrow, and from 560px a table.

Category rules, local ML, Review and Merchant Dossiers:
- The Kind filter on Spending offers "No category". Review's No category list groups payments with no category by shop, using the first two words of the shop after bank wording such as "CARD PAYMENT TO" or "THE", and skipping order and terminal references ("AMAZON.CO.UK*AB1CD2" groups as "amazon"). Each shop shows its payment count, total, an example bank description, and, when a rule would change more rows, how many rows it changes in all. Money in is labelled and can be filed as Income. A line states what share of uncategorised spending the listed shops hold. Filing saves a spend-only or income-only category rule. Transfers, whether linked by the owner or auto-linked, do not count as uncategorised.
- Known public brands show a budget group as their category: Food & Drink, Shopping, Transportation, Travel, Entertainment, Subscriptions, Home, Self Care or Other. Supermarket forecourts file as Transportation. A brand's bank, mobile, money, betting or venue arm (Tesco Bank, O2 Academy) stays uncategorised, as does a brand named by an everyday word when other words follow it (Apple Tree Cafe, Three Horseshoes). People, employers, banks and brokers are never filed from the brand list. Transactions still labelled with the old "Wants" or "Needs" buckets count as uncategorised and read "Uncategorised" wherever a category is listed. A budget group with one of those names is not offered as a category, and an unfiled row does not offer "Always file this shop as".
- A shown category is saved to the payment only once the owner accepts it or picks another. Category rules take precedence over the brand list, and a category the owner chose is never overridden.
- Every category picker (the payment panel, the File selected as menu, Add payment and the Rules dialog) lists each budget group, then its items, then Income, Business Expense and Other.
- Category rules keep their direction, account and amount limits after a reload. A rule saved from Review also matches bank text with reference numbers between its words (SUBWAY 44424-0 LEE).
- The payment panel offers "Always file this shop as …", with the count of past payments it would also change, and "Full shop history →" opens a lifetime Merchant Dossier (net spend, visit count, average basket, refunds, monthly spend chart, and full transaction history across all accounts).
- Review's "Your rules" section manages profile-scoped composable merchant category rules with pattern matching, optional direction (spending/income) and min/max £ bounds, target category, optional merchant rename, live match counts, and impact preview.
- An in-browser personal classifier learns locally from the profile's rows that carry a real category (zero external APIs). It guesses only from the merchant's own agreeing rows in the same direction, or from words that mean the same category across several different merchants ("parking", "bar", "petrol"). Towns that end the text of merchants of different kinds, payment wrappers such as PayPal, and order references are not evidence, and a brand's bank, cash machine or betting arm is never guessed. Two agreeing rows of the merchant's own, or a word four merchants share, fill uncategorised rows at read time without overriding manual edits or rules; thinner evidence is offered as a Transaction fix; with none, or evidence pointing two ways, it does not guess.
- Review's "Refunds and fixes" section surfaces refund matches (with full dates including year, excluding generic bank transfer descriptions) and bank-vs-history category disagreements with single-row or batch Not it, Match, Leave and Fix actions persisted per profile.
- A Rebalance card on Budgets appears when a category's spending has drifted from its budget for three months. It opens to show each new amount beside the old one, and changes them all in one press, or is put aside with Not now. It stays away, on Today too, while transfers fail to load.
- Deterministic insights, listed under Needs you on Today, surface duplicate same-day charges, recent subscription price hikes, upcoming annual renewals, and 12-month FX/bank fee leaks without requiring an AI key.
- Find or ask, in Finance's header, gives instant deterministic answers without a model for subscriptions, merchant spend, year-vs-year comparisons, ISA/Pension allowances (pension used is this tax year's employee and employer pension from your payslips, with a salary-sacrifice amount counted once and the 20% tax relief added under relief at source, each payslip worked out on the pension method in use when it was paid; when payslips show your pension but no employer share, the answer says how many, because the total may then read low), and net worth with zero AI key; its top-merchants answer ranks as the Merchants page does, leaves out payments to people, and uses the current year when none is named).
- The Net worth card on Net worth, under Accounts, shows what you own less what you owe, with its history over a month, a year or everything since 2020, the change over that time split into money saved and other changes, the student loan counted or left out, and what has been paid in towards the £20k ISA and £60k pension allowances this tax year.
- **Safe to spend** on Today is the lowest your current accounts reach before your next payday, after the bills the forecast places before then, less what your credit cards owe. It shows "—" until bills and transactions have loaded, or when no forecast can be made. A background refresh keeps its figure. A line beneath shows the sum (current accounts − bills before payday − cards). A card repayment set up as a bill is counted once: the part of a card's balance that a bill marked as paying it already covers, before payday, is not subtracted again, and the Owed on cards step notes "£x more is in the bills". A "Not counted" line lists overdue bills, bills with no date or amount, and bills paid from other accounts. Closed accounts are left out. The Find answer for safe to spend uses the same figure.
- Each night the database stores every profile's net worth: positive balances and investments with a known price, less overdrawn accounts and debts. With the student loan counted, the Net worth card shows these stored months where they exist and works out the rest.
- **Net worth milestones** are marked on that chart: reaching each new £10,000 level, going above zero, and the largest monthly rise. They follow the student loan switch.

### Plan

Plan is one page. An old link to Goals, Forecast, What if or Retirement opens it at that part. On a wide screen it stands in two columns.

**Put away each month** moves what all goals get together, shared as they are now, and shows what stays spare after needs and wants. Moving it changes every date on the page as a trial. Nothing is kept until Save, and Undo puts it back. Each goal's monthly amount is set here and is the one Budgets counts. On this page a line says how far the goals are above or below what the budgets leave.

**What if I spend** tries one sum in a month you pick. It says whether it fits, the first month it would, and what it does to the balance, the emergency fund, the goals and later life. Nothing is saved.

**Next 60 days** is the projected balance of the current accounts. It starts from today's balances, takes off each active bill not yet paid or seen in the bank and what is put away, and adds modelled take-home on each payday. It shows the lowest point, the first day below zero and what is left at the end, then each payment with the balance after it. Day-to-day spending is not included. Bills not confirmed, bills with no date, and bills paid from another account are listed, not counted. Pay that has already arrived is not counted twice. It says when pay is not set, or when transfers failed to load.

**Goals** are in the order they will be reached, each with its month, how far it is, what it gets a month and how late it would be. A finished goal's money is assumed to move on to the others, and the page says so. A row opens to change its amount, offers the amount that would make its date or a date it can make, and holds its start, its account, every payment in, a chart of them, Add money, Edit and Archive. One goal can be the emergency fund. Today and the goal's own card give the same dates.

**Later in life** shows, as estimates in today's money, when pensions unlock, what there is when you stop work, and the State Pension. Settings holds birth year, the age to stop, growth, National Insurance years, and the pension allowances.

Budget and recurring defaults are generic UK: Home section covers Rent, Council Tax, Energy, Water, Internet, Phone; Transport covers Car Insurance, Fuel, Public Transport; Entertainment includes 10 streaming services (Netflix, Prime Video, Disney+, Apple TV+, Sky, NOW, Paramount+, Discovery+, YouTube Premium, Crunchyroll); Subscriptions starts empty. Payslip employer logos are matched from experience and education rows by whole-word slug (with support for configured experience `aliases`, camelCase/unspaced compound names, and multi-word initialisms of 3 or more letters), longest match wins.

### Net worth

- **Accounts** — one row for each bank, with its logo, what is in it and what
  is owed; the two are never taken from each other. Pressing a bank shows its
  accounts under it, and a bank with one account opens that account. Accounts
  that share a name are told apart by the last four digits. Credit cards show
  how much of the limit is used. Each account says whether the bank keeps it up
  to date (Linked), used to (Not updating) or it is kept by hand (By hand).
  Closed accounts fold away in one row. A bank
  whose sharing has stopped or is about to says so, with Reconnect or Renew.
  Cash, what is owed and what that leaves are at the top of the list, with rows below for
  pensions and for cashback, which opens its yearly totals, monthly chart and
  a breakdown by bank, each bank one figure however many of its accounts it was
  paid into.
  - An account opens a card with its balance, sort code (`XX-XX-XX`), last four
    digits (`••1234`), age (from an optional opened date or the first payment),
    interest, limit or "Not known", scheduled bills, what was spent each month
    (or paid in, for savings), its latest payments, a total for each year, and
    a link to all its payments. Edit, Close account and Delete are there.
  - Adding or editing an account asks for the bank, the kind, the balance and
    the interest or the limit. A card asks what is owed. Sort code, last four
    digits, yearly fee, dates and what it is used for are under More. A linked
    bank account does not ask for what the bank keeps up to date.
  - Current and savings accounts take an optional interest rate (AER) from 0 to
    100. On bank-synced accounts the bank fills in the name, emoji and colour
    once; changes you make to them, and any annual fee or opened date you
    enter, are kept through later syncs.
  - A Santander credit-card credit with no merchant name, or only a country
    code as its name, counts as cashback when it is £50 or less.
- **Memberships** — what they cost in a year, then a row for each with its
  logo, tier or points, renewal date, fee and share of all fees. A row opens
  in place to show what it is used for, the cost a month, its payments where
  the shop is known, and Edit and Delete. A free one says "Runs out" where a paid one says "Renews".
- **Your credit** — every card's limit added up: what is used, in pounds and per
  cent, what is left, and a row for each card. A card with no limit asks for one
  on its row and is not counted until it has one. Good signs and warnings are
  worked out by fixed rules: use above or below 30%, a card nearly full, an
  overdrawn account, the average age of accounts, accounts opened in the last
  year, and a score that moved. With bureau scores saved it gives one word, from
  Weak to Very strong, marked as the site's own estimate. It says what it cannot
  see: missed payments, searches and the electoral roll.
- **Credit reports** — Experian, TransUnion and Equifax side by side, each
  against its own maximum, with the app its score is read in, the band in
  words and the change since last time. A row opens to a chart of its scores
  over its bands and every past score. "Log December" (the current month) saves
  all three in one form, each with an optional report file, a PDF or a picture.
- **Debts** — mortgages, car finance (PCP), cards and personal loans. Opens on
  total owed, monthly total and a debt-free year. One row per debt with balance,
  clear year and share repaid. Projections step forward from verified anchors
  rather than a floating balance; rate periods and PCP balloon payments are
  modelled. Drift against a real statement resolves to an implied annual
  interest rate through a numerical solver. Adding one asks what it is, who it is
  owed to, how much, the interest and the monthly payment; the balloon is asked
  for car finance on PCP, and dates, extra borrowing and notes are under More.
  Inline balance recording with a form
  showing the expected balance on that date and the gap against the actual
  statement
- **Student Loan** — opens on how the loan ends, cleared or written off, when,
  and what you pay until then. Beside it are what you owe, what comes off pay
  each month, in whole pounds rounded down as payroll takes them, and the interest rate. Six columns show what you owe over the
  years, in today's money or not; pressing one shows the sum behind it. Below,
  rows open in place: how the balance built up, paid and interest by month or
  tax year, month by month to the end, SLC's balances, borrowing and refunds,
  and rates and assumptions. With more than one loan there is a picker. A
  warning appears when the saved rate is not the one the rules give, when no
  published rate covers today, or when payslips do not match the pension
  setting. On a wide screen the picture stays beside the rows. The simulator is
  its own page, for any loan, course and pay; it saves nothing. When no course end date is saved, the page says the date it assumes and offers to add it.

  SLC charges Plan 2 interest at RPI during the tax year; the
  income-linked part accrues monthly and lands in a later month (typically 6
  after the tax year ends, editable as "Income-linked interest lands"). The
  headline builds the end-of-month figure from SLC's balance on its date, one
  item at a time: borrowing, refunds, interest charged (with its rate when one
  rate applied to every month), income-linked interest that has landed, payslip
  deductions up to the latest payslip, and an estimate from pay for months with
  no payslip. Income by tax year is derived from payslips and sets each year's
  Plan 2 rate.
  The simulator and inferred course end ignore draws with invalid calendar dates
  or non-finite amounts, while retaining valid negative and zero draws.
  Refunds and payments made outside
  payroll are recorded inline. Published rates editor stores dated rows for
  each rate change (from, RPI, cap, Plan 2 threshold, Plan 2 full-rate income,
  Bank Rate), and a notice appears when no row covers today — the yearly update
  step. Rate rows are matched at month end so threshold changes apply from their
  effective date. Interest is derived from published SLC rates, and the rate and
  write-off date each show how they were determined. Repayment thresholds and rates are the ones published for each tax year from 2020/21 to 2027/28. Plan 2 thresholds are held until April 2030, then rise with RPI each April. For a period no published rate covers, RPI is taken as 2.5% a year, the same as other prices, and can be changed. A dated Plan 2 threshold row saved for the profile still applies from its effective date. The course end date is
  inferred and carries the write-off boundary. Assumptions panel: inflation, RPI,
  income-linked landing lag, and the Plan 2 full-rate income (£ a year)

  With more than one student loan, each payslip's single deduction is divided between them: the plan with the lowest threshold takes up to the next plan's threshold, the next plan takes the rest, a postgraduate loan has its own 6%, and two loans on one plan share by balance.
  Repayments are worked out from current pay, from the current tax year onward, so a low-paid month earlier in the year does not lower the deductions after it. The year's income still sets that year's Plan 2 interest rate. Loan pay is gross less salary sacrifice when your pay settings say salary sacrifice, both in the projection and for payslip income; a payslip paid before a recorded change of pension method uses the old one. A note appears when the latest payslip's deduction shows a different pay basis from the pension type in Setup.

  Paid and interest shows, by month and by tax year, what was repaid, the interest added (including income-linked interest still to come), the net change in what is owed, and the balance. Estimated months and years carry an est. tag, and a lead sentence says what this month did.

  Checking SLC's figures compares recorded SLC balances with the model. For each pair of balances it works out the rate SLC charged and sets it against the model's rate. When SLC's rate is higher, it says whether a payslip deduction HMRC has not yet passed on, or income-linked interest the model expected to land by then, explains the gap. When borrowing is recorded, it rebuilds the balance from that borrowing and compares it with SLC's figure.

  Recording a balance shows the balance the model expects on that date, replayed from the previous reading, the gap against it, and the rate that gap implies.

- **Investments** — profile-scoped holdings, optionally linked to a broker or
  exchange account. Total portfolio, Paid in, Gain or loss and Return lead the
  page; the last three show a dash until there is a holding. An investment account's balance is deliberately described
  as uninvested cash so positions and cash cannot be counted twice. The
  importer never invents a price: a missing or non-GBP cost stays explicitly
  unknown and is excluded from returns until reviewed. Adding a holding asks its
  name, kind, shares, what was paid and the price now; a price left blank is kept
  as not known. The account and ticker are under More.
  **Update from Trading 212** reads the shares, prices and cash in that account,
  in pounds, and lists what would change, what is new and what is no longer held
  there before anything is saved. It shows on your own profile when it has a
  Trading 212 account

### Income

- **Money Hub** — a public comparison at `/thoughts/money-hub`, pinned on Thoughts, covering 41 cities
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
  Northern Ireland, Germany and the Netherlands. The UK uses the engine for the current tax year:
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

  Costs and exchange rates have no built-in market estimates. The page reads no finance, account or database records, and its inputs are not saved: leaving the page clears them.

- **Income** — Finance → Income opens this page at `/finance/income`. It has five sub tabs: Overview, Payslips, Calculator, Leave and People. Pay breakdown opens from Overview at `/finance/income/breakdown`. Its figures are masked while figures are hidden. A payment that is your pay is filed as Income by itself, unless you gave it a category; undo its payslip match and it goes back to what it was.
  - **Overview**: year tiles and monthly take-home bars: the last twelve months, every month named, with months still to come paler. It is the same chart as the month chart on Spending. A past month with no payslip shows as a gap, and extra pay appears only where a payslip line names it as bonus, overtime, commission or back pay. Also shows where pay goes, pay per period, recent payslips (with each employer's logo) and your setup. `Where your pay goes` prints each share of pay as a true percentage, so a tax refund can show take-home above 100% and income tax below 0%, while the bar stops at empty and full. On a phone, payslip amounts in the panel stay on one line, and the yearly figure under `Your pay, per period` does not wrap.
  - **Payslips**: a dense table grouped by tax year, calendar year or employer, with each employer's logo beside its name (a logo that fails to load is tried once more, then the employer's initials show instead). A payroll company linked to one job shows its own saved logo when there is one, otherwise that job's logo. Headline tiles cover the newest tax year or calendar year (or all time when grouped by employer); for the current in-progress tax year or calendar year, each tile's subtitle also shows an estimated full-year figure adding remaining unpaid months from Your setup. Choosing a payslip opens a panel from gross pay to take-home, with Open PDF and Delete. **Type one in** opens a card to add or edit a payslip, with a duplicate warning and an Edit that one action. While Finance hides its figures, the card has its own **Show figures** button, so the figures can be checked without closing it; each opening starts hidden again. A PDF attached there is read in the browser; a PNG or JPEG is kept, not read, so the figures are typed in. A new payslip takes the date, employer and figures from the PDF, and a second PDF resets untyped fields it does not find. On an edit only blank fields are filled; where a saved or typed value differs from the PDF, a note names the fields and **Use the PDF's values** applies them. When the newest payslip's PDF lists benefits taxed through pay that are not in the package, a note offers **Add to package**. **+ Add payslip** imports PDFs or a folder, with a list to check first. A payslip from a payroll or agency company keeps that company as its employer; a longer legal name is shortened to the matching job's name. One that is already saved, even under another employer, is marked with that employer's name and replaced rather than added twice; its note is kept, and so is any figure the file does not show, unless the file's own figures add up without it. When the pay date comes from the filename and another payslip is already in that month, the list says so and leaves the file unticked. A file that would overwrite a payslip it may not be is refused, with a note to type it in. **Match all** matches each payslip that has exactly one deposit of its take-home on its pay date. The payslip panel shows the matched deposit with Unmatch, or candidate deposits to confirm with That's it. **Re-read PDFs** opens the rescan dialog, which has the same **Show figures** button while Finance hides its figures. A student loan card shows the total repaid to date with the payslip count and the month it starts, a table of repayments by employer (payslips, average each, total), and this tax year's amount taken against what the pay owes, with a verdict of whether they match or differ and an estimated full-year figure while months remain.
  - **Calculator**: Standard or Yours, for any salary. Shows a one-line sentence of what each extra £1 keeps, where the pound goes, the effect of a £1,000 raise, and a try-a-change control. The card "What each extra £10k is worth" has a column for each £10,000 on top of your salary, filled as far as you keep it, with the sum in the fill and the new salary under it. Pressing one shows how much of it you keep, where the rest goes in £ and %, and what changes on the way, such as the point where your tax-free allowance starts to shrink.
    A **Watch** box lists what to look out for at the salary you typed: how far you are from the point where your tax-free allowance starts to shrink, or how much you lose and how much more pension would restore it; how far you are from the child benefit charge, or how much it takes back and how much more pension would clear it; and a childcare or marriage allowance cliff within £10,000. Under relief at source it shows what you pay and what goes in once tax relief is added.
    Inputs: employed or self-employed; England, Wales & NI or Scotland; the pension method (relief at source, net pay or salary sacrifice) and its percentage; a student loan (No loan, or Plan 1, Plan 2, Plan 4 or Plan 5, with a **Postgraduate loan too** toggle that combines with any undergraduate plan); children on child benefit; childcare support a year; and whether a marriage allowance applies. A **Try a change** list offers preset what-ifs such as Pension at 10%. It does not model savings, dividends, rent or gains, the pension annual allowance, employer National Insurance, Universal Credit or other benefits, or a partner's income, and it does not check childcare eligibility.
  - **Leave**: one open month of days to press or drag across, beside the list of what is coming, with the whole year beside it on a wide screen or behind a Year button on a phone. Arrow keys move between days. Leave tiles and plan rows follow. Suggested breaks book through the existing bridge builder. The plan headline says how many more leave days the plan uses, whether it also uses the birthday day, the days off it adds to what is already booked and the leave days left or carried over. The With this plan bar adds the plan on screen, with its preferences, to what is booked. A suggested break that joins booked leave, or another suggestion, shows only the extra days off it adds ("1 day of leave, 3 more off"), so the rows add up to the headline; one that builds on another suggestion says which. Days borrowed from next leave year count as leave. A booked break that crosses into the next leave year shows in both years, each with its own share of the leave ("3 days of leave, 5 from next year", then "5 days of leave, 3 from last year"); its days off count once, in the year it begins. The setup card's leave field is entered without bank holidays, shows "+ 8 bank holidays" beside it, and notes the legal minimum of 20 only when the figure is below it.
  - **Plan preferences**: the **Preferences** button in the plan header opens a card for the leave year on screen. Focus is Balanced, Long Christmas, Long Easter or Summer focus, each with a one-line description. Break style is Max days, Longer trips or Frequent breaks. Shortest break is any, 4+, 7+ or 9+ days off, and longest break is no cap, up to 5, 9 or 12 days; choosing a shortest above the longest clears the longest to no cap, and a longest below the shortest clears the shortest to any. Tap a month to prefer it, again to avoid it, and again to clear it. Keep back sets 0 to 30 leave days the plan leaves unbooked. Build onto booked leave is on by default; off leaves booked leave exactly as it is. Changes apply to the plan as they are made and are kept in this browser per leave year. Any set preference shows as a summary line under the plan headline, for example "Longer trips · avoids Dec". Reset returns every setting to its default. Plans cover the current and future leave years only. Suggested days in the months either side of the year follow that year's own saved preferences, carry-over and bank holidays.
  - **People**: "Who paid you, and what for". Lists the people who send you money, by name as the bank records it, with money in, money out, and median days to pay back, and a total still waiting. Shops and trades are left out by the words in their name, and a brand that is also a surname (Costa, Chase, Bolt) reads as a person when only initials follow it. It suggests which spend a repayment was for, from a split bill (two to six ways), several people sending about the same amount within three days, or an amount that is a share of a recent spend, within the last 60 days. Each suggestion is a notice at the top to confirm with a tick or dismiss with a cross; a confirmed split shows what is still owed on it, with a Settled action. Picking a person opens a panel with their confirmed links (which can be unlinked), their unmatched payments (each can be linked to a candidate spend), and a Hide action. A "hidden people" list under the table shows everyone hidden, each with an Unhide button, including those with nothing to show from the last year.
  - **Pay breakdown** (`/finance/income/breakdown`): salary to take-home by year, month, week, day and hour; a band table of how many pence of each £1 you keep in each slice of salary; and a table of your pay, days off and pension against this tax year's UK legal minimums. On a phone the legal minimum sits under each label instead of in its own column, and a figure too long for the card scrolls inside it.
  - **Tax years** (`/finance/income/tax-years`): what tax, National Insurance and the student loan took in each tax year, from the payslips or for today's salary under each year's rules, and the rates of every year from 2020/21 to 2027/28 with what changed in bold. The new year's rates start by themselves on 6 April.
  - **Setup**: Edit setup opens a card asking for salary, tax code, pension and student loan, with a live take-home line. The rest is folded into rows that show their answer: how the pension is taken (and, if that changed, the date and the method before it), region and tax-free pay, payday and hours a day, and leave (days, leave year, carry-over, buying leave before or after tax, and birthday day off). A row says "Needs fixing" when something inside it is wrong. The tax code sets tax-free pay; a code that cannot be read leaves it as it was, and the card says so. The tax year always follows the calendar. A "Tax rates" view, read-only, lists the income tax bands for the region, National Insurance and each student loan plan, with the user's plan marked.
- **Package items** — on Pay breakdown, the package list always shows, with **+ Add**. Each item opens a card to edit its name, its amount as £ a year or % of salary, and how it is taxed. Remove asks first. A Cash item is paid through payroll, so income tax, National Insurance and student loan come off it, and it stays out of salary take-home. A Benefit in kind is not paid; the tax on its value is taken from take-home as a `Benefit-in-kind tax` row. The breakdown shows pay per year, month, week, day and hour, and a **Take-home by income slice** card splits each slice of gross pay between income tax, National Insurance, student loan and pension.
- **Payslips** — stored with optional line items and viewable natively, with summary
  figures extracted from PDF in the browser. A PDF attached in the add or edit form is read in the browser when it is
  chosen, before saving; a PNG or JPEG is kept, not read. A new payslip takes the
  date, employer and figures from the PDF; an edit fills only blank fields and
  offers the rest. Employer logos are matched from experience rows. Payslips can be deleted from the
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
  matches and archived PDFs beside the figures. Refunds (negative tax, National Insurance, student loan or other deductions) show with a + sign. If payslips fail to load, the page says "Payslips did not load" with **Try again** and hides the add buttons.
- **Jobs** — with the Payslips page grouped by employer, each employer's row opens a job window. It shows the dates the job ran (part-month pay gives the day a job started or ended), and the About-page roles at that employer as a progression, with the salary runs under each. Where pay rose or fell 3% or more in a month that no About-page role starts, it asks whether that was a promotion and links to Experience & CV. The window then shows monthly base, your and the employer's pension, earned and take-home, recurring and one-off payroll items with pay above base, and a package breakdown. For the current job the package adds the benefits list, and on salary sacrifice its employer pension leaves out the sacrificed amount the payslip prints inside it. Months with no payslips show between employers, labelled with any degree on the About page that overlaps them, and About-page roles with no payslips are listed as such.
- **Holiday tracker** — Books full and half days of annual leave, sick leave, and a paid Birthday Day Off (+1 day that does not deduct from standard annual leave). When booking a single day, a Length toggle offers Full day, Morning, or Afternoon. Morning and Afternoon are disabled for weekends and bank holidays. On the calendar half a day is a lighter pill than a whole one. Entry lists and tooltips show "morning" or "afternoon". Month badges and allowance left reflect half-day deductions.

  Booking opens a card. Its calendar takes the first click as the first day and the second as the last; a click before the first day starts again. The First day and Last day fields sit under it, and a last day before the first is refused with a message. Bank holidays are marked and underlined, weekends are muted, and screen readers hear ", bank holiday" or ", weekend". A range that crosses New Year skips the bank holidays of every year it touches, so 21 Dec 2026 – 1 Jan 2027 counts 7 working days. A line under Days counted explains the count, for example "7 working days, skipping 2 weekend days and 3 bank holidays (25 Dec, 28 Dec, 1 Jan)". When the count differs from what the dates give, that line says "Saved as 8; these dates count 7." or "These dates count 7." and offers a Use 7 button. Changing a date recounts the Days counted field, so a typed count stays only while the dates do.

  Multi-day holiday bookings offer a one-click toggle to cover one eligible working day of the trip with the Birthday Day Off, saving one day of annual leave. A Birthday Day Off booked on a day inside an existing holiday is attached to it, taking that day (or half day) off the holiday's count; a holiday booked over an existing Birthday Day Off keeps the birthday and charges one less day; moving the birthday out of a holiday gives the day back. Attaching or detaching birthday leave preserves a custom holiday count, adjusting it by the birthday’s full or half day, and an invalid or insufficient count is refused. Deleting an attached birthday restores that amount to the first regular holiday covering its date. A holiday of a single working day cannot share its day with the birthday and is refused with a message. Sickness and birthday leave cannot cover the same half day, preventing double-counted leave.

  The calendar looks as the one on Today does: a break is one bar, bold numbers are the days that use leave, and a wallet marks a payday. A day picked there links to that day's card, and Book it off on a day's card opens Leave with the day picked.

  The Leave page has **Book leave** and **Record sick day** buttons. Pressing a day picks it for Book and Options, and Book is not offered for days already booked. The same working day cannot be booked twice, except as two different halves. Every booked entry has an **Edit** button that opens the booking card filled in, and Save replaces the entry. Changing only the name keeps its day count. A leave entry that holds a birthday day off cannot be moved off that day; move or remove the birthday first. Half-day sick and half-day birthday entries have no Edit; remove them and book them again.

  Configurable birthday leave usage rules: on the day (or nearest working day if it falls on a weekend or bank holiday), within ±1 week, within the birthday calendar month, within ±30 days, or floating anytime in the year, using day and month only (in UK `DD / MM` order, never storing a full date of birth) and highlighting the birthday and eligible booking window on the calendar.

  A year switcher allows viewing and planning any current or future leave year with UK bank holidays (including deterministic future-year calculation and weekend substitute bank holidays) and UK (`en-GB`, day-first, Monday–Sunday) date formatting throughout. The tracker opens on the leave year that today falls in, whose start is set under Leave year in Setup. The Previous year and Next year chevrons change only the year on screen. The tax year saved in Settings, which also sets the weekend and bank holiday counts behind the pay rates, changes only in Settings. Bank holidays for the year on screen follow the profile's region: UK bank holidays are stored in Supabase and refreshed quarterly from gov.uk, so the saved year reads from that table (falling back to deterministic calculation), and any other year is calculated for that region. Future years carry a note that these dates follow the usual rules and may change for one-off holidays or new rules.

  The leave planner's headline gives the best plan for the year, with its leave, the days off it buys, and what is left after, and a **Book all** button that books every recommended break. Each recommended break is a card with its dates, the leave it needs, the days off it gives, its efficiency, the dates to book and its return-to-work date, and a strip of its days: to book, booked or planned, bank holiday, or weekend. Breaks whose days overlap a recommended break are shown under it as "Or" rows, each with its own Book button. A break that needs more leave than is left cannot be booked, and says how many days it needs. Once the year's allowance is used, the planner says it is fully booked. Sick days are not counted against the plan.

- **Leave insights** — a section under the holiday tracker, shown once a year has leave booked. It covers each year with bookings, plus this year and next, and for each: allowance used and sick days, then leave booked into days off with efficiency (days off per leave day). A bar compares the booked figure with the booked leave plus the plan on screen, and with last year, and a line gives the best plan for last year's number of days. Each year lists its breaks with their efficiency, and names the best-value break. Warnings flag bookings that count twice against the allowance, and entries whose end date falls before their start. **Booked entries** lists the bookings in the leave year on screen under the breaks, each with its dates, days, an Edit button where the entry can be edited, and a Remove button that asks first. Removing a birthday day off gives the day back to the leave it sat in.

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
   provider failing does not make the others stale. A sync history popover
   beside "Sync All Banks" on Net worth lists each run with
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
2. **Statement import** (Add, then a statement file) — CSV, OFX and QFX parsed locally, preserving the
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

Section controls (filter bars) sit inside the card at its top. From 768px they pin as a frosted band, but only while they take at most a quarter of the card's height. Otherwise they scroll away with the content.

Shared form controls keep keyboard focus outlines inside their edges. Long
select and button labels wrap, and dialogs reserve a top strip for the close
button. Finance form fields stack on narrow screens; payslip lists and details
wrap long labels and values. The Watchlist search field keeps its placeholder
readable on narrow screens.
Long lists show in full and scroll with the card rather than in boxes of their
own: payslip history, published student-loan rates (the table keeps its sideways
scroll), a goal's contribution ledger. The 404 page uses the site frame, with the navigation menu.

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

Side sheets and dialogs close at once and return keyboard focus to the control that opened them.

The footer's copyright mark opens a dialog with Privacy and Credits tabs, focus
trap and Escape to close. The Privacy tab lists Cookies, Personal Data, Analytics,
Admin Sign-in and Copyright (the current year, the owner, and that all rights
are reserved) as fact rows with no section headings. Credits
shows an "Inspired by" label and three link cards. Both tabs fit on screen
without scrolling; on phones, type and spacing tighten, and in landscape the
credit cards align in one row.

The menu offers persistent Standard and Larger display sizes. Larger increases
text and controls while retaining ordinary browser keyboard navigation.
Every page fits its window in both, from a 320px phone to a laptop.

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

On some networks a connection to the site stops working about 20 seconds after it opens. The site moves to a new one before that, so in Chrome the next page or file usually loads straight away, also after a pause. When a page or file is due and nothing arrives for 3 seconds, it is asked for once more over another connection, and so is one whose request fails outright. On a slow connection that is still delivering files, files are usually asked for only once. This works once the site's offline worker is running, which it is not in a first visit's opening moments or on a direct visit with Data Saver on (outside the Watchlist).

The current page and saves take priority over automatic loading. For the
signed-in owner, the site prepares the selected Finance profile and Today,
the Watchlist library, Travel and Inventory in the background. It also
checks bank sync history for connected accounts. Opening
Finance early joins the load in progress and starts queued Finance reads
immediately. Other automatic loads wait while the current Finance or
Watchlist page fetches its initial data. Private Finance data stays in
memory and clears on sign-out.

On later visits, up to two other frequently opened pages join this first
group. Each needs at least two visits. The browser keeps small counts for
known pages separately for each owner, without timestamps or record IDs.
If storage is unavailable, the usual order still works.

After at least five seconds, the site prepares the remaining pages and
Finance sections one task at a time. It also loads up to four everyday
carry pictures from the image cache. Links includes link status.

The latest internal link you hover over, focus or touch gets priority.
Public visitors get this on-demand preparation only. The queue pauses
while the tab is hidden, the browser is offline or Data Saver is on, then
resumes when those conditions clear. A fresh public cache can serve a
reload without another request. The browser keeps up to 60 inactive
Discover recommendation pages alongside the separate offline Watchlist.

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
