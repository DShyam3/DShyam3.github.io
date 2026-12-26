# Beliefs history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### The database keeps the earlier wording, not the page: 2026-12-26

A trigger on `beliefs` files the old wording in the same statement that saves the new one. Two requests from the
page could half fail and lose it. What changed it has to arrive in that statement too, so `beliefs.change_note`
carries it and the trigger empties it, or refuses it when the wording is the same: it belongs to the wording that was replaced, not to the belief.

`belief_revisions` has no right to update or delete, not even for the owner. Its rows go only when the belief does.

Only a new wording makes a record. The reason and how sure are copied into it as they stood, but changing them
alone keeps nothing: filling in a reason for the first time is not a change of mind.

`worded_at` is empty for beliefs saved before this. `created_at` was not copied into it, because nobody knows
whether they were reworded since.

### A private page is searched only on itself: 2026-12-26

Every other list with a search box is also in the site-wide search, and keeps its search words in the address.
Beliefs does neither. The browser keeps addresses after sign-out, and the visit counter, an outside service, reads
them. Both follow from `adminOnly`, so the next private collection gets the same.

### Three in any 90 days: 2026-12-26

"Look again" counts answers in the last 90 days rather than storing a round. Offering the next three as soon as
three were answered would work through the whole list in one sitting.

### A belief can be public, one at a time: 2026-12-26

The owner chose a switch on each belief over one for the whole page, and chose what a visitor may read: the
wording, its source, why, and how sure. This replaces the rule that a belief became public only by being written
again in Thoughts.

Visitors read the same table through a policy (`is_public`) and a grant that names six columns. A second, public
table would have been a copy to keep right. A column added later is private until the grant names it. Visitors get
the surest first, because the order the owner sees would tell which is newest.

The page has `noindex`: the owner asked for visitors, not for search engines. Remove it from the app list to change
that. The app is in everybody's menu, also while nothing is public.

### Reasons and certainty are kept too: 2026-12-26

This replaces "only a new wording makes a record" above; the owner asked for it. The trigger files the whole old
version when the wording, a reason already given, or a certainty already given changes, and when a belief is given
up or taken up again. What was filed is shown by what the next version changed.

### Giving up a belief keeps it: 2026-12-26

Deleting takes the history along, and a changed mind is the most useful part of it. `retired_at` marks it instead.
A check in the database refuses one that is both given up and public.

### The look: a commonplace book: 2026-12-26

Chosen by the owner over crossed-out drafts and words set in stone. One column, because beliefs are read, not
compared; edit and delete are inside the opened entry.
