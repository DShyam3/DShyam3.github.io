# Ideas: apps that do not exist yet

Candidates, not promises. None is built. An idea picked up gets its own `docs/<app>/` folder and leaves
this file. Priorities and sizes are explained in the [index](../README.md#how-to-read-a-plan).

**The test:** what will seeing this help the owner do differently, for how much typing? Extend an app that
exists before adding one. Private by default; anything public is a choice.

## Suggested order

| ID | Pri | Size | App | Why here |
|---|---|---|---|---|
| IDE-1 | P2 | M | **Today / This week** | Reads what the other apps already hold, so it needs no new typing. Moved ahead of the two below for that reason |
| IDE-2 | P2 | L | **Health & Fitness** | The strongest new app on its own |
| IDE-3 | P2 | L | **Wardrobe** | Most of it is in Inventory already |
| IDE-4 | P3 | M | **Life Admin** | Moves up if forgotten dates are the bigger problem |
| IDE-5 | P3 | M | **Goals & Habits** | Needs a small model that does not repeat Finance's goals |
| IDE-7 | P2 | M | **Calendar** | One calendar over every app; also reads what is there already |
| IDE-6 | P3 | – | Journal, Learning, Experiences, People & Occasions, Listening, Home & Car, Homelab | See the end |

## Today / This week

One private page: the next trip, bills and pay, tonight's episode, the book being read, warranties and
renewals ending, and what each app says needs doing. It reads each app's own rows and keeps no copy. It works
with no model. Open: where it sits, and what earns a place.

## Calendar

Every dated thing on one private calendar, each app switched on or off: trips and days travelled, leave and bank
holidays, bills and pay, releases, warranties, events. Finance keeps its own calendar; this one reads it. Holidays for
other countries are fetched when a trip needs them, not kept for the whole world. May be a view of Today, not an app.

## Health & Fitness

- Log a workout quickly on a phone: date, exercise, sets, reps, weight; time and distance for a run.
- Routines to use again, showing last time's numbers while typing.
- Progress and bests for the exercises chosen; sessions this week against a target.
- Body measurements, sleep and energy only if they are worth keeping up, and never needed to log a workout.

- Goals, plans and achievements for sport: running, padel, cricket.
- Next: past runs from Strava's or Apple Health's files, also drawn on Travel's map (TRA-F24).

Not in the first version: food logging, devices. Steps that arrive by themselves need a real iPhone app (SIT-F17).

## Wardrobe

Outfits made from clothes already in Inventory, seen both ways: one piece in many outfits, one outfit of many
pieces.

- **Outfits**: a layout of the cut-out pictures, season, weather, occasion, a note.
- **Pieces**: Inventory's wardrobe rows with "used in N outfits".
- **Side by side**: two or three outfits compared.
- **Capsules**: seven outfits for a week or a trip, which fill Travel's packing list.
- **Builder**: pick pieces by slot, fix one or two, shuffle the rest by rules, no model.
- **Wear log**: "wore this today" adds to every piece, giving cost per wear.

Tables: `wardrobe_looks`, `wardrobe_look_items` and, later, `wardrobe_wear_logs`. Clothes stay in
`inventory_items`. Needs INV-F1 and INV-F3 first. For taste: LOOKS NOTE, tandpfun/wardrobe, Essembl.

## Life Admin

Passport, insurance, MOT and service dates, appointments. Dates about a thing owned belong to Inventory
(Inventory shows it). Decide whether the rest is its own app or part of Today.

## Goals & Habits

Goals, milestones, habits and weekly targets outside money. Link a goal to its records so one workout is not
typed twice. Decide the smallest useful goal, and how something repeats, before building.

## Smaller candidates

| Candidate | What it could be | Where it would connect |
|---|---|---|
| Journal & Weekly Review | A short daily note, what worked, next week | Private, beside Thoughts and Today |
| Learning & Skills | Courses, practice, qualifications | Books, Projects, the CV |
| Experiences & Bucket List | Gigs, matches, theatre, restaurants, hikes, things to try. Each event joins a place, a date, the people and a trip | Travel, the Calendar, links between records (SIT-F9) |
| Listening | Songs, albums, podcasts and gigs, and the year in music | Experiences, the Calendar |
| Home & Car | Services, repairs, meter readings, mileage | Life Admin, Inventory, Finance |
| Homelab & Tools | The machines and services at home, and what each is for. Never an address or a way in | Inventory, Links, Projects |
| People & Occasions | Birthdays, gift ideas, catch-ups | Finance, so a birthday coming up can be saved for. Private. Other people's names never reach a model |
