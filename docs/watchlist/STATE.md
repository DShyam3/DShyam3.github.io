# Watchlist state
Updated 2026-12-25.

## Last closed: two lines of filters on a phone (on `claude/gracious-cori-0jlqmk`, not on `main`)
- Library, Finished and Favourites: films and series beside Filters, search beside the order. Library's shelf shares its line with Add, services and sync. From 640px nothing moved. Filters is its icon alone where the word does not fit.
- Known: under 640px the eye goes Filters then search and the shelf then Add, a keyboard the other way (`order-*`). Favourites takes three lines at 320px, in the larger size, and with two or more languages.
- Not checked: a real iPhone, Safari, a keyboard on a phone-width window.

## Before that: long files split (on `main` with the owner's yes)
- Moves only, nothing behaves differently: `watchlist-types.ts`, `watchlist-additions.ts` and `watchlist-sync.ts` out of `WatchlistContext.tsx`; `useDiscoveryFranchises.ts` out of `useDiscovery.ts`; `components/facts/`, `components/discovery/` and `FranchisesToolbar.tsx` out of the pages. Import types from `watchlist-types.ts`, not the context.
- Not checked: a live sync, adding a title signed in.

## Before that: the Diary and Stats beside the app rail (on `main` with the owner's yes)
- Diary's month grid shows where it has 30rem of room, the phone's list where it has less (an upright iPad at the larger size with the rail open). Posters wrap inside their own day instead of lying over the next one.
- Stats: the three people cards sit side by side from 1280px, so names are not broken every few letters.

## Before that, on `main`: pages stay as they were left
- Shelf, filters, sort, tab and how far down come back for a day (`src/lib/last-address.ts`, `src/hooks/useScrollPlace.ts`, `useLibraryAddress.ts`). A filter that matches nothing says so. The person card no longer slides sideways on a long title.
- Not checked: a real iPhone, Safari.

## Earlier, on `main`
- Watchlist rating cells no longer overlap on touch screens; with many seasons the grid scrolls sideways and its E labels scroll away with it.

## Not checked
- The new heatmap tiles on a real iPhone or in Safari: checked in Chromium phone emulation at 402px, 360px (larger display) and 320px with invented data, and in the real sheet with a made-up series and a stand-in backend.

## Still open, carried forward
- Watchlist: add-dialog status not seen live; Discover Series fill can reach twelve before later pages; Discover live Revert, batch skip, second device; home-platform ranking on a phone.
