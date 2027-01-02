# Thoughts state
Updated 2027-01-02. What is left is in [PLAN.md](PLAN.md).

## Now
- Pages with their own address, drafts and formatting (THO-F1, F2, F3) are live since 2027-01-01, `main` at `a32576a9`; [Pages](https://github.com/DShyam3/DShyam3.github.io/actions/runs/53217198484) passed.
- Hosted migration `20270102090000` is applied; its columns, constraints and access rule were read back. There were no pieces.
- Opened live as a visitor: the list, both fixed pages and an address with no piece, without errors.
- The change and its tests ran together on the local database and were rolled back: a visitor and a signed-in stranger read only published pieces.
- Tried in Chromium with invented pieces at phone and laptop width: publish, edit, a taken address, a reserved address, delete, an old `?open=` link, and a visitor refused a draft.
- On `claude/voyagers-chart`, not yet on `main`: a shared link to a piece shows its own title and summary (THO-F15). Built with an invented piece whose title held code and quotes, with a database that refused, and with none set.

## Not checked
- How a chat app shows a real shared link.
- Writing and publishing a real piece signed in; an iPhone.
- That the visit counter sends nothing for a draft: the rule has a test, and the counter's own script reads it, but no live traffic was watched.
