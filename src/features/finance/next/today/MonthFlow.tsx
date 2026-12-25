import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { MonthMoney } from '@/lib/finance/month-money';
import { formatWholeGBP } from '@/features/finance/utils/calculations';
import { cn } from '@/lib/utils';
import { pathForTab } from '../../surfaces';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { useThings } from '../links/context';
import { FOCUS, PRESS, ThingFace } from '../links/pieces';
import { monthName, type ThingKey } from '../links/things';
import { CARD, FIGURE } from '../ui';

export interface FlowFace { thing: ThingKey; done?: boolean }

interface Row {
  label: string;
  gone: number;
  toCome: number;
  /** Solid for what has gone, pale for what is to come. */
  tone: readonly [string, string];
  faces: FlowFace[];
  bad?: boolean;
  open?: () => void;
  to?: string;
}

const FACES = 4;

/** Where the month's money goes: one bar shared between its parts, and a row for each. */
export function MonthFlow({ money: flow, faces, today, unavailable, children }: {
  money: MonthMoney;
  faces: Record<MonthMoney['parts'][number]['key'], FlowFace[]>;
  today: string;
  /** Why there is nothing to draw. */
  unavailable: string | null;
  /** Under the rows, whether or not the month is drawn. */
  children?: ReactNode;
}) {
  const { openThing } = useThings();
  const month = today.slice(0, 7);
  const name = monthName(month, today);
  const moneyIn = flow.landed + flow.expected;
  const PART = {
    bills: { label: 'Bills', tone: ['bg-chart-2', 'bg-chart-2/30'], open: () => openThing('bills:all') },
    spending: { label: 'Spending', tone: ['bg-chart-4', 'bg-chart-4/30'], open: () => openThing(`month:${month}`) },
    goals: { label: 'Goals', tone: ['bg-chart-1', 'bg-chart-1/30'], to: pathForTab('goals') },
  } as const;
  const rows: Row[] = [
    ...flow.parts.filter(p => p.gone + p.toCome > 0).map(p => ({ ...PART[p.key], gone: p.gone, toCome: p.toCome, faces: faces[p.key] })),
    // With nothing in yet, every pound out would read as a pound short.
    ...(moneyIn > 0 && Math.abs(flow.spare) >= 1
      ? [{ label: flow.spare < 0 ? 'Short' : 'Spare', tone: ['bg-input', 'bg-input'] as const, gone: 0, toCome: Math.abs(flow.spare), faces: [], bad: flow.spare < 0, to: pathForTab('scenarios') }] : []),
  ];

  return (
    <section aria-label={`${name}'s money`} className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <h2 className="text-base font-bold">{name}’s money</h2>
      {unavailable || rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{unavailable ? `${unavailable}, so the month is not drawn.` : 'Your pay, bills and spending show here once there are some.'}</p>
      ) : (
        <>
          <button type="button" onClick={() => openThing(`month:${month}`)} className={cn('-my-2 flex min-h-11 flex-wrap items-baseline gap-x-2 self-start rounded-xl text-left text-sm text-muted-foreground', FOCUS)}>
            <span className={cn(FIGURE, 'text-3xl text-foreground')}>{formatWholeGBP(moneyIn)}</span>
            {moneyIn === 0 ? 'in, none seen yet' : flow.expected > 0 ? `in, ${formatWholeGBP(flow.expected)} of it to come` : 'in'}
          </button>
          {/* Each part has its own ends and a least width: clipped to one shape, a small first part was a sliver of its corner. */}
          <div aria-hidden="true" className="flex h-5 gap-1">
            {rows.filter(row => !row.bad).map(row => (
              <span key={row.label} className="flex min-w-6 overflow-hidden rounded-full" style={{ flex: `${row.gone + row.toCome} 1 0` }}>
                {[row.gone, row.toCome].map((amount, i) => amount > 0 && <span key={row.tone[i]} className={cn('min-w-3', row.tone[i])} style={{ flex: `${amount} 1 0` }} />)}
              </span>
            ))}
          </div>
          <ul className="-mx-2 -mb-2 grid grid-cols-1 gap-x-6 [@container(min-width:56rem)]:grid-cols-2">
            {rows.map(row => {
              const press = cn('flex min-h-14 w-full items-center gap-3 rounded-xl px-2', PRESS);
              const words = (
                <>
                  <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', row.bad ? 'bg-destructive' : row.tone[0])} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm">{row.label}</span>
                    {row.to !== pathForTab('scenarios') && (
                      <span className="text-xs text-muted-foreground">{row.toCome <= 0 ? 'all gone' : row.gone > 0 ? `${formatWholeGBP(row.toCome)} to come` : 'to come'}</span>
                    )}
                  </span>
                  {/* No room for them beside the amount on the narrowest phones. */}
                  <span className="contents [@container(max-width:20rem)]:hidden"><Faces faces={row.faces} /></span>
                  <span className={cn('min-w-16 text-right font-bold tabular-nums', row.bad && 'text-destructive')}>{formatWholeGBP(row.gone + row.toCome)}</span>
                </>
              );
              return <li key={row.label}>{row.to ? <Link to={row.to} className={press}>{words}</Link> : <button type="button" onClick={row.open} className={press}>{words}</button>}</li>;
            })}
          </ul>
        </>
      )}
      {children}
    </section>
  );
}

/** What is in a part, as a picture: the row's own card lists each. What is paid is faded. */
const Faces = ({ faces }: { faces: FlowFace[] }) => (
  <span aria-hidden="true" className="flex shrink-0 items-center pl-2">
    {faces.slice(0, FACES).map(({ thing, done }) => (
      <span key={thing} className={cn(MARK_SHAPE, '-ml-2 bg-card ring-2 ring-card')}><ThingFace thing={thing} className={cn('size-7', done && 'opacity-40')} /></span>
    ))}
    {faces.length > FACES && <span className="pl-1 text-xs text-muted-foreground">+{faces.length - FACES}</span>}
  </span>
);
