Updated 2026-12-04. Branch `main`, clean tree (pushing Holiday Optimiser exact solver & inline preferences commit on top of `93156d07`).

## Landed (2026-12-04)

- **Holiday Optimiser exact solver & inline preferences**
  - Pure planner (`src/lib/finance/holiday-planner.ts`): exact Multiple-Choice Knapsack DP over overlapping break clusters, incremental-days-gained scoring, 1-day Friday bank-holiday bridges, 1–3 day bridges around existing booked leave, marginal-gain spare-day placement, and preference options (`breakStyle`, `reserveDays`, `extendBookedHolidays`, `preferredMonths`, `avoidMonths`, `minBreakDays`, `maxBreakDays`).
  - UI (`src/features/finance/surfaces/TaxIncomeSurface.tsx`): inline controls inside `holiday-maximiser-panel` (Break style, Keep in reserve stepper, Extend booked trips toggle, collapsible Months & break length fine-tuner, Reset) persisted per year in `localStorage`, aligned to the 4px spacing grid.
  - Docs: `FEATURES.md`, `graphify-out/`, and `floorplan/` updated.

## Last checks (2026-12-04)

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `build` | Local `main` | 2026-12-04 | 0 errors, 0 warnings; build green |
| Full Vitest suite | Local `main` | 2026-12-04 | 151/151 files, 3,278/3,278 tests passed |
| `impeccable detect src/` | Local `main` | 2026-12-04 | 0 anti-patterns (3 pre-existing advisories) |

## Still open / not verified

- **Browser check:** Visually verify the new inline Holiday Optimiser preferences in `/finance` (dark & light, desktop & mobile) once Pages deploys.
- **Real mobile device check:** Physical iPhone/iPad check (Travel map appearance, pinch/touch gestures, mobile Safari layout/200% zoom).
- **Pre-existing:** `DayCalendar` range-middle bank holiday contrast (`TaxIncomeSurface.tsx`).

## Next

1. Visual browser check of the new Holiday Optimiser preferences on live `/finance`.
2. Real iPhone/iPad check of Travel map appearance & gestures.
3. Pick next code track from `REHAUL_PLAN.md` (Travel hardening 8.F, `supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None blocking. `graphify update .` and `floorplan` refresh current.
