# Travel plan

Blueprint: [TRAVEL_BLUEPRINT.md](../../TRAVEL_BLUEPRINT.md). Decisions that bind: [REHAUL_PLAN.md](../../REHAUL_PLAN.md) Part 1.

## Part 3 — Phase 8, the collections feature layer

### 8.F Travel

The detailed specification is [TRAVEL_BLUEPRINT.md](../../TRAVEL_BLUEPRINT.md):
searchable visited countries, a third-column city journal, dated trips and
confirmed city visits, reviewed Flighty file imports, favourites, city and trip
photos, and a portable backup. Flight records serve as import evidence, not a
standalone flight-statistics product; a connection never becomes a city visit
automatically. One exception, at the owner's request (2026-11-11): a country's
details show the owner four flight rows (flown and planned, most used
airports, first and latest flight), computed from airport codes through a
bundled OurAirports table. That is a readout on a record already selected, not
a flights page, leaderboard or badge, so the statistics rule otherwise holds. Undated legacy history is preserved. New imports stay private
until explicitly published.

Open now that it is live:

- Verify the public/private read boundary on production with a real
  published and a real private row, and one signed-in photo upload through
  `travel-photo`, checking the stored file has no EXIF or GPS (so far only
  signed-out requests and unauthenticated probes have run on production).

Later:

- Add a `travel-photo` delete route for reviewed, unmatched photos. Restrict it
  to the caller's prefix and recheck that no memory references the path
  immediately before removal.
- Thumbnails (blueprint): tiles load the full 2,400 px file; their links are
  already signed in one batch. No photo was stored on 2026-12-20, so this waits
  until there are photos. It needs the upload function to write a second, small
  file, and the storage read policy to allow it: that policy matches a memory's
  `photo_path` exactly.

- Connect a locally hosted photo library to the atlas. Keep originals on the
  owner’s device and let the owner choose which folders to index.
- Explore importing individual places from shared guides. Apple Maps and
  Google Maps links currently need to be pasted manually.

The blueprint also calls for typed links to existing records (a book read on the trip, a recipe tried
there) in place of the free-text link field; flight time zones, which the
Flighty export does not carry; and PDF itinerary templates, only once real
documents justify them. Passport and visa reminders remain deferred.
