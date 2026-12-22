import type { ReactNode } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CreditCard, Gauge, Receipt, Tag, Target, Wallet } from 'lucide-react';
import { resolveMerchant } from '@/lib/finance/merchant';
import { cn } from '@/lib/utils';
import { BankLogo } from '../../components/BankLogo';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { useMerchantLogos } from '../../useMerchantLogos';
import { axisMoney } from '../income/overview-model';
import { keptTicks } from '../today/today-model';
import { useThings } from './context';
import { money, monthName, splitKey, type ThingKey, type ThingKind, type ThingView } from './things';

export const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** A row or pill that opens something. */
export const PRESS = cn('text-left transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted', FOCUS);

const ICON: Record<ThingKind, typeof Tag> = {
  payment: Receipt, shop: Receipt, category: Tag, account: Wallet, bill: CalendarDays, bills: CalendarDays,
  goal: Target, debt: CreditCard, payslip: Wallet, month: CalendarRange, safe: Gauge,
};
const TINT: Partial<Record<ThingKind, string>> = {
  category: 'bg-chart-2/15 text-chart-2', goal: 'bg-chart-1/15 text-positive', debt: 'bg-chart-5/15 text-chart-5', payslip: 'bg-chart-3/15 text-chart-3',
};

/** The round picture that stands for a thing: its logo, the owner's emoji, or a plain sign for its kind. */
export function ThingFace({ thing, className }: { thing: ThingKey; className?: string }) {
  const { links } = useThings();
  const logos = useMerchantLogos();
  const { kind } = splitKey(thing)!;
  const mark = links().mark(thing);
  if (mark && kind === 'account') return <BankLogo name={mark} className={className} />;
  if (mark) return <MerchantAvatar merchant={mark} isIncome={false} cachedLogo={logos.get(resolveMerchant(mark).slug)} className={className} />;
  const emoji = links().brief(thing)?.emoji;
  const Icon = ICON[kind];
  return (
    <span aria-hidden="true" className={cn('grid size-8 shrink-0 place-items-center rounded-full', TINT[kind] ?? 'bg-muted text-muted-foreground', className)}>
      {emoji ? <span className="text-sm leading-none">{emoji}</span> : <Icon className="size-1/2" />}
    </span>
  );
}

/** A thing as a press: its picture, its name and one figure. Opens its card. */
export function ThingLink({ thing, className }: { thing: ThingKey; className?: string }) {
  const { links, openThing } = useThings();
  const brief = links().brief(thing);
  if (!brief) return null;
  return (
    <button type="button" onClick={() => openThing(thing)} className={cn('flex min-h-14 min-w-0 items-center gap-3 rounded-xl bg-well px-3 py-2', PRESS, className)}>
      <ThingFace thing={thing} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{brief.name}</span>
        <span className="truncate text-xs tabular-nums text-muted-foreground">{brief.figure}</span>
      </span>
    </button>
  );
}

/** Twelve bars, one a month, on a labelled axis. Pressing one names it, and the card's figure and payments follow. */
export function MonthBars({ bars, today, onPick }: { bars: NonNullable<ThingView['bars']>; today: string; onPick: (month: string) => void }) {
  const { months, on, limit } = bars;
  const ticks = keptTicks([...months.map(m => m.value), limit ?? 0]);
  if (ticks.length === 0) return null;
  const [low, high] = [ticks[0]!, ticks[ticks.length - 1]!];
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  return (
    <figure className="m-0 flex flex-col gap-1">
      <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {bars.what} each month{limit ? `, budget ${money(limit)}` : ''}
        {/* On a phone a bar is half as wide as a fingertip. */}
        <span className="-my-2 -mr-3 flex shrink-0">
          {([[-1, 'Previous month', ChevronLeft], [1, 'Next month', ChevronRight]] as const).map(([by, label, Icon]) => {
            const to = months[months.findIndex(m => m.month === on) + by]?.month;
            return (
              <button key={label} type="button" aria-label={label} aria-disabled={!to} onClick={() => { if (to) onPick(to); }} className={cn('grid size-11 place-items-center rounded-full text-foreground aria-disabled:opacity-40', PRESS)}>
                <Icon className="size-4" aria-hidden="true" />
              </button>
            );
          })}
        </span>
      </figcaption>
      {/* Room for the chosen bar's own figure above it, and the axis figures that sit half outside. */}
      <div className="flex gap-2 pb-2 pt-5">
        <div aria-hidden="true" className="relative h-28 w-10 shrink-0 text-xs tabular-nums text-muted-foreground">
          {ticks.map(tick => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${at(tick)}%` }}>{tick < 0 && '−'}{axisMoney(Math.abs(tick))}</span>)}
        </div>
        <div role="group" aria-label={`${bars.what} by month`} className="relative flex h-28 min-w-0 flex-1">
          {ticks.map(tick => <span key={tick} aria-hidden="true" className={cn('absolute inset-x-0 border-t', tick === 0 ? 'border-input' : 'border-border')} style={{ bottom: `${at(tick)}%` }} />)}
          {months.map(({ month, value }, i) => {
            const chosen = month === on;
            const bad = value < 0 || (limit !== undefined && value > limit);
            return (
              <button
                key={month}
                type="button"
                aria-pressed={chosen}
                aria-label={`${monthName(month, today)}: ${money(value)}`}
                onClick={() => onPick(month)}
                className={cn('group relative h-full !min-w-0 flex-1 rounded-lg', FOCUS)}
              >
                <span
                  className={cn(
                    'absolute inset-x-[14%] transition-colors duration-150', value < 0 ? 'rounded-b-md' : 'rounded-t-md',
                    chosen ? (bad ? 'bg-destructive' : 'bg-chart-2') : 'bg-input [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted-foreground/50',
                  )}
                  style={{ bottom: `${at(Math.min(0, value))}%`, height: `${(Math.abs(value) / (high - low)) * 100}%` }}
                />
                {chosen && (
                  <b
                    aria-hidden="true"
                    className={cn('pointer-events-none absolute z-10 whitespace-nowrap rounded bg-card px-1 text-xs tabular-nums', i > 8 ? 'right-0' : i < 3 ? 'left-0' : 'left-1/2 -translate-x-1/2')}
                    style={{ bottom: `calc(${at(Math.max(0, value))}% + 2px)` }}
                  >{money(value)}</b>
                )}
              </button>
            );
          })}
          {limit !== undefined && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-foreground/60" style={{ bottom: `${at(limit)}%` }} />}
        </div>
      </div>
      <div aria-hidden="true" className="ml-12 flex text-xs text-muted-foreground">
        {months.map(({ month }) => <span key={month} className={cn('min-w-0 flex-1 text-center', month === on && 'font-bold text-foreground')}>{monthName(month, month)[0]}</span>)}
      </div>
    </figure>
  );
}

/** How full something is. */
export const ShareBar = ({ value, of, over }: { value: number; of: number; over?: boolean }) => (
  <span aria-hidden="true" className="block h-3 overflow-hidden rounded-full bg-muted">
    <span className={cn('block h-full rounded-full', over ? 'bg-destructive' : 'bg-chart-2')} style={{ width: `${of > 0 ? Math.min(100, Math.max(0, (value / of) * 100)) : 0}%` }} />
  </span>
);

/** A thing's name inside a row or a sentence. Opens its card, or stays plain words when there is no card to open. */
export function ThingName({ thing, className, children }: { thing: ThingKey; className?: string; children: ReactNode }) {
  const { links, openThing } = useThings();
  if (!links().brief(thing)) return <span className={className}>{children}</span>;
  return (
    <button
      type="button"
      onClick={() => openThing(thing)}
      className={cn('rounded text-left underline-offset-4 [@media(hover:hover)_and_(pointer:fine)]:hover:underline [@media(pointer:coarse)]:min-h-11', FOCUS, className)}
    >
      {children}
    </button>
  );
}
