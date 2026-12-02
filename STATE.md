Updated 2026-12-02. Branch `main`, pushed head `905ae10e` (live via Pages deploy `46952631818`). Local, ready to commit: **Motion Studies full rollout (Phases 1–4 + bonus controls)** — shared spring engine, `DateRangePicker`, Tab Pill, Spring Dropdown, Morph Tooltip, Sidebar Collapse, Dynamic Menu, Rubber Dock, Travel `BoardingPass`, `BreakdownMeter` (Year in Hours + Finance Budget), `ThinkingSphere` (Rail + Home), unified Sonner notifications + stacked `AlertList`, Jelly `Slider`, `HoldButton` (Watchlist Discover reset), `PullCord` theme Easter egg, plus reusable `StatSparkCard`, `DustDelete`, `MorphIsland`, `SwipeDeck`. Removed `AdminGooMenu` FAB per owner feedback and documented no-FAB rule in `DESIGN_SYSTEM.md`.

## In progress

- **Motion Studies full rollout** (2026-12-02; local, committing next).
  - Core & controls: `src/lib/motion/springs.ts`, `date-range-math.ts`, `useStretchyIndicator.ts`, `src/theme/motion.css`; `DateRangePicker` in Finance → Transactions (`Dates` filter) & Travel (`TravelJournalEditor.tsx`); Tab Pill (`PillSwitch`, `SegmentedControl`), Spring Dropdown (`select.tsx`, `dropdown-menu.tsx`), `MorphTooltipGroup` + `PullCord` in `Header.tsx`, Jelly `Slider` (`slider.tsx`).
  - Shell & surfaces: compact icon-only `WorkspaceRail` (`4rem` ↔ `14.5rem`) with stretchy indicator + `ThinkingSphere`; `NavMenu` 2-line-to-cross morph + stagger (fixed mobile width regression by keeping `NavMenu` outside `MorphTooltipGroup`); `WatchlistNav` Rubber Dock; `BoardingPass` in Travel flights; `BreakdownMeter` in `YearInHours.tsx` & `BudgetSurface.tsx`; `ThinkingSphere` on Home (`Index.tsx`); `HoldButton` on Watchlist Discover reset; unified `success`/`destructive` Sonner notifications (`use-toast.ts`, `sonner.tsx`, `Auth.tsx`) + stacked `AlertList.tsx`; reusable `StatSparkCard`, `DustDelete`, `MorphIsland`, `SwipeDeck`.
  - Checks passed: `lint` (0/0), `typecheck`, full Vitest (`151/151` files), `build`, `impeccable detect src/` (0 anti-patterns), `graphify update .`, `floorplan` refresh.
  - Browser-checked (`http://localhost:4173/`, Dark & Light, 1280×800 & 375×667): Home (`ThinkingSphere`, rail collapse, `MorphTooltip`, `PullCord`), Watchlist (`WatchlistNav`, `SegmentedControl`), Year in Hours (`BreakdownMeter`, Jelly `Slider`), Travel, Auth — 0 console errors on primary routes, 0 page overflow; mobile `NavMenu` width regression fixed after the pass (not re-checked in browser yet; signed-in Finance/Travel admin flows and real phone hardware not yet checked).
- **Live signed-in desktop verification on `https://dshyam3.github.io`** (2026-12-02; deploy `46952631818`, commit `905ae10e`). Completed full desktop pass in both dark & light themes (restored to dark, 0 console errors, 0 horizontal overflow, non-destructive):
  - Contrast pass (`456693f2` + `905ae10e`) visually verified on `/finance` and `/travel` (Budget category count badges, Tax & Income leave chips/calendar/Sick & Bank Holiday text, Transactions pills, visited country dot-matrix tooltip).
  - Watchlist Discover hold verified on live data (sections wait until settled, no flash-then-drop); Likely seen `None of these` -> `Undo` restores titles and returns focus cleanly.
  - Library visibility Radix `Select` has `aria-label="Library shelf"` (`nativeSelects: 0`).
  - All 5 previously unchecked themed `Select` menus verified: Diary year (`/watchlist/diary`), Travel itinerary/trip (`/travel`), Goals linked account (`/finance`), Tax frequency (`/finance`), and EDC builder category (`/inventory`).

## Last checks (2026-12-02)

| Check | Ref | Date | Result |
|---|---|---|---|
| Live Pages deploy | deploy `46952631818` (commit `905ae10e`) | 2026-12-02 | 0 console errors, 0 horizontal overflow |
| Contrast & themed menus | Live signed-in desktop | 2026-12-02 | Verified dark & light themes |

## Still open / not verified

- **Real mobile device check:** Physical iPhone/iPad check (Travel map appearance, pinch/touch gestures, mobile Safari layout/200% zoom).
- **Pre-existing:** `DayCalendar` range-middle bank holiday contrast (`TaxIncomeSurface.tsx`).

## Next

1. Review, browser-check, and commit/push the local Motion Studies Phases 1–4 rollout.
2. Real iPhone/iPad check of Travel map appearance & gestures.
3. Pick next code track from `REHAUL_PLAN.md` (Travel hardening 8.F, `supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None blocking. `graphify update .` and floorplan refresh current.
