import { Minus, Plus } from '@/components/ui/icons';
import { Link } from 'react-router-dom';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { pathForTab } from '../../surfaces';
import { PRESS } from '../links/pieces';
import { glance } from '../spending/budgets-model';
import { CARD, FIGURE, LINK } from '../ui';

const STEP = 25;
const ROUND = cn('grid size-11 shrink-0 place-items-center rounded-full bg-muted aria-disabled:opacity-40', PRESS);

/** What goes to goals each month, in one amount. Moving it tries it; the page saves. */
export function PutAway({ total, top, spare, onTotal }: {
  total: number;
  /** The end of the slider. */
  top: number;
  /** What is left of a month's pay after every budget and this. Null when pay or budgets are not known. */
  spare: number | null;
  onTotal: (total: number) => void;
}) {
  const next = (way: 1 | -1) => Math.max(0, (way > 0 ? Math.floor(total / STEP) + 1 : Math.ceil(total / STEP) - 1) * STEP);
  return (
    <section aria-label="Put away each month" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-base font-bold">Put away each month</h2>
        <span className={cn(FIGURE, 'shrink-0 text-3xl leading-none')}>{glance(total)}</span>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label="£25 less" aria-disabled={total <= 0} onClick={() => { if (total > 0) onTotal(next(-1)); }} className={ROUND}><Minus aria-hidden="true" className="size-4" /></button>
        <Slider id="put-away" aria-label="Put away each month" aria-valuetext={glance(total)} min={0} max={Math.max(top, total)} step={STEP} value={[total]} onValueChange={([value]) => onTotal(value!)} className="h-11 min-w-0 flex-1" />
        <button type="button" aria-label="£25 more" onClick={() => onTotal(next(1))} className={ROUND}><Plus aria-hidden="true" className="size-4" /></button>
      </div>
      <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
        {spare !== null && <span><b className={cn('tabular-nums', spare < 0 ? 'text-destructive' : 'text-foreground')}>{glance(spare)}</b> {spare < 0 ? 'more than your budgets leave' : 'spare after your budgets'}</span>}
        <Link to={pathForTab('budget')} className={cn(LINK, 'ml-auto')}>Budgets</Link>
      </p>
    </section>
  );
}
