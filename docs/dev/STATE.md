# Dev state
Updated 2026-12-27. What is left is in [PLAN.md](PLAN.md).

## Last closed: one-button backup (SIT-F1)
On `claude/elegant-mccarthy-x2jil7`. **Not live.** It needs no database change and no function, only the site published.
DEV-F1 to F4 have been live since 2026-12-26.

## Next
1. After publishing, the owner presses it once on the phone and opens the zip from Files.
2. DEV-F6 with DEV-F8.
3. On the live `/dev` page: jobs list, a Run press and its cooldown, Room left.

## Not checked
- **The backup has not run against the real rows or on a real iPhone.** It was tried in Chromium at iPhone size on invented rows
  and files. Whether Safari, or the site added to the Home Screen, keeps a file saved this long after the tap needs one try;
  "Save the file again" is there for it. Putting a copy back has not been tried.
- Nothing on Dev was checked signed in on the live site.
- Watchlist Sync can start a full sync during a part run from Dev (known limit).

## Checks, 2026-12-27
| What | Result |
|---|---|
| Lint, typecheck, build, Impeccable, tests | 0 errors, 0 warnings; pass; pass; 0 issues (3 advisories); 5,056 pass |
| `check:layout -- /dev` | 0 faults, standard size |
| The zip | Opened by Python and by `unzip`, no fault |
| Review (Opus) | 6 findings, all fixed, not reviewed again |

## Suggestions awaiting the owner
- A departure-board look, with DEV-F6.
