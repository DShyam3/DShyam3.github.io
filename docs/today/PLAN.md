# Today plan

The owner's day, read from the other apps. What it does is in [FEATURES.md](FEATURES.md). Priorities and sizes are explained in the
[index](../README.md#how-to-read-a-plan).

App folder: `src/features/today/`. Finance fills its own card: `src/features/finance/next/today/TodayMoney.tsx`.

## Features

None planned. Use it for a while first, then say what is missing or in the way. A new part needs an app that already holds its rows.

## Decisions that bind

- **Nothing is stored here**, and no rule is written twice: each line comes from the app that owns it.
- **Finance draws its own card**, inside the one Finance session, so its figures cannot differ from Finance's pages and are never loaded twice.
- **No push notices and no model.** It is a page to look at.

## Not checked

- Signed in with real rows, a real iPhone, a screen reader.
- How long the Finance card takes on a phone away from Wi-Fi: it waits for the same rows as Finance itself.
