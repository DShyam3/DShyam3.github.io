# Photos plan

A small gallery of the best shots, separate from trip photos.
What it does today is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/photos/`.

## Next, in order

1. **PHO-F5**, group by camera and lens.

## Bugs

None is known.

A photo is up to three files, `gallery/`, `previews/` and `display/`; deleting it deletes all three. An upload that breaks off half way can leave the smaller copies behind; Dev's file review lists them.

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| PHO-F3 | P2 | M | Albums | a table |
| PHO-F5 | P3 | S | Group by camera and lens, matched to the camera in Inventory | nothing |
| PHO-F6 | P3 | M | Show a photo in its Travel city or trip | the shared links table |
| PHO-F7 | P3 | S | **Show less at once**, the last part: the card is the picture alone now. | the owner agrees what an opened photo shows; built with this app's look |

## Where it is going

- **For taste:** Glass.photo, Darkroom, VSCO.

## Where it lives

`src/features/photos/`, on the shared collection system in `src/collections/`. Files: the public `photos`
storage bucket. Table: `supabase/schemas/15_photos.sql`. Camera and date table: `photo_camera_details`, created by
`supabase/migrations/20261226220000_photo_camera_details.sql`; lens and settings by `20270102100000`. Details are removed in the browser by
`src/lib/images/strip-metadata.ts`.

## Not checked

- A real iPhone photo or HEIC in Safari, and an upload to the real storage.
- Camera details from a real phone's file; they are read from invented ones in the tests.
- A photo is up to three files, `gallery/`, `previews/` and `display/`. Any clean-up must take all three.
