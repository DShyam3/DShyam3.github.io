# Photos plan

A small gallery of the best shots, separate from trip photos.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/photos/`.

## Next, in order

1. **PHO-F1**, full-screen viewing.

## Bugs

None is known.

A photo is up to three files, `gallery/`, `previews/` and `display/`; deleting it deletes all three.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| PHO-F1 | P1 | M | Full screen with arrow keys, Escape and swipe | nothing; the 2048px copy is there to use |
| PHO-F2 | P2 | S | Camera, lens, aperture, shutter, ISO and date under the photo, read in the browser on upload | nothing; place never shown unless typed. Camera and date are kept privately in `photo_camera_details`; lens, aperture, shutter and ISO are not kept |
| PHO-F3 | P2 | M | Albums | a table |
| PHO-F4 | P2 | S | Search, sort by date, several uploads at once | nothing |
| PHO-F5 | P3 | S | Group by camera and lens, matched to the camera in Inventory | PHO-F2 |
| PHO-F6 | P3 | M | Show a photo in its Travel city or trip | the shared links table |
| PHO-F7 | P3 | S | **Show less at once**, the last part: the card is the picture alone now. The camera and the date taken are saved on upload (`photo_camera_details`) but an opened photo does not show them | the owner agrees what an opened photo shows; built with this app's look |

## Where it is going

- **For taste:** Glass.photo, Darkroom, VSCO.

## Where it lives

`src/features/photos/`, on the shared collection system in `src/collections/`. Files: the public `photos`
storage bucket. Table: `supabase/schemas/15_photos.sql`. Camera and date table: `photo_camera_details`, created by
`supabase/migrations/20261226220000_photo_camera_details.sql`. Details are removed in the browser by
`src/lib/images/strip-metadata.ts`.

## Not checked

- A real iPhone photo or HEIC in Safari, and an upload to the real storage.
- Lens, aperture, shutter and ISO are not kept, so PHO-F2 as written cannot show them yet.
- A photo is up to three files, `gallery/`, `previews/` and `display/`. Any clean-up must take all three.
