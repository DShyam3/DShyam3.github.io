import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatGBP } from '../../utils/calculations';
import { Choices } from '../form';
import { PairBars, PRESS, ThingFace } from '../links/pieces';
import { useThings } from '../links/context';
import { keyOf } from '../links/things';
import { CARD, FIGURE } from '../ui';
import { sumOf, type Regular, type RegularKind, type Regulars } from './regulars';
import { changeText } from './spending-model';

const KINDS: readonly (readonly [RegularKind, string])[] = [['eating', 'Food out'], ['groceries', 'Groceries'], ['travel', 'Travel'], ['other', 'Other']];
const ROWS = 5;

const visitsText = ({ visits, spent }: Regular): string =>
  visits === 0 ? 'no visits' : `${visits} ${visits === 1 ? 'visit' : 'visits'}, ${formatGBP(spent / visits)} each`;

/** Places gone back to, over the last 12 months whatever dates the page shows, each beside the 12 before. */
export function RegularsCard({ places, comparable }: Regulars) {
  const kinds = KINDS.filter(([kind]) => places.some(place => place.kind === kind));
  const [picked, setPicked] = useState<RegularKind>('eating');
  const [all, setAll] = useState(false);
  const { openThing } = useThings();
  const kind = kinds.some(([key]) => key === picked) ? picked : kinds[0]?.[0];
  if (!kind) return null;
  const rows = places.filter(place => place.kind === kind);
  const shown = all ? rows : rows.slice(0, ROWS);
  const { spent, before, up, down } = sumOf(rows);
  const most = Math.max(...rows.flatMap(place => [place.spent, comparable ? place.before : 0]));
  const change = comparable && changeText(spent, before, 'the 12 months before');
  const moved = comparable && rows.length > 1 ? [
    up && `${up.name} ${formatGBP(up.spent - up.before)} more`,
    down && `${down.name} ${formatGBP(down.before - down.spent)} less`,
  ].filter(Boolean).join(', ') : '';
  const hasBefore = comparable && shown.some(place => place.before > 0);
  return (
    <section aria-label="Your regulars" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">Your regulars</h2>
        <span className="shrink-0 text-sm text-muted-foreground">last 12 months</span>
      </div>
      {kinds.length > 1 && <Choices label="Kind of place" value={kind} options={kinds} onChange={next => { setPicked(next); setAll(false); }} />}
      <div aria-live="polite">
        <p className={cn(FIGURE, 'font-mono text-2xl')}>{formatGBP(spent)}</p>
        {change && <p className="text-sm tabular-nums">{change}</p>}
        {moved && <p className="text-sm tabular-nums text-muted-foreground [overflow-wrap:anywhere]">Most changed: {moved}</p>}
      </div>
      {hasBefore && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="ticks inline-block h-3 w-4 bg-chart-2" />
            Last 12 months
          </span>
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="ticks inline-block h-2 w-4 bg-input" />
            12 months before
          </span>
        </div>
      )}
      <ul className="-mx-2">
        {shown.map(place => (
          <li key={place.key}>
            <button type="button" onClick={() => openThing(keyOf('shop', place.shop))} className={cn('flex w-full min-w-0 items-start gap-3 rounded-xl px-2 py-2 text-sm', PRESS)}>
              <ThingFace thing={keyOf('shop', place.shop)} className="size-8" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-baseline justify-between gap-3">
                  <b className="min-w-0 [overflow-wrap:anywhere]">{place.name}</b>
                  <b className="shrink-0 tabular-nums">{formatGBP(place.spent)}</b>
                </span>
                <PairBars now={place.spent} before={comparable ? place.before : undefined} most={most} />
                <span className="flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-muted-foreground">
                  <span>{visitsText(place)}</span>
                  {comparable && <span>{formatGBP(place.before)} before</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {/* It stays when pressed, and focus with it. */}
      {rows.length > ROWS && <Button type="button" variant="outline" className="h-11" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${rows.length - ROWS} more`}</Button>}
    </section>
  );
}
