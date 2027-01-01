# Travel plan

A world atlas of places visited, a journal of trips and flights, and a planner for the next one.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md) and the full specification in [BLUEPRINT.md](BLUEPRINT.md). Priorities and
sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/travel/`.

## Proposed order for review

The six groups organise related work. Confirm the next step with the owner before coding or fixing anything. The proposed sequence starts with days away, private trip purpose and backups (TRA-F21, TRA-F30, TRA-F3), then flight-based stay suggestions (TRA-F2). Review Record mode (TRA-F34) before the wider mobility hub (TRA-F27, TRA-F31). The remaining groups can share those results.

Completed trip dates are enough for the first days-away total. Country nights need confirmed stays. Neither a birthday nor a passport is required to count days away.

| Group | Already on main | What can share work |
|---|---|---|
| 1. Days away and purpose | [Trip dates and completion review](../../src/features/travel/TravelJournalWorkspace.tsx), [About facts](../../src/features/about/FactCards.tsx), journal backups with photos and tracks | Count dates once for Trips and About. Use the same calculation for work and personal trips. Extend the existing backup to cover private records. |
| 2. Dated visits and imports | [Flight and calendar review](../../src/features/travel/TravelImportDialog.tsx), [confirmed city visits](../../src/features/travel/journal-summary.ts) | Review suggested stays once. Use confirmed stays for nights, map shading and Europe totals. |
| 3. Global mobility and stay limits | Country search and details, dated visits, trip planner and atlas | One set of sourced rules for all travellers, documents, comparisons and map views. Review border dates separately from city visits. |
| 4. City Guides and trip planning | [Planner](../../src/features/travel/TravelPlanner.tsx) with three-step place entry, Notes review, individual map links, pins, a day plan, preview and packing | Group saved stops and favourites without copying them. Extend one import review and one scheduling flow. |
| 5. Atlas, Wrapped and passport | [Atlas](../../src/features/travel/globe/DotMatrixGlobe.tsx), [Wrapped](../../src/features/travel/TravelWrappedDeck.tsx) and the [souvenir passport](../../src/features/travel/TravelPassport.tsx) | Reuse recorded journeys and confirmed stays for milestones. Extend links from the existing country, city, trip and item views. |
| 6. Stories, photos and replay | [City albums](../../src/features/travel/TravelJournalPanel.tsx), [local heatmap](../../src/features/travel/TravelPhotoMap.tsx), [replay](../../src/features/travel/JourneyMap.tsx) with Follow and transport markers | Use one dated trip sequence for the journal and replay. Folder indexing and recording a video each need separate work. |

### Counting once

- **Days away** include UK trips, departure and return. Count overlapping dates once through today. Work and personal dates can overlap, so calculate the overall total independently. Flag incomplete date ranges and leave planned and cancelled trips out.
- **Nights and country badges** use the overnight rule. Check dated visits before suggesting a badge change. Preserve undated history. A connection can appear in flight statistics without creating a stay.
- **European days and Schengen days** answer different questions. A same-day border crossing may count even without a night. Review actual entry and exit dates, including gaps and exemptions, before estimating a return. Never turn missing history into a full allowance.
- **Private details** include purpose labels and the optional birthday used for Life in days. Keep the birthday on the device. The entry guide needs no document numbers. Expiry reminders belong to [Life Admin](../ideas/PLAN.md), separate from the souvenir booklet.

## Bugs

No open bug rows. See the verification list below.

## Features

### 1. Days away and purpose

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F21 | P1 | M | Show days away this year and all time, annual share and a private Life in days view in About. Later, show nights by country and year and shade the atlas by nights. | Use completed trip dates now. Only the country breakdown needs confirmed stays. About reads the result without copying trips. |
| TRA-F30 | P1 | S | Label trips Work or Personal privately. Show days by purpose and open the first dated, completed work trip. Keep older trips unclassified until labelled. | Use TRA-F21 for each group. Reuse that milestone in Wrapped and include labels in TRA-F3. |
| TRA-F3 | P1 | M | One backup including saved pins, packing lists and private trip purpose. Restore the journal and these records together. Keep older archives readable. | Reuse the existing archive and Inventory references. Exclude device-only information. |

### 2. Dated visits and imports

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F2 | P1 | M | Suggest stays between flights and let the owner confirm dates and places. Skip duplicates and connections. | Use the existing trip review and city visit editor. A completed flight alone cannot confirm where the traveller stayed. |
| TRA-F18 | P2 | S | **"How I count"**: the owner's rules in a few words beside the country count, for visitors too. First rule: "Only if I slept there" | nothing |
| TRA-F19 | P2 | S | For the owner, a list of counted countries whose dated visits show no night there, to keep or remove | a visit's dates; an undated one is never listed |
| TRA-F4 | P2 | S | Review and apply changes to previously imported flights. Preserve owner edits. | The importer already finds unchanged rows and fills missing metadata. Share import identity with TRA-F5. |
| TRA-F5 | P2 | M | Undo a selected import without removing earlier records. | Record import identity and separate inserted rows from subsequent edits. |
| TRA-F12 | P3 | M | Real flight times across time zones | zones, which Flighty does not export |
| TRA-F17 | P3 | M | PDF itineraries | only once real documents call for it |

### 3. Global mobility and stay limits

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F27 | P1 | M | Track geographic days in Europe separately from Schengen and other country or shared-area stay limits. Estimate days used and remaining, the last day of a proposed stay and earliest return for a chosen duration. Allow optional custom limits. | Review entry and exit dates, gaps, exemptions and the applicable rule from TRA-F31. Count each day once per allowance across documents. |
| TRA-F31 | P1 | L | [Worldwide mobility hub](FEATURES.md#proposed--worldwide-passport-and-travel-hub) with a private document profile, worldwide directory, purpose-specific rankings, citizenship and status comparisons, opportunity finder, anonymous group planning and atlas views. | Share verified rules, dates and source coverage across views. Check each leg of a trip. Reuse TRA-F27 for time limits and Life Admin for reminders. British passports and OCI are examples among many. |

### 4. City Guides and trip planning

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F20 | P1 | M | Browse saved places and journal favourites together by city, category and visit status. Schedule multiple unassigned stops on one trip. | Reference the original records. Keep private plans private and preserve each favourite’s visibility. A saved pin alone does not prove a visit. |
| TRA-F15 | P2 | M | Extend paste review with city and category defaults. Import individual entries from shared guides where supported. | Reuse existing Notes parsing, map links and duplicate checks. Keep unsupported guides as links. |
| TRA-F7 | P2 | S | Show a multi-day stay on every relevant day and on the map. | Extend the planner’s day grouping. Share date ranges with TRA-F13. Do not create a new stay for each day. |
| TRA-F6 | P2 | S | Show the same next-trip countdown here and on Home. | Share the trip date with [ABO-F2](../about/PLAN.md) and [SIT-F8](../site/PLAN.md). |
| TRA-F8 | P2 | S | Reuse packing lists and add named kits. | Travel already accepts individual Inventory items. Inventory owns kits and their contents under [INV-F6 and INV-F12](../inventory/PLAN.md). |
| TRA-F11 | P3 | S | Trips as an `.ics` file | nothing |
| TRA-F25 | P3 | S | Public holidays where a trip is going, on its days | fetched for that country and year only; check the source's licence |

### 5. Atlas, Wrapped and passport

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F33 | P2 | M | Add repeat-visit gaps, wishlist visits and other personal milestones to Wrapped. | Use TRA-F30 for first work trip and TRA-F20 for saved places. Existing year comparisons, routes, aircraft and operators stay in Wrapped. |
| TRA-F32 | P2 | M | Check trackpad and phone zoom, globe transitions, label accuracy and satellite lighting on real devices. Record reproducible issues before proposing fixes. | All four behaviours already exist. Keep stars, the daylight switch and the six map styles. |
| TRA-F29 | P2 | S | **Everything named opens.** A country in a trip or in Wrapped opens that country; the trip on a boarding pass opens the trip; "N cities" opens a list of them; a city gets an address | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction). `?country=` and `?trip=` exist. `?city=` and `?item=` open one from a link and then leave the address, so neither can be shared from the page yet |

### 6. Stories, photos and replay

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F13 | P3 | M | A chronological trip story with routes, notes, visits, albums, country covers and “would I go back”. | Reuse the journal, TRA-F7 day view and TRA-F23 photo suggestions. |
| TRA-F23 | P2 | M | Suggest a visit from the location and date of chosen photos. Ask before adding it. | Extend local GPS extraction with capture dates. Use the same review as TRA-F2. Verify metadata survives the phone picker. |
| TRA-F16 | P3 | L | Index owner-selected folders on a locally hosted photo library. Keep originals local and show a private heatmap by date and trip. | Reuse TRA-F23 location extraction and photo matching. |
| TRA-F9 | P2 | S | Delete an uploaded photo no memory uses | a route in `travel-photo`, limited to the caller's folder, checked again just before removal |
| TRA-F10 | P2 | M | Small versions of photos; tiles load the 2,400 px file | waits until there are photos. The storage rule matches `photo_path` exactly |
| TRA-F14 | P3 | M | Link a trip to a book, recipe or another existing record. | Use [SIT-F9](../site/PLAN.md) and the stricter visibility of the two records. Trip spending and leave links belong with [FIN-F18](../finance/PLAN.md). |
| TRA-F24 | P2 | M | **Runs, walks and rides on the map**, from the files Strava or Apple Health export. Private, with the start and end near home left off if ever shared | a place to keep them, shared with Health in [ideas](../ideas/PLAN.md) |
| TRA-F34 | P2 | L | [Record mode](FEATURES.md#proposed--route-replay-and-record-mode) with bold month headings, clean playback, adjustable frames and local video export. | Reuse Follow, markers, tracks and replay controls. Refine camera movement at stops and transport changes. Check privacy, screen capture and framing on phones, foldables, tablets and laptops before direct recording. |

## Cleanups

| ID | Size | What |
|---|---|---|
| TRA-C1 | S | Delete what nothing uses: `CONTINENT_LABEL`, `WorldHubPoint`, `CountryRegion`, unused figures in `travel-wrapped.ts:37` |
| TRA-C2 | S | One time formatter instead of three; one flag address (`getFlagUrl`) |
| TRA-C3 | S | Check whether the existing owner and trip indexes cover both foreign keys before proposing additional indexes |
| TRA-C4 | M | Split `TravelPage.tsx` (about 890 lines) |
| TRA-C5 | S | The place search asks the public Nominatim service as you type. Check its usage policy |

## Decisions that bind

- **Flights are evidence, not a statistics product.** A connection never becomes a visit by itself. Two
  exceptions, both asked for by the owner: four flight rows in a country's details, and Travel Wrapped.
- **A country counts only if the owner slept there** (the owner, 2026-12-26). Countries are added by hand, so nothing
  checks this yet: TRA-F18 and TRA-F19.
- **Undated old history is kept** as it is.
- **A tap on the map opens the country.** Tapping a hex to zoom in (TRA-F22) was considered and not wanted, 2026-12-26.
- **New imports stay private** until published. Planned and cancelled flights stay private in the database.
- **Never stored or sent:** reservation codes and passenger details. Seat numbers never reach a visitor.
- Visited countries and cities are public on purpose.
- Passport and visa reminders belong to Life Admin in [ideas](../ideas/PLAN.md).

## Not checked

- One signed-in photo upload on the live site, checking the stored file has no location.
- A published trip seen by a signed-out visitor: nothing is published yet.
- Wheel and Safari trackpad pinch, hex zoom, names and globe on Safari and phones; signed-in import and saves;
  the photo heatmap; a real backup restore with a track against the real database; a real Flightradar24 or
  FlightAware KML; a real Flighty file beside a real calendar; changing a cover photo then editing the old one.

## Where it is going

- **Wardrobe and Inventory:** outfits and kits fill the packing list.
- **Photos:** a photo tagged with a city or trip shows in its journal, uploaded once.
- **Finance (private):** what a trip cost, from tagged payments (FIN-F18).
- **For taste:** Flighty, Polarsteps, Apple Maps Guides, Wanderlog, Airported (a passport of flights taken), Bounded (a map
  shaded by days spent).

## Where it lives

| Part | Place |
|---|---|
| Page and views | `src/features/travel/` |
| Globe and flat maps | `src/features/travel/globe/`, data in `public/` |
| Functions | `supabase/functions/travel-photo` |
| Tables | `supabase/schemas/30_travel.sql`, `31_travel_journal.sql`, `32_travel_planner.sql` |
