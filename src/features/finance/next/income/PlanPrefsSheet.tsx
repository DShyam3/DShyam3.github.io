import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import {
  OPTIMAL_BREAK_STYLES,
  OPTIMAL_BREAK_STYLE_LABELS,
  OPTIMAL_LEAVE_BIASES,
  OPTIMAL_LEAVE_BIAS_LABELS,
  type OptimalBreakStyle,
} from '@/lib/finance/holiday-planner';
import { cn } from '@/lib/utils';
import {
  DEFAULT_PLAN_PREFS, MAX_BREAK_OPTIONS, MAX_RESERVE_DAYS, MIN_BREAK_OPTIONS, cycleMonth, isDefaultPlanPrefs, shortMonth, withBreakBounds,
  type PlanPrefs,
} from './plan-prefs';
import { Group, Pick, Row, Segmented } from './SetupSheet';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BUTTON = cn('inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm', FOCUS);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * How the plan is shaped: what to put first, how long breaks run, which
 * months to favour or avoid, and what to hold back. Changes apply as they are
 * made, so the plan behind the sheet is already the one described.
 */
export function PlanPrefsSheet({ open, onOpenChange, onCloseAutoFocus, prefs, onChange, yearLabel }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes on close: the button that opened it. */
  onCloseAutoFocus: (event: Event) => void;
  prefs: PlanPrefs;
  onChange: (next: PlanPrefs) => void;
  yearLabel: string;
}) {
  const set = (patch: Partial<PlanPrefs>) => onChange({ ...prefs, ...patch });
  const reserve = (n: number) => set({ reserveDays: Math.max(0, Math.min(MAX_RESERVE_DAYS, n)) });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-4 sm:max-w-lg">
        <SheetHeader className="pr-10 text-left">
          <SheetTitle>Plan preferences</SheetTitle>
          <SheetDescription>For {yearLabel}, kept in this browser. The plan changes as you set them.</SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [container-type:inline-size]">
          <Group title="PUT FIRST">
            <Row label="Focus" htmlFor="prefs-bias" msg={OPTIMAL_LEAVE_BIAS_LABELS[prefs.bias].description}>
              <Pick
                a={{ id: 'prefs-bias', 'aria-describedby': 'prefs-bias-msg', 'aria-invalid': false }}
                value={prefs.bias}
                options={OPTIMAL_LEAVE_BIASES.map(b => ({ key: b, label: OPTIMAL_LEAVE_BIAS_LABELS[b].shortLabel }))}
                onChange={v => set({ bias: v as PlanPrefs['bias'] })}
              />
            </Row>
          </Group>

          <Group title="BREAKS">
            <Row label="Style" msg={OPTIMAL_BREAK_STYLE_LABELS[prefs.breakStyle].description}>
              <Segmented<OptimalBreakStyle>
                label="Break style"
                value={prefs.breakStyle}
                options={OPTIMAL_BREAK_STYLES.map(s => ({ key: s, label: OPTIMAL_BREAK_STYLE_LABELS[s].shortLabel }))}
                onChange={breakStyle => set({ breakStyle })}
              />
            </Row>
            <Row label="Shortest" htmlFor="prefs-min">
              <Pick
                a={{ id: 'prefs-min', 'aria-invalid': false }}
                value={prefs.minBreakDays === null ? 'any' : String(prefs.minBreakDays)}
                options={[{ key: 'any', label: 'Any length' }, ...MIN_BREAK_OPTIONS.map(n => ({ key: String(n), label: `${n}+ days off` }))]}
                onChange={v => onChange(withBreakBounds(prefs, { min: v === 'any' ? null : Number(v) }))}
              />
            </Row>
            <Row label="Longest" htmlFor="prefs-max">
              <Pick
                a={{ id: 'prefs-max', 'aria-invalid': false }}
                value={prefs.maxBreakDays === null ? 'any' : String(prefs.maxBreakDays)}
                options={[{ key: 'any', label: 'No cap' }, ...MAX_BREAK_OPTIONS.map(n => ({ key: String(n), label: `Up to ${n} days` }))]}
                onChange={v => onChange(withBreakBounds(prefs, { max: v === 'any' ? null : Number(v) }))}
              />
            </Row>
          </Group>

          <Group title="MONTHS">
            <p id="prefs-months-msg" className="text-xs text-muted-foreground">Tap a month to prefer it, again to avoid it, and again to clear it.</p>
            <div role="group" aria-label="Months" aria-describedby="prefs-months-msg" className="grid grid-cols-4 gap-1 [@container(min-width:26rem)]:grid-cols-6">
              {MONTHS.map(m => {
                const state = prefs.preferredMonths.includes(m) ? 'preferred' : prefs.avoidMonths.includes(m) ? 'avoided' : null;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-label={`${MONTH_NAMES[m - 1]}: ${state ?? 'no preference'}`}
                    onClick={() => onChange(cycleMonth(prefs, m))}
                    className={cn(
                      BUTTON, 'px-2 text-xs',
                      state === 'preferred' && 'bg-positive/10 font-bold text-positive',
                      state === 'avoided' && 'bg-muted text-muted-foreground line-through',
                      state === null && 'border border-border',
                    )}
                  >
                    <span aria-hidden="true">{state === 'preferred' ? '+ ' : state === 'avoided' ? '− ' : ''}{shortMonth(m)}</span>
                  </button>
                );
              })}
            </div>
          </Group>

          <Group title="HOLD BACK">
            <Row label="Keep back" htmlFor="prefs-reserve" msg="Leave days the plan does not book, for days off at short notice.">
              <span className="flex items-center gap-1">
                <button type="button" aria-label="One day fewer" disabled={prefs.reserveDays === 0} onClick={() => reserve(prefs.reserveDays - 1)} className={cn(BUTTON, 'w-11 border border-border px-0 disabled:opacity-50')}>−</button>
                <output id="prefs-reserve" aria-live="polite" className="w-16 text-center text-sm tabular-nums">
                  {prefs.reserveDays} day{prefs.reserveDays === 1 ? '' : 's'}
                </output>
                <button type="button" aria-label="One day more" disabled={prefs.reserveDays === MAX_RESERVE_DAYS} onClick={() => reserve(prefs.reserveDays + 1)} className={cn(BUTTON, 'w-11 border border-border px-0 disabled:opacity-50')}>+</button>
              </span>
            </Row>
            <Row
              label="Build onto booked leave"
              htmlFor="prefs-extend"
              msg={prefs.extendBookedHolidays ? 'A suggestion can add days next to leave you have booked.' : 'Booked leave is left exactly as it is.'}
            >
              <Switch
                id="prefs-extend"
                aria-describedby="prefs-extend-msg"
                checked={prefs.extendBookedHolidays}
                onCheckedChange={extendBookedHolidays => set({ extendBookedHolidays })}
              />
            </Row>
          </Group>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <button
            type="button"
            disabled={isDefaultPlanPrefs(prefs)}
            onClick={() => onChange(DEFAULT_PLAN_PREFS)}
            className={cn(BUTTON, 'text-muted-foreground hover:bg-muted disabled:opacity-50')}
          >
            Reset
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className={cn(BUTTON, 'ml-auto bg-primary px-5 font-bold text-primary-foreground')}>
            Done
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
