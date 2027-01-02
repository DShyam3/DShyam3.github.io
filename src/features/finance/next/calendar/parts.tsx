import type { ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { formatGBP } from '../../utils/calculations';
import { useThings } from '../links/context';
import { PRESS, ThingFace } from '../links/pieces';
import { dayKey, splitKey, type ThingKey } from '../links/things';
import { PAY, type ComingRow } from './calendar-model';

/** What every calendar in Finance is drawn with, so a month and a day look the same wherever they are. */

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export type StripLook = 'off' | 'half' | 'open' | 'sick';

/** What a square stands on. */
const GROUND: Record<StripLook, string> = {
  open: '[--ground:hsl(var(--card))]',
  off: '[--ground:color-mix(in_srgb,hsl(var(--chart-1))_28%,hsl(var(--card)))]',
  half: '[--ground:color-mix(in_srgb,hsl(var(--chart-1))_12%,hsl(var(--card)))]',
  sick: '[--ground:color-mix(in_srgb,hsl(var(--chart-5))_25%,hsl(var(--card)))]',
};
const EDGE = {
  open: { all: 'border-y border-dashed border-chart-1', starts: 'border-l', ends: 'border-r' },
  picked: { all: 'border-y-2 border-primary', starts: 'border-l-2', ends: 'border-r-2' },
};

/** The month's name, and a step either way. */
export function MonthHead({ title, onStep, ends = [false, false], children }: {
  title: ReactNode;
  onStep: (by: 1 | -1) => void;
  /** Nothing further back, and nothing further on. */
  ends?: readonly [boolean, boolean];
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 aria-live="polite" className="min-w-0 text-xl font-bold tracking-tight">{title}</h2>
      <div className="flex items-center">
        {children}
        {([[-1, 'Previous month', ChevronLeft, ends[0]], [1, 'Next month', ChevronRight, ends[1]]] as const).map(([by, label, Icon, end]) => (
          <button key={label} type="button" aria-label={label} aria-disabled={end} onClick={() => { if (!end) onStep(by); }} className={cn('grid size-11 place-items-center rounded-full aria-disabled:opacity-40', PRESS)}>
            <Icon className="size-5" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

export const HeadButton = ({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) => (
  <button type="button" onClick={onClick} className={cn('min-h-11 rounded-full px-2 text-sm font-medium text-muted-foreground [@container(min-width:20rem)]:px-4', PRESS, className)}>{children}</button>
);

export const WeekDays = () => (
  <div role="row" className="grid grid-cols-7 pb-1 text-center text-xs text-muted-foreground">
    {WEEK.map(name => <span key={name} role="columnheader">{name}</span>)}
  </div>
);

/** One bar for days that belong together, in one colour, round at both ends of every row it is on. */
export function Strip({ look, joins: [before, after], small }: {
  look: StripLook | 'picked';
  /** Whether the bar carries on into the days beside it. */
  joins: readonly [boolean, boolean];
  small?: boolean;
}) {
  const edge = look === 'open' || look === 'picked' ? EDGE[look] : null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'absolute left-0', small ? 'inset-y-px' : 'top-1 h-10',
        // Over the next square by a hair, or a seam shows where two meet.
        after && !edge ? '-right-px' : 'right-0',
        edge ? edge.all : [GROUND[look as StripLook], 'bg-[--ground]'], !before && ['rounded-l-full', edge?.starts], !after && ['rounded-r-full', edge?.ends],
      )}
    />
  );
}

export const SQUARE = cn(
  'relative flex !min-w-0 flex-col items-center gap-1 rounded-xl pt-1 text-center focus-visible:z-10',
  // What the marks stand on, which the ring between them is drawn in.
  '[--under:hsl(var(--card))] [@media(hover:hover)_and_(pointer:fine)]:hover:[--under:hsl(var(--muted))]', PRESS,
);

/** The inside of a day: the bar it is on, and its number in the middle of it, always in the same place. */
export function DayFace({ number, look, joins, picked, today, bold, quiet }: {
  number: number;
  look: StripLook | null;
  joins: readonly [boolean, boolean];
  /** Whether it is picked, and the days beside it in the row with it. */
  picked: readonly [boolean, boolean] | null;
  today: boolean;
  bold?: boolean;
  /** A weekend or bank holiday. On a bar the bar says it is off already. */
  quiet?: boolean;
}) {
  return (
    <>
      {look && <Strip look={look} joins={joins} />}
      {picked && <Strip look="picked" joins={picked} />}
      <span aria-hidden="true" data-face className="relative grid h-10 place-items-center">
        <span className={cn('grid size-8 place-items-center rounded-full text-sm tabular-nums', today ? 'bg-seal font-bold text-seal-foreground' : bold ? 'font-bold' : quiet && !look && 'text-muted-foreground')}>{number}</span>
      </span>
    </>
  );
}

/** What lands on a day, under its number: up to three pictures in one stack, the first on top. */
export function DayMarks({ marks, fades, late, done }: {
  marks: readonly ThingKey[];
  /** The marks that are only expected. */
  fades?: readonly ThingKey[];
  /** The marks ringed as late. */
  late?: readonly ThingKey[];
  done?: boolean;
}) {
  if (marks.length === 0) return null;
  return (
    <span aria-hidden="true" className="flex items-center gap-1">
      <span className="isolate flex">
        {marks.map((thing, i) => (
          // Its own ground, or a faded mark would show the one under it.
          <span
            key={thing}
            style={{ zIndex: marks.length - i }}
            className={cn(MARK_SHAPE, 'relative bg-[--under]', late?.includes(thing) ? 'ring-2 ring-destructive' : marks.length > 1 && 'ring-2 ring-[color:var(--under)]', i > 0 && '-ml-3 [@container(min-width:19rem)]:-ml-2')}
          >
            <ThingFace thing={thing} className={cn('size-5 text-xs [@container(min-width:40rem)]:size-6', fades?.includes(thing) && 'opacity-50')} />
          </span>
        ))}
      </span>
      {done && <Check className="hidden size-3 text-positive [@container(min-width:40rem)]:block" />}
    </span>
  );
}

export const ROW_NOTE: Record<ComingRow['look'], string> = {
  pay: '', paid: '', due: '', late: 'late', expected: 'expected', repeat: 'expected', back: 'comes back', card: 'card payment, expected', statement: 'statement due',
};

/** One bill, payment or payday in a list: its picture, its name over a quiet line, and what it came to. Opens its card. */
export function MoneyRow({ row: { date, thing, name, amount, look }, line }: { row: ComingRow; line: string }) {
  const { links, openThing } = useThings();
  const own = thing && splitKey(thing)?.kind !== 'payslip' ? links().brief(thing)?.name ?? 'Bill' : 'Pay';
  return (
    <button type="button" onClick={() => openThing(thing ?? dayKey(date))} className={cn('flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1 text-sm', PRESS, 'focus-visible:ring-inset')}>
      <ThingFace thing={thing ?? PAY} className="size-8 text-xs" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-medium">{name ?? own}</span>
          {amount !== null && (
            <span className={cn('shrink-0 tabular-nums', look === 'back' ? 'text-muted-foreground' : 'font-bold', look === 'pay' && 'text-positive')}>{(look === 'pay' || look === 'expected') && '+'}{formatGBP(amount)}</span>
          )}
        </span>
        {line && <span className={cn('truncate text-xs', look === 'late' ? 'text-destructive' : 'text-muted-foreground')}>{line}</span>}
      </span>
    </button>
  );
}

export const Swatch = ({ look }: { look: StripLook }) => <span className={cn('h-4 w-6 rounded-full', GROUND[look], look === 'open' ? 'border border-dashed border-chart-1' : 'bg-[--ground]')} />;

/** What the marks in this month mean, and only those that are in it. */
export function Key({ entries }: { entries: readonly (readonly [name: string, here: boolean, mark: ReactNode, className?: string])[] }) {
  const here = entries.filter(entry => entry[1]);
  if (here.length === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {here.map(([name, , mark, className]) => (
        <span key={name} className={cn('flex min-h-5 items-center gap-2', className)}><span aria-hidden="true" className="flex">{mark}</span>{name}</span>
      ))}
    </p>
  );
}
