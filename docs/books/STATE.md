# Books state

Updated 2026-12-26.

Branch `claude/fix-books-bugs`, head `1d84bf3`, pushed to origin.
Not merged into `main`, not published. The live site does not have it.
Closed on this branch: BOO-B1, BOO-B2, BOO-B3.

Checks on 1d84bf3, 2026-12-26:
- lint 0/0, typecheck exit 0, vitest 4841 passed, build ok
- impeccable: 0 anti-patterns (3 advisory, in global CSS, not Books)
- check:layout /books: ok at 320, 402, 820, 1024, 1512px, default and `--larger`
- ship-check ran, no findings in Books; typecheck:functions not run (no functions changed)
- All three clicked through in a browser with invented rows and no backend
- graphify and floorplan not refreshed: neither is present in the cloud checkout

Unverified:
- Open Library description fetch: mocked tests only, not the live service
- Not checked signed in on the live site
- Books already saved without a description were not backfilled

Next: owner approval to merge into `main`, then delete this file.
Blockers: none in the code; the merge waits on the owner.
