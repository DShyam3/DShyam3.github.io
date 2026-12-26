# Photos state
Updated 2026-12-26. What is left is in [PLAN.md](PLAN.md).

## Now
- Branch `claude/fix-photos-bugs`, pushed. **Not on main. Not live.**
- PHO-B1 to PHO-B4 are closed in the tree, not shipped. Camera and date come off a photo in the browser before upload; a 2048px copy opens instead of the original; HEIC is refused where the browser cannot read it.
- **Migration NOT applied to hosted.** `supabase/migrations/20261226220000_photo_camera_details.sql` must be applied before the site is published. Until then a photo still uploads, but its camera and date are not kept and a warning shows.
- No server function changed.
- No live photo or record changed. The one stored photo has no copies and opens from its original.
- A photo is now up to three files: `gallery/`, `previews/` and `display/`. A clean-up must take all three.
- Next: PHO-F1.

## Not checked
- A real iPhone photo or HEIC in Safari.
- An upload to the real storage.
- The fixes made after the review were not reviewed again.

## Known
- Lens, aperture, shutter and ISO are not kept, so PHO-F2 as written cannot show them yet.

## Checks
Run 2026-12-26, on branch `claude/fix-photos-bugs`:

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | run, no errors |
| tests | 4,851 passed |
| `npm run build` | run |
| `impeccable detect src/` | 0 issues, 3 advisories |
| `npm run check:layout` | /photos at 5 widths and both display sizes, 0 faults |
| `npm run ship-check` | ran |
| reviewer (Opus) | no hole in an ordinary JPEG or PNG; the gaps it found in unusual HEIC, WebP and JPEG files, and in reading the camera from a HEIC with many formats, are fixed |
| migration | table, policies and triggers run in a throwaway Postgres 16 |
| stripping | sample files in all five formats compared pixel for pixel with originals: identical, no details left |
| browser | upload, wall, open and missing-copy fallback in Chromium against a stand-in backend; an Articles picture |
| `npm run typecheck:functions` | not run: no Deno here, no function changed |
| graphify, floorplan | not run: not installed here |
