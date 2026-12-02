Updated 2026-12-02. Branch `main`, pushed head `905ae10e` (live via Pages deploy `46952631818`). Local, uncommitted in this session: **Motion Studies Phases 1–4** (complete set: shared spring engine + `DateRangePicker`, Tab Pill, Spring Dropdown, Morph Tooltip, Sidebar Collapse, Dynamic Menu, Rubber Dock, admin Goo Menu, Travel `BoardingPass`, reusable `BreakdownMeter` in Year in Hours, `ThinkingSphere` in Rail + Home, unified Sonner notifications + collapsible `AlertList` stack, reusable `StatSparkCard` & `DustDelete`; not yet committed, pushed, or browser-verified).

## In progress

- **Motion Studies Phases 1–4 — Full Design Bookmark rollout** (2026-12-02; local, uncommitted).
  - Phase 1: `springs.ts`, spring tokens in `src/theme/motion.css`, `DateRangePicker` in Finance → Transactions (`Dates` filter) & Travel → `TravelJournalEditor.tsx`.
  - Phase 2: `useStretchyIndicator.ts` driving `PillSwitch` & `SegmentedControl` (Tab Pill), Radix `Select` & `DropdownMenu` (Spring Dropdown), plus `MorphTooltipGroup` in `Header.tsx`.
  - Phase 3: compact icon-only `WorkspaceRail` (`4rem` ↔ `14.5rem`) with stretchy active indicator (`560/34` / `220/21`), `NavMenu` 2-line-to-cross morph + staggered reveal (Dynamic Menu), `WatchlistNav` Rubber Dock (`640/38` / `150/16`), and admin-only `AdminGooMenu` (`src/components/ui/goo-menu.tsx`) in `AppShell.tsx`.
  - Phase 4: `BoardingPass` (`src/components/ui/boarding-pass.tsx`, 14° tilt + 12px depth + `170/15` flip) in Travel flights (`TravelItineraryDetail.tsx`), reusable `BreakdownMeter` (`src/components/ui/breakdown-meter.tsx`) wired into `YearInHours.tsx`, `ThinkingSphere` (`src/components/ui/thinking-sphere.tsx`) wired into `WorkspaceRail.tsx` & `Index.tsx`, unified `success`/`destructive` Sonner notifications (`use-toast.ts`, `sonner.tsx`, `Auth.tsx`), collapsible `AlertList.tsx` notification stack, plus reusable `StatSparkCard` (`src/components/ui/stat-spark-card.tsx`) & `DustDelete` (`src/components/ui/dust-delete.tsx`).
  - Checks passed: `lint` (0/0), `typecheck`, `date-range-math.test.ts` (6/6), `spacing-grid.test.ts` (2/2), `build`, `impeccable detect src/` (0 anti-patterns), `graphify update .`, and `floorplan` refresh. Not yet verified: live browser/phone checks across all modified routes, full Vitest suite, and git commit/push.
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
