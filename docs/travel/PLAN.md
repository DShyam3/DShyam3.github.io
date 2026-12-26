# Travel plan

A world atlas of places visited, a journal of trips and flights, and a planner for the next one.
What it does today is in [FEATURES.md](FEATURES.md), closed decisions in [HISTORY.md](HISTORY.md), the
handoff in [STATE.md](STATE.md) and the full specification in [BLUEPRINT.md](BLUEPRINT.md). Priorities and
sizes are explained in the [index](../README.md#how-to-read-a-plan).

App folder: `src/features/travel/`.

## Next, in order

1. **TRA-F1 and TRA-F2**, which turn flights already imported into dated visits.
2. **TRA-F3**, one backup for all of Travel.

## Bugs

| ID | Pri | Size | What goes wrong | Where and how |
|---|---|---|---|---|
| TRA-B11 | P3 | S | A CSV with no Type column whose From and To are both three capital letters is still read as flights, so trains listed by station code need a Type column | `journal-import.ts`, `parseTravelCsv`. Compare the codes with the airport table |

## Features

| ID | Pri | Size | What | Needs |
|---|---|---|---|---|
| TRA-F1 | P1 | S | "Did this happen?" on a planned trip or flight whose date has passed | nothing |
| TRA-F2 | P1 | M | Suggest dated city visits from flights, each confirmed by hand | the rule below: a night there makes it a visit |
| TRA-F3 | P1 | M | One backup for all of Travel, with saved places and packing lists | nothing |
| TRA-F18 | P2 | S | **"How I count"**: the owner's rules in a few words beside the country count, for visitors too. First rule: "Only if I slept there" | nothing |
| TRA-F19 | P2 | S | For the owner, a list of counted countries whose dated visits show no night there, to keep or remove | a visit's dates; an undated one is never listed |
| TRA-F20 | P2 | S | **Favourite places in one list**, food first, across every city, by kind and by city. Each city's journal has its own today | nothing |
| TRA-F21 | P2 | S | **Days away**: nights in each country and each year, the share of the year travelled, and the map shaded by nights spent | dated stays, so TRA-F2 first |
| TRA-F23 | P2 | M | **Places from your photos**: read place and date from chosen photos on the device and suggest cities and dates, each confirmed by hand | the photo heatmap already reads the place. Google closed whole-library access in 2025 and Apple has none for websites, so photos are picked or exported. Check that an iPhone keeps the place when picking |
| TRA-F24 | P2 | M | **Runs, walks and rides on the map**, from the files Strava or Apple Health export. Private, with the start and end near home left off if ever shared | a place to keep them, shared with Health in [ideas](../ideas/PLAN.md) |
| TRA-F25 | P3 | S | Public holidays where a trip is going, on its days | fetched for that country and year only; check the source's licence |
| TRA-F26 | P2 | M | **Passport**: a booklet with a sticker for every journey taken, stuck on pages you turn. The owner asked for it, 2026-12-26; the look is under *The passport's look* | journeys already saved. Drawn from shapes in code. Stickers never change the country count, which keeps its own rule (TRA-F18). A private trip's sticker is the owner's only. A page can be shared as a picture |
| TRA-F27 | P3 | S | **Days left under a limit**, such as 90 days in any 180: used, left, and the last safe day for a planned trip | dated stays, so TRA-F2 first. A guide, not advice: the limit is typed by the owner |
| TRA-F4 | P2 | S | Apply a changed flight on re-import | nothing |
| TRA-F5 | P2 | M | Undo an import | an import id on each row |
| TRA-F6 | P2 | S | Countdown to the next trip, here and on Home | the shared countdown in the [site plan](../site/PLAN.md) |
| TRA-F7 | P2 | S | A stay shown on every day it covers, and on the map | nothing |
| TRA-F8 | P2 | S | Packing lists that can be used again | later filled from Inventory kits, INV-F6 |
| TRA-F9 | P2 | S | Delete an uploaded photo no memory uses | a route in `travel-photo`, limited to the caller's folder, checked again just before removal |
| TRA-F10 | P2 | M | Small versions of photos; tiles load the 2,400 px file | waits until there are photos. The storage rule matches `photo_path` exactly |
| TRA-F11 | P3 | S | Trips as an `.ics` file | nothing |
| TRA-F12 | P3 | M | Real flight times across time zones | zones, which Flighty does not export |
| TRA-F13 | P3 | S | An album per trip; country cover, one-line city note, "would I go back" | blueprint |
| TRA-F14 | P3 | M | Typed links to a book read or a recipe tried there | the shared links table |
| TRA-F15 | P3 | M | Places from a shared Apple or Google Maps guide | pasted one by one today |
| TRA-F16 | P3 | L | A photo library kept on the owner's own machine | originals never leave it; owner picks the folders |
| TRA-F17 | P3 | M | PDF itineraries | only once real documents call for it |
| TRA-F28 | P2 | M | **Show less at once.** First: the map and three figures, much as today. Map tools sit behind one button. Trips opens on the next trip, or the last one when none is planned; the Planner shows a step's fields when that step is reached. Trips and Planner were not looked at closely: check them first | the owner agrees; built with this app's look. The rule is *Show what is needed now* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction) |
| TRA-F29 | P2 | S | **Everything named opens.** A country in a trip or in Wrapped opens that country; the trip on a boarding pass opens the trip; "N cities" opens a list of them; a city gets an address | the rule *What stands for something opens it* in [DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md#direction). `?country=` and `?trip=` exist; a city needs one |

## Cleanups

| ID | Size | What |
|---|---|---|
| TRA-C1 | S | Delete what nothing uses: `CONTINENT_LABEL`, `WorldHubPoint`, `CountryRegion`, unused figures in `travel-wrapped.ts:37` |
| TRA-C2 | S | One time formatter instead of three; one flag address (`getFlagUrl`) |
| TRA-C3 | S | Two foreign keys without an index: `travel_packing`, `travel_spots` |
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

## The passport's look

For TRA-F26, from the owner's screenshot of Airported ([reel](https://www.instagram.com/reel/Dgrz2ZSAJd7/)):

- **The booklet:** two facing pages with a fold and page numbers; pale paper with fine wavy lines and a faint
  drawing of a landmark behind. One page at a time on a phone.
- **Each sticker says** the airport code, the date and the flight number, with the airline and the country's flag as two
  small round badges. A train or a drive says its own version of the same.
- **Four shapes:** a solid block of large type; an oval with the words round its edge; a "Hello, I took this
  flight" name badge with handwriting; and the bare words cut out with a thick outline.
- **Placement:** slightly tilted, sometimes overlapping, with empty space left. Shape, colour and tilt are worked out
  from the journey itself, so a sticker looks the same on every visit.

## Where it lives

| Part | Place |
|---|---|
| Page and views | `src/features/travel/` |
| Globe and flat maps | `src/features/travel/globe/`, data in `public/` |
| Functions | `supabase/functions/travel-photo` |
| Tables | `supabase/schemas/30_travel.sql`, `31_travel_journal.sql`, `32_travel_planner.sql` |
