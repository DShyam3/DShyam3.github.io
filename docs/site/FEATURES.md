# What Site does

## Look

Every page shares one theme, Voyager's Chart: an old sea chart read on a retro
instrument. By day the page is coffee-stained paper with dark brown ink. By night
it is the same chart by candlelight. Gold marks rules and edges, and wax red marks
the main action on a page. Whatever is chosen in a row of tabs or filters is a
solid ink pill. Cards are plain paper with large
rounded corners and a soft shadow. Each app has a colour of its own: it is on the app's icon
in the menu, and fills the place of a picture that an item does not have. Menus, dialogs, messages and tips are frosted
glass, so the page shows faintly through them; they turn to plain paper for
anyone whose device asks for less transparency or more contrast.

Headings are in Doto and everything else in Space Mono, in sentence case. All
icons come from one pixel-drawn set. Emoji picked for a category or a list print
in the same ink as the words beside them; brand logos keep their own colours.

A striped chart rule runs under the header and above the footer. Pictures made of
typed characters appear in a few places: a galleon on Home and while an app opens, and
a sea serpent on the 404 and error pages.

Charts share one style. Amounts are columns of small ink squares, shares and
progress are rows of ticks, and money labels are short. Shares are never pies.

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
subtitle. The page title is a keyboard-reachable button that opens sign-in, or sign-out when signed in. On a phone, below 768px, the header
and footer are each one row: the header keeps the avatar, the page title, a
search button, the App Switcher menu, and the theme toggle; social links sit
inside the menu panel below 700px. The menu lists Dev for the owner, and fits a phone's screen
without scrolling; on a small or sideways phone its list scrolls inside a still frame.

From 768px wide, a collapsible left rail lists all available pages under one
flat `Apps` list (plus `Dev` for signed-in admins), with Display size (`Standard`
or `Larger`), Wide layout (`Auto` or `Centered` on ultrawide displays), and
Search buttons alongside an interactive dot-matrix sphere that opens Search on
click. The rail's own arrow collapses it into a compact icon-only strip, while
the header's grid button hides the sidebar completely into standalone focus mode
(both remembered in the browser), `?standalone=1` on any app URL hides the sidebar on opening (`?standalone=0` shows it), and once the sidebar is shown it stays shown. A search
bar sits above the footer. The theme toggle is a small brass porthole over the sea,
with the sun and the moon on one turning dial and a cord hanging under it. Pulling the cord
turns the dial: the sun sets as the moon comes up. Letting go early swings it back;
otherwise it finishes its one half-turn and stops. A click or the keyboard
turns it too — header controls share
a morphing tooltip, notifications across sign-in, saves, and errors route
through one stacked toast tray, and shared dot-matrix labels, command-menu
counts, travel itinerary headings, and the footer clock use dot-matrix lettering
and digits; the travel counts on Home use the site's clear data typeface.

From 768px wide, a selected record opens in a pop-up card in the middle of the
page, as tall as its content. On a phone it opens as a drawer from the bottom.

**Search** opens with ⌘K (Ctrl+K elsewhere) or any search button. It lists the
`Apps` with their coloured icons and provides quick actions to switch between
Light and Dark themes, switch between Standard and Larger reading sizes,
show or hide the apps sidebar (standalone mode), and sign in or out. Dev Status is listed for the owner. From two characters it
finds records in every app the visitor can open, under the app each is in:
the lists, Photos included, with their notes; films and shows, and, once
Watchlist has been opened on the device, the people in them; countries, cities with their memories, trips and
bookings. Words match in any order. A result found in a note shows the words
around it. Each app gets a fair share of the twenty results and says how many
it has. Picking one opens that record. Inventory is searched by name and brand only, as its private details stay out of search. Beliefs is private and is searched only on its own page.
Finance shows nothing here: the owner gets a row that carries the words to Finance's own search. Search
reads stored rows only and answers no questions.

On the opening splash, ⌘K (Ctrl+K elsewhere) closes the splash at once and opens
the palette. Holding the keys does not toggle the palette on each key repeat.

In the palette, Tab stays within it and typing stays in the search field. Up
and Down move a highlight
through the apps and then the results, wrapping at either end. Enter opens
the highlighted result and Escape closes the palette. Closing the palette or the
inspector sheet returns focus to whatever opened it.

A record in a list app has an address of its own. Opening a book, a recipe, an
item or a photo puts it there, so the link can be shared or saved, Back closes
it, and the palette and Home's *Lately* row open the record itself. A link to one
that has gone says so and shows the list. Beliefs is private and keeps none.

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
the close button, clears the selection. Below 768px wide the inspector is a
swipe-to-dismiss bottom drawer.

**Install.** The site has a home-screen icon on iOS. Its web manifest gives
installable icons at 192px and 512px, and a maskable 512px icon.

With browser storage blocked, the site opens and keeps nothing.

## Addresses

Each public page answers at its own address, with its own title and link preview. A private address opens through the not-found page. The site map is made from the app list and leaves out private pages.

## Collections

A failed list load offers a retry. The site confirms edits and removals against
the saved record. A changed add or edit form asks "Discard your changes?" (Keep editing or Discard) when a tap outside, Escape or its corner button would close it. Cancel closes it at once, and an untouched form just closes. Deleting a record, or replacing its picture, deletes the uploaded file and its smaller copies unless another record names it; an upload from a form that closes without saving is deleted too. Retrying a failed form submission reuses the uploaded picture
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
dropdown. Search takes words in any order and across fields, as ⌘K does. Search and filters appear where the collection supports them. Admins
can add, edit and remove items; Inventory’s EDC view keeps its Edit EDC action. Emptying
an optional field in the edit form removes its value. An empty list tells only the owner to add one.

Media cards show the category badge on the artwork, truncating rather than overlaying text. Admin edit and delete buttons are in the opened card on a phone or a touch screen. With a mouse they sit in a row beneath the card text, shown on hover or focus.

A long list starts with twelve cards and a "Show all" button that shows the count. Inventory shows every item at once. On a phone, the filters fold into one Filters button that names the choice in use. An empty section is left out.

Search and filter controls wrap into available space. Cards keep readable widths
as the number of columns changes.

A collection card's detail, and an EDC card's, opens in the workspace inspector
(see Workspace shell). The image sits above the details, no taller than 14rem,
and the details scroll within the inspector. Admins edit and delete a collection
record from its detail as well as from the card.

In an opened record, an underlined name opens the list from the top, narrowed to what shares it: an author, a genre, a brand, a category, a status, a skill, a tag or a place. An author, a brand, a skill, a recipe's style or a photo's place goes through the search box, which also finds the word inside longer ones. The filter or search it set shows, so it can be cleared, and Back returns to the record. A name nothing else shares stays plain.

A link field in an admin form takes only an `http`, `https` or `mailto` address, and the form refuses any other value. A saved address of another kind shows without a link. Images uploaded to a collection must be JPEG, PNG, GIF, WebP or HEIC files, judged by their contents rather than their name. A picture address may start with `https://`, `/` (a file on this site, such as `/image.png`) or `data:image/`.

A stored image that stops loading shows the collection's placeholder tile, the
same as a record that never had one. An admin also sees "Image no longer loads.
Edit to replace it." on the card and in the detail. Watchlist posters and EDC
cards do not show this notice.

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

If the owner check fails, it is tried twice more. Then a notice offers Try again, and Finance, Dev and Beliefs say "Could not check that this is you" instead of going Home.

Signing out also removes the owner's remembered Finance views, page-visit counts and saved streaming services from this browser. The leave planner's choices and Watchlist marks not yet sent stay, because this browser may hold the only copy.

## Interactions

The theme toggle switches between light and dark mode. A theme picked from the toggle or ⌘K is kept for that tab's session, and other tabs, open or new, follow it until the next 7am or 7pm. Supported browsers
crossfade the page between palettes over 350ms; other browsers switch at once. With
reduced motion the dial jumps to its new place.

Finance charts draw their grid lines, axes and reference lines in the current theme's colours.

Explanations open from an ⓘ beside a heading or figure: a popover anchored to it on a pointer, a bottom drawer on a phone. Hovering does not open them.

From 700px the header's "+" button opens the social links to its right; between 700 and 1023px the page title fades out to make room. Below 700px there is no social button, and the links sit at the foot of the menu panel. On phones the header stays one row: the page title wraps between words beside the avatar and the controls.

Every route's content sits in one "middle card" between the fixed header and footer. The card is the page's only vertical scroller. From 768px wide it has a fine border, 24px corners and a quiet tint. Below 768px there is no frame and the ordinary page gutter is the inset.

Section controls (filter bars) sit inside the card at its top. From 768px they pin as a solid band, but only while they take at most a quarter of the card's height. Otherwise they scroll away with the content.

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

Everything that scrolls has the same scroll bar: a slim rounded pill in the
border colour with no track, darker while the pointer is over its box. Phones
and tablets keep their own, which fades away.

Dialogs maintain rounded corners and a gutter at all screen widths. A dialog
body that scrolls shows its bar, which on dialogs with the default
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
checks bank sync history for connected accounts. If six Finance requests are
already running in the background, a waiting transaction list loads next.
Opening Finance early joins the load in progress and starts queued Finance reads
immediately. Other automatic loads wait while the current Finance or
Watchlist page fetches its initial data. Private Finance data stays in
memory and clears on sign-out.

The other apps' lists follow, with Dev's page and the first pictures of each
collection: two dozen at most, the book being read first. They wait while the
page being read is still loading, and stop while the tab is hidden.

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

## Proposed · Ask the site

A chat for the owner was built in October 2026 and never released. It is not on
the site: the branch was deleted on 2027-01-02, and this is what it did.

- **Where:** an Ask control in the header, and a button in the menu on a phone.
  Only a signed-in admin saw it, and only when the server held a model key.
- **Finance:** what is left this month, income, net worth, debts, days to payday,
  a what-if spend, alerts, goals, and cash flow for a month or a range. Averages
  used complete months only, and partial totals said so. It answered only with
  the Finance page open.
- **Inventory:** a search by words or category, with owned and wanted things
  totalled apart, and a PC's parts with their total.
- **Watchlist:** films, season premieres and episodes coming out between two dates.
- **Limits:** it read and never changed anything. Each answer named what it was
  read from. The conversation was forgotten on sign-out.

It was never tried with a real model. How it was built, and what was left to
decide, is in the [history](HISTORY.md#ask-the-site-was-built-never-released-and-set-aside--2027-01-02).
