import type { CSSProperties, ReactNode } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CreditCard, Gauge, Receipt, Tag, Target, Wallet } from '@/components/ui/icons';
import { CellColumn } from '@/components/ui/cells';
import { addMonths } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { BankLogo } from '../../components/BankLogo';
import { MARK_SHAPE, MerchantAvatar } from '../../components/MerchantAvatar';
import { axisMoney } from '../income/overview-model';
import { keptTicks } from '../today/today-model';
import { useThings } from './context';
import { money, monthName, splitKey, type ThingKey, type ThingKind, type ThingView } from './things';

export const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** A row or pill that opens something. */
export const PRESS = cn('text-left transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted', FOCUS);

const ICON: Record<ThingKind, typeof Tag> = {
  payment: Receipt, shop: Receipt, category: Tag, account: Wallet, bill: CalendarDays, bills: CalendarDays,
  goal: Target, debt: CreditCard, payslip: Wallet, month: CalendarRange, day: CalendarDays, safe: Gauge,
};
const TINT: Partial<Record<ThingKind, string>> = {
  goal: 'bg-chart-1/15 text-positive', debt: 'bg-chart-5/15 text-chart-5', payslip: 'bg-chart-3/15 text-chart-3',
};

/** A coloured bar that is not the chosen one. The night inks are as pale as the chosen bar's, so it steps back. */
export const NIGHT_BAR = 'dark:opacity-50';

/** Claret is left out: on a category it means over budget. */
const CATEGORY_INKS = ['bg-chart-2', 'bg-chart-1', 'bg-chart-4', 'bg-positive'] as const;
/** A budget's colour, by its place in the owner's list: the same on its mark and its bar. Undefined with no budget. */
export const categoryInk = (place: number | undefined) => (place === undefined ? undefined : CATEGORY_INKS[place % CATEGORY_INKS.length]);

/** The picture that stands for a thing: its logo, the owner's emoji, or a plain sign for its kind. */
export function ThingFace({ thing, className }: { thing: ThingKey; className?: string }) {
  const { links } = useThings();
  const { kind } = splitKey(thing)!;
  const mark = links().mark(thing);
  if (mark && kind === 'account') return <BankLogo name={mark} className={className} />;
  if (mark) return <MerchantAvatar merchant={mark} {...links().money(thing)} className={className} />;
  const brief = links().brief(thing);
  const emoji = brief?.emoji;
  const ink = categoryInk(brief?.place);
  const Icon = ICON[kind];
  return (
    <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center', MARK_SHAPE, ink ? cn(ink, 'text-card') : TINT[kind] ?? 'bg-muted text-muted-foreground', className)}>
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

/** What something came to, over what it was before. */
export function PairBars({ now, before, most }: { now: number; before?: number; most: number }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-1">
      {now > 0 && <span className="ticks block h-3 min-w-2 bg-chart-2" style={{ width: `${(now / most) * 100}%` }} />}
      {before !== undefined && before > 0 && <span className="ticks block h-2 min-w-2 bg-input" style={{ width: `${(before / most) * 100}%` }} />}
    </span>
  );
}

/** Twelve bars, one a month, on a labelled axis. Pressing one names it, and the card's figure and payments follow. */
export function MonthBars({ bars, today, onPick, tall, first, ink }: {
  bars: NonNullable<ThingView['bars']>;
  today: string;
  onPick: (month: string) => void;
  /** A page's own chart, with the chosen month's figure already above it. */
  tall?: boolean;
  /** The oldest month there is, where the bars can move back to it. */
  first?: string;
  /** What the bars are printed in, as a background class, where the figure has a colour of its own. The chosen month stays ink. */
  ink?: string;
}) {
  const { months, on } = bars;
  const at0 = (limit: number) => Math.max(0, limit);
  const chosenAt = months.findIndex(m => m.month === on);
  const chosenLimit = months[chosenAt]?.limit;
  const height = tall ? 'h-36' : 'h-28';
  const ticks = keptTicks([...months.map(m => m.value), ...months.map(m => at0(m.limit ?? 0))]);
  if (ticks.length === 0) return null;
  const [low, high] = [ticks[0]!, ticks[ticks.length - 1]!];
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  return (
    <figure className="m-0 flex flex-col gap-1">
      <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {bars.what} each month{chosenLimit !== undefined && ', line at the budget'}
        {/* On a phone a bar is half as wide as a fingertip. */}
        <span className="-my-2 -mr-3 flex shrink-0">
          {([[-1, 'Previous month', ChevronLeft], [1, 'Next month', ChevronRight]] as const).map(([by, label, Icon]) => {
            // With no month chosen, back starts at the newest.
            const next = chosenAt < 0 ? undefined : addMonths(on, by);
            const to = chosenAt < 0 ? (by < 0 ? months[months.length - 1]!.month : undefined)
              : months[chosenAt + by] || (first && by < 0 && next! >= first) ? next : undefined;
            return (
              <button key={label} type="button" aria-label={label} aria-disabled={!to} onClick={() => { if (to) onPick(to); }} className={cn('grid size-11 place-items-center rounded-full text-foreground aria-disabled:opacity-40', PRESS)}>
                <Icon className="size-4" aria-hidden="true" />
              </button>
            );
          })}
        </span>
      </figcaption>
      {/* Room for the chosen bar's own figure above it, and the axis figures that sit half outside. */}
      <div className="flex gap-2 pb-2 pt-4">
        <div aria-hidden="true" className={cn('relative w-10 shrink-0 text-xs tabular-nums text-muted-foreground', height)}>
          {ticks.map(tick => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${at(tick)}%` }}>{tick < 0 && '−'}{axisMoney(Math.abs(tick))}</span>)}
        </div>
        <div role="group" aria-label={`${bars.what} by month`} className={cn('relative flex min-w-0 flex-1', height)}>
          <span aria-hidden="true" className="absolute inset-x-0 border-t border-input" style={{ bottom: `${at(0)}%` }} />
          {months.map(({ month, value, limit, over, expected }, i) => {
            const chosen = month === on;
            const bad = value < 0 || (over ?? (limit !== undefined && value > limit));
            return (
              <button
                key={month}
                type="button"
                aria-pressed={chosen}
                aria-label={`${monthName(month, today)}: ${money(value)}${expected ? ' expected' : ''}${limit === undefined ? '' : `, budget ${money(limit)}`}`}
                onClick={() => onPick(month)}
                className={cn('group relative h-full !min-w-0 flex-1 rounded-lg', FOCUS)}
              >
                <span className="absolute inset-x-[12%] inset-y-0">
                  <CellColumn
                    value={value} low={low} high={high} index={i}
                    className={cn(
                      'transition-colors duration-150',
                      // Not paid yet, so paler; striped would read as written off.
                      expected && 'opacity-50', chosen ? (bad ? 'bg-destructive' : 'bg-ribbon') : ink ? cn(ink, NIGHT_BAR, expected ? 'dark:opacity-25' : '[@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-80') : 'bg-input [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-muted-foreground/70',
                    )}
                  />
                </span>
                {limit !== undefined && <span aria-hidden="true" className={cn('absolute inset-x-0 border-t-2 border-foreground/60', low === 0 && 'cells-line')} style={low === 0 ? lineAt(at0(limit) / high) : { bottom: `${at(at0(limit))}%` }} />}
                {chosen && !tall && (
                  <b
                    aria-hidden="true"
                    className={cn('pointer-events-none absolute z-10 whitespace-nowrap rounded-md px-2 text-xs leading-5 tabular-nums', bad ? 'bg-destructive text-destructive-foreground' : 'bg-ribbon text-ribbon-foreground', i > 8 ? 'right-0' : i < 3 ? 'left-0' : 'left-1/2 -translate-x-1/2')}
                    style={{ bottom: `calc(${at(Math.max(0, value))}% + 4px)` }}
                  >{money(value)}</b>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {/* Three letters where twelve of them fit side by side, else one. */}
      <div aria-hidden="true" className="ml-12 [container-type:inline-size]">
        <div className="flex text-xs tracking-tight text-muted-foreground">
          {months.map(({ month }) => {
            const name = monthName(month, month);
            return <span key={month} className={cn('min-w-0 flex-1 text-center', month === on && 'font-bold text-foreground')}>{name[0]}<span className="hidden [@container(min-width:15.75rem)]:inline">{name.slice(1, 3)}</span></span>;
          })}
        </div>
      </div>
      {months.some(m => m.expected) && <p className="mt-1 text-xs text-muted-foreground">Paler: still to come.</p>}
    </figure>
  );
}

/** Where a line across a column of cells sits, as a share of the scale. With `cells-line` it keeps to whole cells, so a column under it never stands above it. */
export const lineAt = (share: number) => ({ '--of': share }) as CSSProperties;

/** How full something is. */
export const ShareBar = ({ value, of, over, thin, ink = 'bg-chart-2' }: { value: number; of: number; over?: boolean; thin?: boolean; ink?: string }) => (
  <span aria-hidden="true" className={cn('ticks block overflow-hidden bg-muted', thin ? 'h-2' : 'h-4')}>
    <span className={cn('block h-full', over ? 'bg-destructive' : ink)} style={{ width: `${of > 0 ? Math.min(100, Math.max(0, (value / of) * 100)) : 0}%` }} />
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
