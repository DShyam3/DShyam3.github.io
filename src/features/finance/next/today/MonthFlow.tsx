import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { MonthMoney } from '@/lib/finance/month-money';
import { cn } from '@/lib/utils';
import { pathForTab } from '../../surfaces';
import { useThings } from '../links/context';
import { MARK_SHAPE } from '../../components/MerchantAvatar';
import { FOCUS, ThingFace } from '../links/pieces';
import { money, monthName, type ThingKey } from '../links/things';
import { CARD, FIGURE } from '../ui';
import { flowSlots } from './today-model';

export interface FlowFace { thing: ThingKey; done?: boolean }

const FACES = 5;
const HEIGHT = 'h-[27rem] [@container(min-width:40rem)]:h-full [@container(min-width:40rem)]:min-h-[25rem]';

/** Where the month's money goes: in on the left, and out to each part, as wide as its share. */
export function MonthFlow({ money: flow, faces, today, unavailable }: {
  money: MonthMoney;
  faces: Record<MonthMoney['parts'][number]['key'], FlowFace[]>;
  today: string;
  /** Why there is nothing to draw. */
  unavailable: string | null;
}) {
  const { openThing } = useThings();
  const month = today.slice(0, 7);
  const name = monthName(month, today);
  const moneyIn = flow.landed + flow.expected;
  const PART = {
    bills: { label: 'Bills', open: () => openThing('bills:all') },
    spending: { label: 'Spending', open: () => openThing(`month:${month}`) },
    goals: { label: 'Goals', to: pathForTab('goals') },
  };
  const rows: { label: string; gone: number; toCome: number; faces: FlowFace[]; bad?: boolean; open?: () => void; to?: string }[] = [
    ...flow.parts.filter(p => p.gone + p.toCome > 0).map(p => ({ ...PART[p.key], gone: p.gone, toCome: p.toCome, faces: faces[p.key] })),
    // With nothing in yet, every pound out would read as a pound short.
    ...(moneyIn > 0 && Math.abs(flow.spare) >= 1
      ? [{ label: flow.spare < 0 ? 'Short' : 'Spare', gone: 0, toCome: Math.abs(flow.spare), faces: [], bad: flow.spare < 0, to: pathForTab('scenarios') }] : []),
  ];
  const slots = flowSlots(rows.map(r => (r.bad ? 0 : r.gone + r.toCome)));
  let from = (100 - slots.reduce((sum, s) => sum + s.ribbon, 0)) / 2;
  const top = from;
  const ribbon = (a: number, b: number, h: number) => `M0 ${a}C50 ${a} 50 ${b} 100 ${b}v${h}C50 ${b + h} 50 ${a + h} 0 ${a + h}z`;
  const ribbons = rows.map((row, i) => {
    const { ribbon: h, top: slot, height } = slots[i]!;
    const to = slot + (height - h) / 2;
    const gone = row.gone + row.toCome > 0 ? (h * row.gone) / (row.gone + row.toCome) : 0;
    const drawn = { gone: gone > 0 && ribbon(from, to, gone), toCome: h - gone > 0 && ribbon(from + gone, to + gone, h - gone) };
    from += h;
    return drawn;
  });

  return (
    <section aria-label={`${name}'s money`} className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-5 sm:p-6 [container-type:inline-size]')}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-bold">{name}’s money</h2>
        <span aria-hidden="true" className="flex items-center gap-4 text-xs text-muted-foreground">
          <Key className="bg-chart-2">gone</Key><Key className="bg-input">to come</Key>
        </span>
      </div>
      {unavailable || rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{unavailable ? `${unavailable}, so the month is not drawn.` : 'Your pay, bills and spending show here once there are some.'}</p>
      ) : (
        <div className="grid flex-1 grid-cols-[4.5rem_minmax(0,1fr)] gap-y-4 [@container(min-width:40rem)]:grid-cols-[9rem_minmax(0,1fr)_minmax(20rem,1.2fr)]">
          <button type="button" onClick={() => openThing(`month:${month}`)} className={cn('col-span-2 flex flex-col self-center justify-self-start rounded-xl text-left [@container(min-width:40rem)]:col-span-1', FOCUS)}>
            <span className="text-sm text-muted-foreground">Money in</span>
            <span className={cn(FIGURE, 'text-3xl')}>{money(moneyIn)}</span>
            {flow.expected > 0 && <span className="text-xs text-muted-foreground">{money(flow.expected)} to come</span>}
            {moneyIn === 0 && <span className="text-xs text-muted-foreground">none seen yet</span>}
          </button>
          <div aria-hidden="true" className={cn('relative', HEIGHT)}>
            <span className="absolute left-0 w-2 rounded-full bg-foreground" style={{ top: `${top}%`, height: `${100 - 2 * top}%` }} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-y-0 left-2 h-full w-[calc(100%-0.5rem)]">
              {ribbons.map((r, i) => (
                <g key={rows[i]!.label}>
                  {r.gone && <path d={r.gone} className="fill-chart-2" />}
                  {r.toCome && <path d={r.toCome} className="fill-input" />}
                </g>
              ))}
            </svg>
          </div>
          <ul className={cn('relative', HEIGHT)}>
            {rows.map((row, i) => {
              const words = (
                <>
                  <span className="block text-sm text-muted-foreground">{row.label}</span>
                  <span className={cn('block text-lg font-bold tabular-nums leading-tight', row.bad && 'text-destructive')}>{money(row.gone + row.toCome)}</span>
                  {row.gone > 0 && <span className="block text-xs text-muted-foreground">{row.toCome > 0 ? `${money(row.toCome)} to come` : 'all gone'}</span>}
                </>
              );
              const press = cn('min-h-11 w-28 shrink-0 rounded-xl text-left', FOCUS);
              return (
                <li
                  key={row.label}
                  className="absolute inset-x-0 flex flex-col justify-center pl-3 [@container(min-width:40rem)]:flex-row [@container(min-width:40rem)]:items-center [@container(min-width:40rem)]:justify-start [@container(min-width:40rem)]:pl-4"
                  style={{ top: `${slots[i]!.top}%`, height: `${slots[i]!.height}%` }}
                >
                  {row.to ? <Link to={row.to} className={cn('block', press)}>{words}</Link> : <button type="button" onClick={row.open} className={press}>{words}</button>}
                  {row.faces.length > 0 && <Faces faces={row.faces} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

const Key = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className="flex items-center gap-2"><span className={cn('size-2 rounded-full', className)} />{children}</span>
);

/** The things in a part, each a press of its own. What is paid is faded. */
function Faces({ faces }: { faces: FlowFace[] }) {
  const { links, openThing } = useThings();
  return (
    <span className="-ml-2 flex min-w-0 items-center">
      {faces.slice(0, FACES).map(({ thing, done }) => {
        const brief = links().brief(thing);
        return brief && (
          <button
            key={thing}
            type="button"
            title={brief.name}
            aria-label={`${brief.name}, ${brief.figure}${done ? ', paid' : ''}`}
            onClick={() => openThing(thing)}
            className={cn('-mr-3 grid size-11 place-items-center rounded-full transition-transform duration-150 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1', FOCUS)}
          >
            <span className={cn(MARK_SHAPE, 'bg-card ring-2 ring-card')}><ThingFace thing={thing} className={cn('size-8', done && 'opacity-40')} /></span>
          </button>
        );
      })}
      {faces.length > FACES && <span className="pl-4 text-xs text-muted-foreground">+{faces.length - FACES}</span>}
    </span>
  );
}
