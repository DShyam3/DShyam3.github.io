# News state

Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Where it stands

- NEW-B1 to NEW-B8 are fixed on the branch `claude/fix-news-bugs`. **Not on `main` and not live.** It is published together with the other apps' fixes, from the main chat.
- Before publishing, look up on hosted (read only; needs the owner's yes): that `news_sync_status` does not exist yet, the newest applied migration version, and that no enabled feed is without headlines. Such a feed would read "never synced" until its first good run.
- To go live, in this order: migrations `20261226200000` and `20261226201000`, then deploy `news-sync`, then the site. The new page reads the new table and column, so it must come last.
- After the deploy, run `news-sync` once and check `news_sync_status` has a fresh row per source. The first run reads about 150 Hugging Face configs; any left over drain on later runs.

## Still open

- NEW-B9, found while fixing NEW-B3.
- Headlines already stored keep the titles they were saved with; only new ones keep their tags.

## Not checked

- `config.json` from Hugging Face: that site is blocked where this was written, so the expert counts were tested on invented configs only.
- A real run of the new `news-sync`.
- On a real iPhone or in Safari.

## Checks

| Check | Date | Result |
|---|---|---|
| NEW-B1 to NEW-B8 | 2026-12-26 | Lint 0 errors, 0 warnings; typecheck; 4,848 tests; build; Impeccable 0 issues (3 advisories); `check:layout -- /news` at both sizes, 0 faults; failed reads and "Try again" seen in Chromium at phone width; both migrations and the schema file run on a scratch Postgres 16, a signed-in write refused |
| `news-sync` | 2026-12-26 | 127 Deno tests in `news-sync` and `_shared`; `deno check` on `news-sync` only, with the two web imports swapped for local ones because their hosts are blocked here |
| Review | 2026-12-26 | Reviewer (Opus) found 3 bugs and 5 risks: 7 fixed, not reviewed again; the eighth is NEW-B9 |
| Not run | 2026-12-26 | graphify, floorplan (not installed there); Deno checks of the other functions, which did not change |
