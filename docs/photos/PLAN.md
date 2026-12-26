# Photos plan

A small gallery of the best shots, separate from trip photos.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/photos/`.

## Next, in order

1. **PHO-B1 before another phone photo is uploaded.**
2. **PHO-F1**, full-screen viewing.
3. **PHO-B2 and PHO-B3**.

## Bugs

Found by reading the code on 2026-12-25. None is fixed.

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| PHO-B1 | P1 | M | **Camera details must come off a photo before it is stored**, as Travel already does. On 2026-12-25 no stored file had any | `src/lib/storage.ts`, `photos.tsx`. Reuse the approach in `supabase/functions/travel-photo`; keep camera and date in private columns; add a line to `SECURITY.md` |
| PHO-B2 | P2 | S | An iPhone HEIC opens blank outside Safari | `src/components/cards/CardDetailDialog.tsx:246` |
| PHO-B3 | P2 | S | Opening a photo loads the original, up to 50 MB | same file. Show a mid-size copy; keep the original for the download |
| PHO-B4 | P3 | S | Suspected: a HEIC is refused when the browser gives no file type | `src/collections/components/EntityFormDialog.tsx:357` |

Files that outlive their record are a site bug, SIT-B2 in the [site plan](../site/PLAN.md).

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| PHO-F1 | P1 | M | Full screen with arrow keys, Escape and swipe | PHO-B3 |
| PHO-F2 | P2 | S | Camera, lens, aperture, shutter, ISO and date under the photo, read in the browser on upload | PHO-B1; place never shown unless typed |
| PHO-F3 | P2 | M | Albums | a table |
| PHO-F4 | P2 | S | Search, sort by date, several uploads at once | nothing |
| PHO-F5 | P3 | S | Group by camera and lens, matched to the camera in Inventory | PHO-F2 |
| PHO-F6 | P3 | M | Show a photo in its Travel city or trip | the shared links table |

## Where it is going

- **For taste:** Glass.photo, Darkroom, VSCO.

## Where it lives

`src/features/photos/`, on the shared collection system in `src/collections/`. Files: the public `photos`
storage bucket. Table: `supabase/schemas/15_photos.sql`.
