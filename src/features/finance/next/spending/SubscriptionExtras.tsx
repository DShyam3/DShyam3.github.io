import type { ReactNode } from 'react';
import { Check } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { priceOn } from '@/lib/finance/bill-plan';
import { coveredBy, pickedOf, benefitsOf, risesAhead, sameJob, storageOf, ticketsOf, type Covered, type Subscription } from '@/lib/finance/subscriptions';
import { KIND_LABEL, type Kind } from '@/lib/finance/subscription-plans';
import { epochDay } from '@/lib/finance/dates';
import type { MockTransaction, TicketBatch } from '@/lib/finance/types';
import { formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { formatGBP } from '../../utils/calculations';
import { CARD, LINK } from '../ui';
import { dayText, EACH, sizeText } from './subscription-words';

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
    <h2 className="text-base font-bold">{title}</h2>
    {children}
  </section>
);
/** One finding: its name, a figure across from it, and what it means under them. */
const Part = ({ name, figure, children }: { name: string; figure?: ReactNode; children?: ReactNode }) => (
  <li className="flex min-w-0 flex-col gap-2 border-t border-border py-3 first:border-t-0">
    <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <b className="min-w-0 [overflow-wrap:anywhere]">{name}</b>
      {figure && <span className="min-w-0 tabular-nums">{figure}</span>}
    </span>
    {children}
  </li>
);
const Say = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{children}</p>;
const Bar = ({ share, tone }: { share: number; tone: string }) => (
  <span aria-hidden="true" className="ticks block h-3 overflow-hidden bg-muted">
    <span className={cn('block h-full', tone)} style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
  </span>
);
/** Words that open the card where something is typed. */
const PRESS = cn(LINK, 'my-0 self-start text-left text-foreground underline');
const listed = (names: readonly string[]) => (names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function PriceRises({ subs, today }: { subs: readonly Subscription[]; today: string }) {
  const rises = risesAhead(subs, today);
  return (
    <Card title="Price rises ahead">
      {rises.length === 0 ? <Say>None noted. When one writes to say its price is going up, open it below and press Edit.</Say> : (
        <ul>
          {rises.map(({ sub, now, next, from, percent }) => (
            <Part key={sub.id} name={sub.name} figure={(
              <span className={cn('font-medium', next > now ? 'text-destructive' : 'text-positive')}>
                {next > now ? '+' : '−'}{formatGBP(Math.abs(next - now))} {EACH[sub.bill.frequency]}, {percent}%
              </span>
            )}>
              <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm tabular-nums">
                {([['Now', now], ['Then', next]] as const).map(([when, price]) => (
                  <span key={when} className="contents">
                    <Bar share={price / Math.max(now, next)} tone={when === 'Now' ? 'bg-chart-2' : next > now ? 'bg-destructive' : 'bg-positive'} />
                    <span className="text-right"><span className="sr-only">{when} </span>{formatGBP(price)}</span>
                  </span>
                ))}
              </span>
              <Say>From {dayText(from, today)}</Say>
            </Part>
          ))}
        </ul>
      )}
    </Card>
  );
}

const coverText = ({ benefit, from, ...one }: Covered, today: string): string => {
  if (one.state === 'twice') return `${from.name} already gives you ${benefit.name}.`;
  if (one.state === 'could') return `${from.name} can give you ${benefit.name} for a year${one.instead ? `, in place of ${one.instead.name}` : ''}.`;
  return `${benefit.name} comes with ${from.name}. You last paid for it yourself on ${dayText(one.last.date, today)}: ${formatGBP(one.last.chargedAmount ?? one.last.amount)}.`;
};

export function Overlaps({ subs, ledger, today, onEdit }: { subs: readonly Subscription[]; ledger: readonly MockTransaction[]; today: string; onEdit: (sub: Subscription) => void }) {
  const storage = storageOf(subs);
  const jobs = (Object.keys(KIND_LABEL) as Kind[]).map(kind => ({ kind, same: sameJob(subs, kind) })).filter(({ same }) => same.length > 1);
  const covered = coveredBy(subs, ledger, today);
  const backups = storage.find(({ sub }) => sub.plan?.backups);
  return (
    <Card title="Overlaps">
      {storage.length + jobs.length + covered.length === 0 ? <Say>None found.</Say> : (
        <ul>
          {storage.length > 0 && (
            <Part name="Storage">
              {storage.map(({ sub, sizeGb, usedGb, fullOn }) => {
                const share = usedGb !== undefined && sizeGb ? usedGb / sizeGb : null;
                const yearAway = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
                return (
                  <div key={sub.id} className="flex min-w-0 flex-col gap-1 text-sm">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{sub.name}{sizeGb ? `, ${sizeText(sizeGb)}` : ''}</span>
                      {usedGb !== undefined && <span className="shrink-0 tabular-nums"><b>{sizeText(usedGb)}</b>{share !== null && ` ${Math.round(share * 100)}%`}</span>}
                    </span>
                    {share !== null && <Bar share={share} tone={share > 0.9 ? 'bg-destructive' : 'bg-chart-2'} />}
                    {usedGb === undefined
                      ? sub.found ? <Say>Save it to note how full it is.</Say> : <button type="button" onClick={() => onEdit(sub)} className={PRESS}>Type how full it is</button>
                      : <Say>{fullOn ? `Fills up around ${formatMonthYear(fullOn)} at this pace${fullOn > yearAway ? ', so no need to pay for more yet' : ''}.`
                        : share !== null && share > 0.9 ? 'Nearly full.' : 'Typed by you. Type it again in a month or more to see when it fills.'}</Say>}
                  </div>
                );
              })}
              {backups && storage.length > 1 && <Say>iPhone backups only go to {backups.sub.plan!.name}.</Say>}
            </Part>
          )}
          {jobs.map(({ kind, same }) => (
            <Part key={kind} name={KIND_LABEL[kind]} figure={same.length}>
              <Say>{listed(same.map(({ name, sub, inside }) => (inside ? `${name} inside ${sub.name}` : `${name} ${formatGBP(priceOn(sub.bill, today))}`)))}.</Say>
            </Part>
          ))}
          {covered.map(one => (
            <Part key={`${one.from.id} ${one.benefit.id}`} name={one.state === 'sorted' ? one.benefit.name : one.paid.name} figure={one.state === 'sorted'
              ? <span className="font-medium text-positive">Sorted</span>
              : <span className={cn(one.state === 'twice' && 'font-medium text-destructive')}>{formatGBP(one.paid.yearly)} a year</span>}>
              <Say>{coverText(one, today)}</Say>
            </Part>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Tickets this close to their last day are worth pointing at. */
const ENDING_DAYS = 60;
const ROW = 'flex min-h-14 items-center gap-3 border-t border-border py-3 text-sm first:border-t-0';

export function YoursToUse({ subs, cashback, today, busy, onTickets, onEdit }: {
  subs: readonly Subscription[];
  cashback?: { name: string; date: string; amount: number };
  today: string;
  busy: boolean;
  /** The tickets as they now stand. */
  onTickets: (sub: Subscription, tickets: TicketBatch[]) => void;
  onEdit: (sub: Subscription) => void;
}) {
  const mine = subs.filter(sub => !sub.found);
  const tickets = ticketsOf(mine, today);
  const choosing = mine.filter(sub => sub.plan?.choose && !pickedOf(sub));
  const perks = mine.flatMap(sub => benefitsOf(sub).filter(one => !one.count && !one.kind).map(one => ({ ...one, sub })));
  return (
    <Card title="Yours to use">
      {tickets.length + choosing.length + perks.length === 0 && !cashback ? <Say>Nothing yet. Open a subscription and press Edit to say what it gives you.</Say> : (
        <ul>
          {tickets.map(({ sub, benefit, batches, left }) => (
            <Part key={`${sub.id} ${benefit.id}`} name={benefit.name} figure={batches.length > 0 && <><b>{left}</b> left</>}>
              {batches.map((batch, index) => {
                const use = `use by ${dayText(batch.until, today)}`;
                const gone = batch.of - batch.left;
                return (
                  <div key={index} className="flex min-w-0 flex-col gap-1">
                    <span className={cn('text-sm', batch.left > 0 && epochDay(batch.until)! - epochDay(today)! <= ENDING_DAYS ? 'font-medium text-destructive' : 'text-muted-foreground')}>{batch.left} of {batch.of}, {use}</span>
                    <span role="group" aria-label={`${benefit.name}, ${use}`} className="grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-2">
                      {Array.from({ length: batch.of }, (_, i) => {
                        const used = i < gone;
                        return (
                          <button
                            key={i} type="button" aria-pressed={used} aria-disabled={busy} aria-label={`Ticket ${i + 1} of ${batch.of}, used`}
                            onClick={() => {
                              if (!busy) onTickets(sub, (sub.bill.plan?.tickets ?? []).map(one => (one === batch ? { ...one, left: one.left + (used ? 1 : -1) } : one)));
                            }}
                            className={cn('grid min-h-11 min-w-0 place-items-center rounded-lg text-sm font-medium tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              used ? 'bg-muted text-muted-foreground' : 'bg-primary text-primary-foreground')}
                          >
                            {used ? <Check className="size-4" aria-hidden="true" /> : i + 1}
                          </button>
                        );
                      })}
                    </span>
                  </div>
                );
              })}
              <Say>With {sub.name}.{batches.length > 0 && ' Press one when you use it.'}</Say>
              <button type="button" onClick={() => onEdit(sub)} className={PRESS}>{batches.length > 0 ? 'Change, or add new ones' : 'Say how many you have'}</button>
            </Part>
          ))}
          {choosing.map(sub => (
            <li key={sub.id} className={ROW}>
              <MerchantAvatar merchant={sub.name} />
              <span className="flex min-w-0 flex-1 flex-col"><b className="[overflow-wrap:anywhere]">{sub.name}</b><span className="text-muted-foreground">Gives you one benefit a year</span></span>
              <Button type="button" variant="outline" className="h-11 shrink-0 px-3" aria-label={`Choose the ${sub.name} benefit`} onClick={() => onEdit(sub)}>Choose</Button>
            </li>
          ))}
          {perks.map(({ sub, id, name, to }) => (
            <li key={`${sub.id} ${id}`} className={ROW}>
              <MerchantAvatar merchant={name} />
              <span className="flex min-w-0 flex-1 flex-col"><b className="[overflow-wrap:anywhere]">{name}</b><span className="text-muted-foreground [overflow-wrap:anywhere]">With {sub.name}</span></span>
              {to && <a href={to} target="_blank" rel="noopener noreferrer" aria-label={`Open ${name}`} className={cn(LINK, 'shrink-0')}>Open →</a>}
            </li>
          ))}
          {cashback && (
            <li className={ROW}>
              <MerchantAvatar merchant={cashback.name} />
              <span className="flex min-w-0 flex-1 flex-col"><b className="[overflow-wrap:anywhere]">{cashback.name} cashback</b><span className="text-muted-foreground">Paid {dayText(cashback.date, today)}</span></span>
              <b className="shrink-0 tabular-nums text-positive">{formatGBP(cashback.amount)}</b>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}
