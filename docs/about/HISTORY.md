# About history

Closed decisions and the reasons for them, oldest first. Append only. Nothing here is an instruction.

---

### About viewport composition — 2026-10-08

About keeps scrolling inside cards. A simultaneous multi-card composition needs
both width and height, so it is reserved for viewports at least 1280 × 700.
Smaller or shorter viewports select one card with a section switcher, preserving
reading space instead of shrinking every pane. At heights of 600px or less,
the selected card scrolls as a whole so its heading and controls cannot crowd
out its content. This closes the responsive composition decision for About;
Library remains planned.

### Private facts about a role live in Finance — 2026-12-26

Decision: the names a role's payslips carry, where they differ from the employer
on the timeline, are in `finance_payroll_names`, one row per role, for the admin
only. A role's own row is public, whole: the page shows some of its fields, but
anyone can read all of them. A check on `site_content` refuses the old field, so
a page left open from before cannot write it back.

The table has no profile: the roles are one set for the site. A role that is
deleted takes its names with it.

### The Lately row names only what is over — 2026-12-26

Decision: the row reads public rows, signed in or not, and says "last" and "latest" where the rows do not prove
"now". The city is the one added to the map last, not one from a trip: trips are private, and a planned one would
say where the owner will be. It waits 30 days, because a city is often added while still there.

### The Experience tab is a printed CV — 2026-12-26

Decision, the owner's: the look for this app (SIT-F26) is a printed CV with a timeline, on the Experience tab only;
the Overview keeps its cards. One entry a row, dates on the left, no boxes, and no two-column grid of entries: a CV
is read down, and two columns broke the order of the dates. Type and colours stay the shared ones.

### Each fact once, and no contact block — 2026-12-26

Decision, the owner's (ABO-F8): the book being read and the project being built are in Lately only, not on fact
cards too. The site index goes last, because it goes where the menu goes. A finished book and a finished project no
longer have a card: they stood in for the two that left.

Decision: no contact block (ABO-F4). LinkedIn, GitHub and email are already in the header and the menu, and the
page says nothing about availability, which the owner settled. The rest of the block would have repeated them.
