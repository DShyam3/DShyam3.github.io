# What Links does

Links are organised into categories: All, Dev Setup, Websites, iPhone, iPad, Mac.
They stand newest first, or A to Z.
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

Each saved web link is checked once a day, at 04:40 UTC; `mailto:` links are not checked and never show as failing. A link is failing after three failed checks in a row. A check fails when the final address, after up to five redirects, answers with a status outside 2xx, or does not answer at all: the domain does not resolve, the connection fails or times out, there are too many redirects, the address is not a web address, or it points at a private network address. Responses of 401, 403, 429 and Cloudflare bot challenges count as working. Only the signed-in owner sees the results. While any link is failing, the Links toolbar shows "N links failing"; it opens a list of each failing link, the reason, and the day it began failing, and each row opens the link (a drawer on a phone, a popover elsewhere). If no link is failing but a link has not been checked for over two days, or the check has never run, the button reads "Link check stalled" and says so. A link whose address is edited starts again from zero. Visitors see none of this.

Saved links with exactly the same URL share a check within a run. Each keeps its own failure history. [Dev](../dev/FEATURES.md) shows how many non-mail links have been checked at their current address.

In the admin add and edit form for a link, the URL field comes first. Pasting a web address into it, or leaving it after typing one, reads that page's head tags and fills an empty Name and Description. A home page gives its declared site name; other pages give their title with the site name removed. The description comes from the page's Open Graph or meta description tag. A line under the URL field says what is happening: "Reading the page…", then "Filled in from the page.", "The page gives no name or description." or "Couldn't read that page. Fill in the name and description yourself." Text the owner typed is never overwritten. If the address changes, values the fill put in follow it. `mailto:` and other non-web links are not read, and an edit whose address is unchanged is not read again. The icon fills from the address. When the address moves to another site, the old site's own icon is replaced; an uploaded icon, or one from anywhere else, is kept.

While the owner types or pastes an address, the form says when that page is already saved, with its name and category. It sees past http or https, `www`, a last slash and the tags that sharing adds. It does not stop the save, since one app can belong under both iPhone and iPad.
