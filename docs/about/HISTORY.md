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
