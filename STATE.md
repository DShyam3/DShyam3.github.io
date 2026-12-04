Updated 2026-12-04. Branch `main`: the Book leave picker contrast fix is committed on top of `15913d56`, not pushed.

## Landed (2026-12-04)

- **Holiday Optimiser exact solver & inline preferences**
  - Pure planner (`src/lib/finance/holiday-planner.ts`): exact Multiple-Choice Knapsack DP over overlapping break clusters, incremental-days-gained scoring, 1-day Friday bank-holiday bridges, 1–3 day bridges around existing booked leave, marginal-gain spare-day placement, and preference options (`breakStyle`, `reserveDays`, `extendBookedHolidays`, `preferredMonths`, `avoidMonths`, `minBreakDays`, `maxBreakDays`).
  - UI (`src/features/finance/surfaces/TaxIncomeSurface.tsx`): inline controls inside `holiday-maximiser-panel` (Break style, Keep in reserve stepper, Extend booked trips toggle, collapsible Months & break length fine-tuner, Reset) persisted per year in `localStorage`, aligned to the 4px spacing grid.
  - Docs: `FEATURES.md`, `graphify-out/`, and `floorplan/` updated.
- **Book leave picker contrast** (`TaxIncomeSurface.tsx`): a bank holiday inside the selected range keeps only its chart-5 underline and reads in foreground (was chart-5 on the `primary/15` band, 4.32:1 dark; now 10.5:1). A weekend in the range lifts to foreground on hover (was muted, about 3.8:1 under the 25% hover tint). Live `impeccable --cdp` over all 17 `/finance` routes on the local stack: 0 low-contrast in 34 scans, in light and dark, and 0 with the picker open on a range across 25 Dec. Not checked on Pages.

## Last checks (2026-12-04)

| Check | Ref | Date | Result |
|---|---|---|---|
| `lint` + `typecheck` + `build` | Local `main` | 2026-12-04 | 0 errors, 0 warnings; build green |
| Full Vitest suite | Local `main` | 2026-12-04 | 151/151 files, 3,278/3,278 tests passed |
| `impeccable detect src/` | Local `main` | 2026-12-04 | 0 anti-patterns (3 pre-existing advisories) |
| lint, typecheck, full Vitest, build, `impeccable detect src/` | `main` + picker fix, run with another session's uncommitted Watchlist work in the tree | 2026-12-04 | 0/0; clean; 152 files, 3,282/3,282; green; 0 anti-patterns |

## Still open / not verified

- **Browser check:** Visually verify the new inline Holiday Optimiser preferences in `/finance` (dark & light, desktop & mobile) once Pages deploys.
- **Real mobile device check:** Physical iPhone/iPad check (Travel map appearance, pinch/touch gestures, mobile Safari layout/200% zoom).

## Next

1. Visual browser check of the new Holiday Optimiser preferences on live `/finance`.
2. Real iPhone/iPad check of Travel map appearance & gestures.
3. Pick next code track from `REHAUL_PLAN.md` (Travel hardening 8.F, `supabase/schemas/` parity audit, Library card-contained scrolling, or Finance 8.H).

## Blockers

None blocking. `graphify update .` and `floorplan` refresh current.
