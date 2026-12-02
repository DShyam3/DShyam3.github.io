Updated 2026-12-02. Branch `main`, `origin/main` head carries the chart-colour/badge/tint contrast follow-up on top of `d93f9833` (Pages deploy not seen at the time of writing). Pre-existing uncommitted in working tree (not this work): `REHAUL_PLAN.md`, `.agents/skills/impeccable/*`, `.codex/hooks.json`.

## In progress

- **Chart-colour text, Budget badge & tint contrast follow-up** (2026-12-02; pushed to `main` as the commit carrying this line; Pages deploy not seen at the time of writing). Light `--chart-4` 38% -> 30%, dark `--chart-5` 58% -> 65%, Budget count badges `text-white` -> `text-primary-foreground`, tinted semantic chips capped at `/10` with border-only badges inside `/10` sync rows, half-day `/0.3` cells -> `text-foreground`, hardcoded `text-amber-500` -> `text-chart-4`. Reviewer (Pro) read the diff and all 5 must-fix findings are in. Not yet browser-verified on Pages or a real phone.
- **Text contrast pass** (`456693f2`, pushed; opacity removed from text site-wide). Live/local checks clean.

## Last checks (2026-12-02)

| Check | Ref | Date | Result |
|---|---|---|---|
| `npm run lint` | contrast follow-up on `d93f9833` | 2026-12-02 | 0 errors, 0 warnings |
| `npm run typecheck` | contrast follow-up on `d93f9833` | 2026-12-02 | Clean |
| `npm test` (Vitest) | contrast follow-up on `d93f9833` | 2026-12-02 | 150 files, 3265/3265 pass |
| `npm run build` | contrast follow-up on `d93f9833` | 2026-12-02 | Passed |
| `yes \| npx --yes impeccable detect src/` | contrast follow-up on `d93f9833` | 2026-12-02 | 0 anti-patterns (1 advisory in `src/index.css`) |

## Still open / not verified

- **Themed menus & Discover holds:** Unchecked menus (Travel, Goals linked account, Tax frequency, EDC builder, Diary year menu); Discover hold on live data; Library visibility label; `None of these` / Undo focus.
- **Stash:** `stash@{0}` (autostash) kept as backup.
- **Hosted items & device tests:** Real iPhone/iPad map pinch zoom and Safari layout; `DayCalendar` range-middle bank holiday contrast (pre-existing).

## Next

1. Verify the text & chart/badge/tint contrast passes on Pages in both themes with live data.
2. Verify Discover hold on live data, Library visibility label, `None of these` / Undo focus, and unchecked themed menus.
3. Verify Travel map appearance and gestures on iPhone/iPad.

## Blockers

None blocking. `graphify update .` and floorplan refresh current.
