import { useMemo, useState } from 'react';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import type { UkTaxInput } from '@/lib/finance/uk-tax-core';
import { cn } from '@/lib/utils';
import { PRESS } from '../links/pieces';
import { FIGURE } from '../ui';
import { KEPT_PARTS, keptBands, keptChanges, keptSteps, type KeptChange, type KeptPart } from './calculator-model';
import { axisMoney } from './overview-model';
import { BAND_LABEL } from './tax-rates-model';

const STEP = 10_000;
const PART: Record<KeptPart, string> = {
  pension: 'Pension', tax: 'Income tax', ni: 'National Insurance', loan: 'Student loan', charge: 'Child benefit charge',
};
const thousands = (n: number) => `£${Math.round(n / 1000)}k`;
const share = (n: number) => `${Math.round((n / STEP) * 100)}%`;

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

/**
 * The next raises on top of a salary, £10k at a time: how much of each reaches take-home.
 * A column is £10k tall. Pressing one says where the rest of it goes, and what changes on the way.
 */
export function KeptChart({ input }: { input: UkTaxInput }) {
  const steps = useMemo(() => keptSteps(input, STEP), [input]);
  const changes = useMemo(() => keptChanges(keptBands(input, steps[steps.length - 1]!.to)), [input, steps]);
  const [open, setOpen] = useState(0);
  const step = steps[open]!;
  const moved = changes.filter(c => c.at >= step.from && c.at < step.to);

  return (
    <div className="[container-type:inline-size]">
      <div className="grid grid-cols-1 gap-4 [@container(min-width:44rem)]:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-2">
          <div role="group" aria-label="Each £10k on top" className="flex gap-1 [@container(min-width:21rem)]:gap-2">
            {steps.map((s, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === open}
                aria-label={`${formatWholeGBP(s.from)} to ${formatWholeGBP(s.to)}: you keep ${formatWholeGBP(s.kept)} of it`}
                onClick={() => setOpen(i)}
                className={cn(
                  // As many as fit at a fingertip wide each.
                  '!min-w-0 flex-1 flex-col items-stretch gap-2 rounded-2xl text-xs tabular-nums', PRESS,
                  i < 5 ? 'flex' : i < 6 ? 'hidden [@container(min-width:18rem)]:flex' : i < 8 ? 'hidden [@container(min-width:26rem)]:flex' : 'hidden [@container(min-width:60rem)]:flex',
                )}
              >
                <span className="flex h-48 flex-col justify-end overflow-hidden rounded-xl bg-well">
                  <span
                    className={cn('flex justify-center rounded-xl pt-2 tracking-tight', i === open ? 'bg-positive font-bold text-card' : 'bg-positive/30 text-foreground')}
                    style={{ height: `${Math.min(100, Math.max(12, (s.kept / STEP) * 100))}%` }}
                  >
                    {axisMoney(s.kept)}
                  </span>
                </span>
                <span className={cn('text-center tracking-tight', i === open ? 'font-bold' : 'text-muted-foreground')}>{thousands(s.to)}</span>
              </button>
            ))}
          </div>
          <p className="m-0 text-center text-xs text-muted-foreground">Filled: kept. Below: new salary.</p>
        </div>

        <div aria-live="polite" className="flex min-w-0 flex-col gap-4 self-start rounded-xl bg-well p-4 text-sm">
          <div className="flex flex-col gap-1">
            <b>{formatWholeGBP(step.from)} to {formatWholeGBP(step.to)}</b>
            <span className="flex flex-wrap items-baseline gap-x-2"><span className={cn(FIGURE, 'text-2xl text-positive')}>{formatWholeGBP(step.kept)}</span>{share(step.kept)} kept</span>
          </div>
          <dl className="m-0 flex flex-col gap-2">
            {KEPT_PARTS.filter(k => step.parts[k] > 0).map(k => (
              <div key={k} className="flex items-baseline justify-between gap-2">
                <dt>{PART[k]}</dt>
                <dd className="m-0 whitespace-nowrap tabular-nums"><span className="text-xs text-muted-foreground">{share(step.parts[k])}</span> <b>{formatWholeGBP(step.parts[k])}</b></dd>
              </div>
            ))}
          </dl>
          {moved.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 border-t border-border p-0 pt-4 text-xs text-muted-foreground">
              {moved.map(c => <li key={c.at}><b className="text-foreground">From {axisMoney(c.at)}</b> {reasons(c).join('; ')}</li>)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
