import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import type { UkTaxInput } from '@/lib/finance/uk-tax-core';
import { cn } from '@/lib/utils';
import { FIGURE } from '../ui';
import { payPoint, payPoints, poundSplit, type KeptChange, type KeptPart, type PayPoint } from './calculator-model';
import { axisMoney } from './overview-model';
import { BAND_LABEL } from './tax-rates-model';

const PART: Record<KeptPart, string> = {
  pension: 'Pension', tax: 'Income tax', ni: 'National Insurance', loan: 'Student loan', charge: 'Child benefit charge',
};

/** Bottom of the stack first, in the colours of "Where it goes"; take-home is the only solid one. */
const STACKED = [
  { key: 'takeHome', label: 'Take-home', fill: 'fill-positive', swatch: 'bg-positive' },
  { key: 'pension', label: PART.pension, fill: 'fill-chart-2/60', swatch: 'bg-chart-2/60' },
  { key: 'loan', label: PART.loan, fill: 'fill-muted-foreground/40', swatch: 'bg-muted-foreground/40' },
  { key: 'ni', label: PART.ni, fill: 'fill-chart-4/60', swatch: 'bg-chart-4/60' },
  { key: 'tax', label: PART.tax, fill: 'fill-chart-5/60', swatch: 'bg-chart-5/60' },
] as const;

/** Plain words for what moves at one point. */
const reasons = (c: KeptChange): string[] =>
  c.parts.map(({ part, from, to }) => {
    const move = `${from}p to ${to}p`;
    if (part === 'tax') {
      const band = c.taxBand ? `${BAND_LABEL[c.taxBand] ?? c.taxBand} rate` : 'Income tax';
      if (c.taper === 'starts') return `tax-free allowance starts to shrink, tax ${move}`;
      if (c.taper === 'ends') return `allowance all gone, tax ${move}`;
      return from === 0 ? `income tax starts, ${to}p` : `${band.toLowerCase()}, tax ${move}`;
    }
    const name = part === 'ni' ? PART.ni : PART[part].toLowerCase();
    return from === 0 ? `${name} starts, ${to}p` : to === 0 ? `${name} stops` : `${name} ${move}`;
  });

/** Arrow keys move the reading this far; Page keys ten times as far. */
const KEY_STEP = 1_000;
/** A finger or mouse reads to the nearest of these. */
const POINT_STEP = 500;

/**
 * Where pay goes at every salary from nothing up: the parts stacked to the full pay, take-home at the bottom.
 * The person's own pay is marked; dragging or the arrow keys read any other.
 */
export function PayChart({ input }: { input: UkTaxInput }) {
  const { max, points, changes } = useMemo(() => payPoints(input), [input]);
  const own = useMemo(() => payPoint(input, Math.min(max, Math.max(0, input.income || 0))), [input, max]);
  // A reading belongs to the input it was taken from; an edit goes back to the person's own pay.
  const [picked, setPicked] = useState<{ of: UkTaxInput; pay: number }>();
  const pay = picked?.of === input ? picked.pay : own.pay;
  const read = useMemo(() => payPoint(input, pay), [input, pay]);
  const split = useMemo(() => poundSplit({ ...input, income: pay }), [input, pay]);
  const descriptionId = useId();

  const shown = STACKED.filter(s => s.key === 'takeHome' || points.some(p => p[s.key] >= 0.5));
  // With child benefit the stack stands that much above the pay.
  const top = Math.max(max, ...points.map(p => p.pay + p.childBenefit));
  const x = (v: number) => (v / max) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const ticks = [0, 1, 2, 3, 4].map(i => (max * i) / 4);

  // Each area runs between one running total and the next, never below nought.
  let under = points.map(() => 0);
  const areas = shown.map(s => {
    const over = points.map((_, i) => under[i]! + points[i]![s.key]);
    const edge = (totals: number[]) => points.map((p, i) => `${x(p.pay)},${y(Math.max(0, totals[i]!))}`);
    const shape = [...edge(over), ...edge(under).reverse()].join(' ');
    under = over;
    return { ...s, shape };
  });

  const set = (next: number) => setPicked({ of: input, pay: Math.min(max, Math.max(0, next)) });
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && !e.buttons) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture?.(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * max;
    // Close to their own pay is their own pay, so there is a way back to it.
    set(Math.abs(at - own.pay) <= max / 60 ? own.pay : Math.round(at / POINT_STEP) * POINT_STEP);
  };
  const onKey = (e: KeyboardEvent) => {
    const by: Record<string, number> = {
      ArrowLeft: -KEY_STEP, ArrowDown: -KEY_STEP, ArrowRight: KEY_STEP, ArrowUp: KEY_STEP,
      PageDown: -10 * KEY_STEP, PageUp: 10 * KEY_STEP,
    };
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      return set(e.key === 'Home' ? 0 : max);
    }
    const move = by[e.key];
    if (move === undefined) return;
    e.preventDefault();
    const next = move < 0 ? Math.ceil((pay + move) / KEY_STEP) * KEY_STEP : Math.floor((pay + move) / KEY_STEP) * KEY_STEP;
    // Stop on their own pay on the way past it.
    set((pay - own.pay) * (next - own.pay) < 0 ? own.pay : next);
  };

  const near = changes
    .filter(c => Math.abs(c.at - pay) <= max / 100)
    .sort((a, b) => Math.abs(a.at - pay) - Math.abs(b.at - pay))[0];
  const note = near && `From ${axisMoney(near.at)}: ${reasons(near).join('; ')}`;
  const amounts = (p: PayPoint) => `${formatWholeGBP(p.takeHome)} take-home a year, ${formatWholeGBP(p.takeHome / 12)} a month`;

  return (
    <div className="[container-type:inline-size]">
      <div className="grid grid-cols-1 gap-4 [@container(min-width:44rem)]:grid-cols-[minmax(0,1fr)_18rem]">
        <figure className="m-0 flex min-w-0 flex-col gap-1 text-xs tabular-nums">
          {/* Their own take-home, over their own line. */}
          <div className="ml-12 mr-4 h-6">
            <b
              className="relative inline-block whitespace-nowrap rounded-full bg-foreground px-2 py-1 text-background"
              style={{ left: `${x(own.pay)}%`, transform: `translateX(-${x(own.pay)}%)` }}
            >
              You keep {formatWholeGBP(own.takeHome)}
            </b>
          </div>
          <div className="mr-4 flex gap-2">
            <div aria-hidden="true" className="relative h-64 w-10 shrink-0 text-muted-foreground">
              {ticks.map(t => <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${100 - y(t)}%` }}>{axisMoney(t)}</span>)}
            </div>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Pay to read, pounds a year"
              aria-describedby={descriptionId}
              aria-valuemin={0}
              aria-valuemax={max}
              aria-valuenow={Math.round(pay)}
              aria-valuetext={`${formatWholeGBP(pay)} pay: ${amounts(read)}, ${split.yours}p of the next £1 kept${note ? `. ${note}` : ''}`}
              onPointerDown={onPointer}
              onPointerMove={onPointer}
              onKeyDown={onKey}
              className="relative h-64 min-w-0 flex-1 cursor-ew-resize touch-pan-y select-none rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              {ticks.map(t => <span key={t} aria-hidden="true" className="absolute inset-x-0 border-t border-border" style={{ top: `${y(t)}%` }} />)}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
                {areas.map(a => <polygon key={a.key} points={a.shape} className={cn(a.fill, 'stroke-card')} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
              </svg>
              <span aria-hidden="true" className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${x(own.pay)}%` }} />
              <span aria-hidden="true" className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-card" style={{ left: `${x(own.pay)}%`, top: `${y(Math.max(0, own.takeHome))}%` }} />
              {pay !== own.pay && (
                <>
                  <span aria-hidden="true" className="absolute inset-y-0 w-px -translate-x-1/2 bg-foreground" style={{ left: `${x(pay)}%` }} />
                  <span aria-hidden="true" className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground" style={{ left: `${x(pay)}%`, top: `${y(Math.max(0, read.takeHome))}%` }} />
                </>
              )}
            </div>
          </div>
          <div aria-hidden="true" className="relative ml-12 mr-4 h-4 text-muted-foreground">
            {ticks.map((t, i) => (
              <span key={t} className="absolute whitespace-nowrap" style={{ left: `${x(t)}%`, transform: `translateX(-${i === 0 ? 0 : 50}%)` }}>{axisMoney(t)}</span>
            ))}
          </div>
          <figcaption className="ml-12 mr-4 text-center text-muted-foreground">Pay a year</figcaption>
          <p id={descriptionId} className="sr-only">
            Graph of where pay goes, from £0 to {formatWholeGBP(max)} a year, split into {shown.map(s => s.label.toLowerCase()).join(', ')}.
            At your pay of {formatWholeGBP(own.pay)}: {amounts(own)}.
          </p>
        </figure>

        <div className="flex min-w-0 flex-col gap-4 self-start rounded-xl bg-well p-4 text-sm">
          <div className="flex flex-col gap-1">
            <b>{pay === own.pay ? 'Your pay, ' : 'At '}{formatWholeGBP(pay)}</b>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span aria-hidden="true" className="size-3 self-center rounded-sm bg-positive" />
              <span className={cn(FIGURE, 'text-2xl text-positive')}>{formatWholeGBP(read.takeHome)}</span>take-home a year
            </span>
            <span className="text-muted-foreground">{formatWholeGBP(read.takeHome / 12)} a month · keeps {split.yours}p of the next £1</span>
          </div>
          <dl className="m-0 flex flex-col gap-2">
            {shown.slice(1).reverse().map(s => (
              <div key={s.key} className="flex items-center justify-between gap-2">
                <dt className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-sm', s.swatch)} />
                  {s.key === 'tax' && read.charge > 0 ? 'Tax and child benefit charge' : s.label}
                </dt>
                <dd className="m-0 whitespace-nowrap font-bold tabular-nums">{formatWholeGBP(read[s.key])}</dd>
              </div>
            ))}
            {read.childBenefit > 0 && (
              <div className="flex justify-between gap-2 text-muted-foreground">
                <dt>Child benefit, in take-home</dt>
                <dd className="m-0 whitespace-nowrap tabular-nums">{formatWholeGBP(read.childBenefit)}</dd>
              </div>
            )}
          </dl>
          {note && <p className="m-0 border-t border-border pt-4 text-xs text-muted-foreground">{note}</p>}
        </div>
      </div>
    </div>
  );
}
