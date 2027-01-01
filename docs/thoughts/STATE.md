# Thoughts state
Updated 2027-01-01. What is left is in [PLAN.md](PLAN.md).

## Now
- Pages with their own address, drafts and formatting (THO-F1, F2, F3) are built on `claude/voyagers-chart`. **Not pushed, and the database change is not on the live database.**
- Order of release: `20270102090000_thoughts_drafts_and_addresses.sql` first, then the site straight after. Without the change the new site cannot read Thoughts or Home's latest essay. Between the two, the old site reads but cannot add a piece.
- The change and its tests ran together on the local database and were rolled back: a visitor and a signed-in stranger read only published pieces.
- Tried in Chromium with invented pieces at phone and laptop width: publish, edit, a taken address, a reserved address, delete, an old `?open=` link, and a visitor refused a draft.

## Not checked
- The live database, a real piece, an iPhone.
- That the visit counter sends nothing for a draft: the rule has a test, and the counter's own script reads it, but no live traffic was watched.
