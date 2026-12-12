import { useMemo, useState, type PointerEvent } from 'react';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import type { UkTaxInput } from '@/lib/finance/uk-tax-core';
import { cn } from '@/lib/utils';
import { KEPT_PARTS, keptChanges, keptCurve, keptSteps, type KeptChange, type KeptParts } from './calculator-model';
import { axisMoney } from './overview-model';
import { BAND_LABEL } from './tax-rates-model';

const PENCE_TICKS = [0, 25, 50, 75, 100];
const LAYERS = ['kept', ...KEPT_PARTS] as const;
type Layer = (typeof LAYERS)[number];

/** One hue per layer across the graph, the list and the table, as in "Where it goes"; graph fills are lighter so the kept line reads first. */
const LAYER: Record<Layer, { label: string; fill: string; swatch: string }> = {
  kept: { label: 'You keep', fill: 'fill-positive/70', swatch: 'bg-positive' },
  pension: { label: 'Pension', fill: 'fill-chart-2/40', swatch: 'bg-chart-2' },
  tax: { label: 'Income tax', fill: 'fill-chart-5/40', swatch: 'bg-chart-5' },
  ni: { label: 'National Insurance', fill: 'fill-chart-4/40', swatch: 'bg-chart-4' },
  loan: { label: 'Student loan', fill: 'fill-muted-foreground/40', swatch: 'bg-muted-foreground' },
  charge: { label: 'Child benefit charge', fill: 'fill-chart-3/40', swatch: 'bg-chart-3' },
};

const span = (b: { from: number; to: number }) => `${axisMoney(b.from)}–${axisMoney(b.to)}`;
const layersOf = (pence: number, parts: KeptParts): [Layer, number][] => [['kept', pence], ...KEPT_PARTS.map(k => [k, parts[k]] as [Layer, number])];
const Swatch = ({ layer }: { layer: Layer }) => <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-sm', LAYER[layer].swatch)} />;

/** Plain words for what moves at one step. */
const reasons = (c: KeptChange): { layer: Layer; text: string }[] =>
  c.parts.map(({ part, from, to }) => {
    const move = `${from}p → ${to}p`;
    if (part === 'tax') {
      const band = c.taxBand ? `${BAND_LABEL[c.taxBand] ?? c.taxBand} rate` : 'Income tax';
      if (c.taper === 'starts') return { layer: part, text: `Tax-free allowance starts to shrink: tax ${move}` };
      if (c.taper === 'ends') return { layer: part, text: `Allowance all gone, ${band.toLowerCase()}: tax ${move}` };
      if (from === 0) return { layer: part, text: `Income tax starts: ${to}p` };
      return { layer: part, text: `${band}: tax ${move}` };
    }
    const name = LAYER[part].label;
    if (from === 0) return { layer: part, text: `${name} starts: ${to}p` };
    if (to === 0) return { layer: part, text: part === 'pension' ? `Pension stops: ${from}p back to you` : `${name} ends` };
    return { layer: part, text: `${name} ${move}` };
  });

/**
 * Where each extra £1 goes as salary rises, stacked to 100p with what is kept
 * at the bottom, then what changes at each step and the same split in £10k
 * steps. Pension counts as kept. Every figure comes from calculator-model.
 */
export function KeptChart({ input }: { input: UkTaxInput }) {
  const curve = useMemo(() => keptCurve(input), [input]);
  const changes = useMemo(() => keptChanges(curve.bands), [curve]);
  const steps = useMemo(() => keptSteps(input), [input]);
  const [hover, setHover] = useState<number | null>(null);

  const max = curve.maxIncome;
  const salary = Number.isFinite(input.income) && input.income > 0 ? input.income : 0;
  const pct = (n: number) => `${(n / max) * 100}%`;
  // The plot is drawn in a 1000 x 100 box and stretched; labels are HTML so they keep their size.
  const x = (n: number) => (n / max) * 1000;
  const line = curve.bands.map((b, i) => `${i ? 'V' : 'M0 '}${100 - b.pence}H${x(b.to)}`).join('');
  const present = LAYERS.filter(l => l === 'kept' || curve.bands.some(b => b.parts[l] > 0));

  // Every peak and the lowest stretch get a label; only the highest peak is called best.
  const marks = curve.bands.filter(b => b.mark !== null);
  const best = Math.max(...marks.filter(b => b.mark === 'sweet').map(b => b.pence));
  const showYou = salary > 0 && salary < max;
  // Quarter ticks only where the card is wide enough to keep them apart.
  const ticks = [0, 1, 2, 3, 4]
    .map(i => ({ t: (max / 4) * i, quarter: i % 2 === 1 }))
    .filter(({ t }) => !showYou || Math.abs(t - salary) / max > 0.08);

  const at = hover === null ? null : {
    band: curve.bands.find(b => hover >= b.from && hover < b.to) ?? curve.bands[curve.bands.length - 1],
    average: curve.average[Math.min(curve.average.length - 1, Math.max(0, Math.round(hover / 2000) - 1))],
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round((f * max) / 500) * 500);
  };

  const summary = `Where each extra pound goes, from £0 to ${axisMoney(max)}. ${changes.length} changes, listed below the chart.`;

  return (
    // Side by side only when the card itself is wide; the page's menus make the viewport a poor guide.
    <div className="[container-type:inline-size]">
      <div className="grid gap-6 [@container(min-width:48rem)]:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)]">
        <div className="flex min-w-0 flex-col gap-2">
          <figure className="m-0 flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
              {present.map(l => <span key={l} className="flex items-center gap-2"><Swatch layer={l} />{LAYER[l].label}</span>)}
            </div>

            <div className="flex gap-2">
              <div className="relative w-10 shrink-0" aria-hidden="true">
                {PENCE_TICKS.map(t => (
                  <span key={t} className="absolute right-0 translate-y-1/2 text-xs tabular-nums text-muted-foreground" style={{ bottom: `${t}%` }}>{t}p</span>
                ))}
              </div>
              <div
                role="img"
                aria-label={summary}
                className="relative h-64 min-w-0 flex-1 touch-pan-y select-none"
                onPointerMove={onMove}
                onPointerDown={onMove}
                onPointerLeave={() => setHover(null)}
              >
                <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
                  {curve.bands.map(b => {
                    let base = 100;
                    return layersOf(b.pence, b.parts).map(([l, v]) => {
                      base -= v;
                      return v > 0 && (
                        <rect key={`${b.from}-${l}`} x={x(b.from)} width={x(b.to) - x(b.from)} y={base} height={v} className={cn(LAYER[l].fill, 'stroke-card')} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      );
                    });
                  })}
                  <path d={line} fill="none" className="stroke-positive" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </svg>
                {PENCE_TICKS.slice(1, -1).map(t => (
                  <div key={t} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-card/70" style={{ bottom: `${t}%` }} />
                ))}

                {showYou && <div className="absolute inset-y-0 border-l-2 border-foreground" style={{ left: pct(salary) }} />}
                {/* Each label sits on the step it names, just above the kept line. */}
                {marks.map(b => {
                  const mid = (b.from + b.to) / 2 / max;
                  return (
                    <span
                      key={b.from}
                      className={cn('absolute whitespace-nowrap rounded-sm bg-card px-1 text-xs shadow-sm', mid < 0.12 ? '' : mid > 0.88 ? '-translate-x-full' : '-translate-x-1/2')}
                      // Held below the top so a high step's label stays inside the plot.
                      style={{ left: `${mid * 100}%`, bottom: `calc(${Math.min(b.pence, 88)}% + 4px)` }}
                    >
                      {b.mark === 'trap' ? 'Least ' : b.pence === best ? 'Best ' : ''}<b>{b.pence}p</b>
                    </span>
                  );
                })}

                {hover !== null && at && (
                  <>
                    <div className="pointer-events-none absolute inset-y-0 border-l border-foreground/60" style={{ left: pct(hover) }} />
                    <div
                      className="pointer-events-none absolute top-2 z-10 flex flex-col gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-sm"
                      style={hover / max > 0.6 ? { right: `calc(100% - ${pct(hover)} + 8px)` } : { left: `calc(${pct(hover)} + 8px)` }}
                    >
                      <b className="tabular-nums">Next £1 at {formatWholeGBP(hover)}</b>
                      {layersOf(at.band.pence, at.band.parts).filter(([, v]) => v > 0).map(([l, v]) => (
                        <span key={l} className="flex items-center gap-2 tabular-nums">
                          <Swatch layer={l} />
                          <span className="flex-1">{LAYER[l].label}</span>
                          <b>{v}p</b>
                        </span>
                      ))}
                      {at.average && <span className="tabular-nums text-muted-foreground">Across all {formatWholeGBP(at.average.income)}: {at.average.pence}p of each £1</span>}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="relative ml-12 h-4 text-xs tabular-nums text-muted-foreground" aria-hidden="true">
              {ticks.map(({ t, quarter }) => (
                <span
                  key={t}
                  className={cn('absolute', t === 0 ? '' : t === max ? '-translate-x-full' : '-translate-x-1/2', quarter && 'hidden [@container(min-width:30rem)]:inline')}
                  style={{ left: pct(t) }}
                >
                  {axisMoney(t)}
                </span>
              ))}
              {showYou && <b className="absolute -translate-x-1/2 text-foreground" style={{ left: pct(salary) }}>You</b>}
            </div>

            <figcaption className="text-xs text-muted-foreground">Each column is the next £1 at that salary. The green layer is what you keep.</figcaption>
          </figure>

            {changes.length > 0 && (
              // A lifted finger also leaves, so touch keeps the row it tapped.
              <table className="mt-2 w-full text-sm" onPointerLeave={e => { if (e.pointerType !== 'touch') setHover(null); }}>
                <caption className="pb-2 text-left text-xs text-muted-foreground">Why it steps · tap or point at a row to find it on the chart</caption>
                <thead className="sr-only">
                  <tr><th scope="col">From</th><th scope="col">What changes</th><th scope="col">You keep</th></tr>
                </thead>
                <tbody>
                  {changes.map(c => (
                    <tr
                      key={c.at}
                      onPointerEnter={() => setHover(c.at)}
                      onPointerDown={() => setHover(c.at)}
                      className={cn('border-t border-border align-top', hover === c.at && 'bg-muted')}
                    >
                      <th scope="row" className="w-20 py-2 pl-2 text-left font-bold tabular-nums">{axisMoney(c.at)}</th>
                      <td className="py-2">
                        <ul className="m-0 flex list-none flex-col gap-1 p-0">
                          {reasons(c).map(r => (
                            <li key={r.text} className="flex items-center gap-2"><Swatch layer={r.layer} />{r.text}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="whitespace-nowrap py-2 pl-3 pr-2 text-right tabular-nums">
                        <b>{c.pence}p</b>{' '}
                        <span className="text-xs text-muted-foreground">{c.pence > c.was ? '+' : '−'}{Math.abs(c.pence - c.was)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </div>

        <table className="w-full self-start text-sm tabular-nums">
          <caption className="sr-only">What each £10,000 of salary keeps, and where the rest goes</caption>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="pb-2 pl-2 text-left font-normal">Next £10k</th>
              <th scope="col" className="pb-2 text-right font-normal">You keep</th>
              <th scope="col" className="pb-2 pl-3 pr-2 text-right font-normal">Each £1</th>
            </tr>
          </thead>
          <tbody>
            {steps.map(s => (
              <tr key={s.from} aria-current={s.mine ? 'true' : undefined} className={cn('border-t border-border', s.mine && 'bg-primary/10 font-bold')}>
                <th scope="row" className={cn('py-1 pl-2 text-left', s.mine ? 'font-bold' : 'font-normal')}>{span(s)}</th>
                <td className="py-1 text-right">{formatWholeGBP(s.kept)}</td>
                <td className="py-1 pl-3 pr-2">
                  <span className="flex items-center justify-end gap-2">
                    {s.pence}p
                    <span className="flex h-2 w-16 gap-px" aria-hidden="true">
                      {layersOf(s.pence, s.parts).filter(([, v]) => v > 0).map(([l, v]) => (
                        <span key={l} className={cn('h-full rounded-sm', LAYER[l].swatch)} style={{ flex: `${v} 1 0` }} />
                      ))}
                    </span>
                    <span className="sr-only">
                      {layersOf(s.pence, s.parts).filter(([l, v]) => l !== 'kept' && v > 0).map(([l, v]) => `${v}p ${LAYER[l].label}`).join(', ')}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
