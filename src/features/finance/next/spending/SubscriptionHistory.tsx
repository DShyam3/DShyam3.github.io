import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { allTime, type SpendLine, type SubscriptionSpend } from '@/lib/finance/subscription-history';
import { formatMonthYear } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { formatGBP, formatWholeGBP } from '../../utils/calculations';
import { Choices, More } from '../form';
import { CARD, FIGURE, OpenRow } from '../ui';
import { dayText } from './subscription-words';

const LIST = new Intl.ListFormat('en-GB');
const chargeOf = ({ payments }: SubscriptionSpend) => payments[0]!.chargedAmount ?? payments[0]!.amount;
const bankOfPast = ({ payments }: SubscriptionSpend) => payments[0]!.merchant?.trim() || payments[0]!.name.trim();

const spanText = ({ first, last }: SubscriptionSpend): string => {
  const [from, to] = [formatMonthYear(first), formatMonthYear(last)];
  return from === to ? from : `${from} to ${to}`;
};

/** Each subscription no longer paid, latest to end first. */
export function UsedToHave({ past, today, busy, onAgain, onName, onLeaveOut }: {
  past: readonly SubscriptionSpend[];
  today: string;
  busy: boolean;
  /** One stopped by hand is being paid again. */
  onAgain: (one: SubscriptionSpend) => void;
  /** Says what a store was billing for. */
  onName: (one: SubscriptionSpend) => void;
  onLeaveOut: (one: SubscriptionSpend) => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const heading = useRef<HTMLHeadingElement>(null);
  if (past.length === 0) return null;
  /** The row goes once it is answered, and its buttons with it. */
  const answer = (act: () => void) => { act(); heading.current?.focus({ preventScroll: true }); };
  const choice = 'h-auto min-h-11 whitespace-normal bg-card';
  return (
    <section aria-label="Used to have" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-4 sm:p-6')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-base font-bold outline-none">Used to have</h2>
        <span className="shrink-0 text-sm text-muted-foreground">spent in all</span>
      </div>
      <ul>
        {past.map(one => (
          <OpenRow key={one.id} open={open.has(one.id)} onToggle={() => setOpen(was => { const next = new Set(was); if (!next.delete(one.id)) next.add(one.id); return next; })} face={(
            <span className="flex items-center gap-3 text-sm">
              <MerchantAvatar merchant={one.plan ? one.name : bankOfPast(one)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="line-clamp-2 [overflow-wrap:anywhere]">{one.name}</b>
                <span className="text-muted-foreground">{spanText(one)}</span>
              </span>
              <span className="flex shrink-0 flex-col text-right">
                <b className="tabular-nums">{formatGBP(one.spent)}</b>
                {one.unsure && <span className="text-muted-foreground">not counted</span>}
              </span>
            </span>
          )}>
            <div className="flex flex-col gap-4 text-sm">
              {one.unsure && <p>A game’s monthly pass looks the same at the bank. Your receipt says which it was.</p>}
              <dl className="flex flex-col gap-2">
                {([
                  ['Last paid', `${formatGBP(chargeOf(one))} on ${dayText(one.last, today)}`],
                  ['Payments', `${one.payments.length}`],
                  ['Bank calls it', bankOfPast(one).toLowerCase() === one.name.toLowerCase() ? '' : bankOfPast(one)],
                ]).filter(([, fact]) => fact).map(([term, fact]) => (
                  <div key={term} className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{term}</dt><dd className="min-w-0 text-right [overflow-wrap:anywhere]">{fact}</dd></div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2">
                {one.bill
                  ? <Button type="button" variant="outline" className={choice} disabled={busy} aria-label={`Paying it again: ${one.name}`} onClick={() => answer(() => onAgain(one))}>Paying it again</Button>
                  : (
                    <>
                      {one.unsure && <Button type="button" variant="outline" className={choice} disabled={busy} aria-label={`Say what it was: ${one.name}`} onClick={() => onName(one)}>Say what it was</Button>}
                      <Button type="button" variant="outline" className={choice} disabled={busy} aria-label={`Not a subscription: ${one.name}`} onClick={() => answer(() => onLeaveOut(one))}>Not a subscription</Button>
                    </>
                  )}
              </div>
            </div>
          </OpenRow>
        ))}
      </ul>
    </section>
  );
}

const Row = ({ name, figure, of, children }: { name: string; figure: ReactNode; of: number; children?: ReactNode }) => (
  <li className="flex min-w-0 flex-col gap-1 py-2 text-sm">
    <span className="flex items-baseline justify-between gap-3">
      <b className="min-w-0 [overflow-wrap:anywhere]">{name}</b>
      <span className="shrink-0 tabular-nums">{figure}</span>
    </span>
    {of > 0 && <span aria-hidden="true" className="ticks block h-3 min-w-2 bg-chart-1" style={{ width: `${of * 100}%` }} />}
    {children}
  </li>
);

/** All that subscriptions have cost, by what they were for or by year. */
export function AllTime({ every, today }: { every: readonly SubscriptionSpend[]; today: string }) {
  const [by, setBy] = useState<'what' | 'year'>('what');
  const { total, since, years, lines } = allTime(every, today);
  if (!since || total <= 0) return null;
  const dearest = lines[0]!.spent;
  const most = Math.max(...years.map(one => one.spent));
  const small = lines.filter(line => line.share < 1);
  const line = (one: SpendLine) => (
    <Row key={one.of[0]!.id} name={one.name} figure={<><b>{formatWholeGBP(one.spent)}</b> {one.share}%</>} of={one.spent / dearest}>
      {one.of.length > 1 && <span className="text-muted-foreground [overflow-wrap:anywhere]">{LIST.format(one.of.map(sub => `${sub.name} ${formatWholeGBP(sub.spent)}`))}</span>}
    </Row>
  );
  return (
    <section aria-label="All time" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div>
        <h2 className="text-base font-bold">All time</h2>
        <p className={cn(FIGURE, 'font-mono text-2xl')}>{formatWholeGBP(total)}</p>
        <p className="text-sm text-muted-foreground">since {formatMonthYear(since)}, less refunds and what people paid back</p>
      </div>
      <Choices<'what' | 'year'> label="Split by" value={by} options={[['what', 'What for'], ['year', 'Year']]} onChange={setBy} />
      {by === 'year'
        ? <ul>{[...years].reverse().map(({ year, spent }) => <Row key={year} name={year} figure={<b>{formatWholeGBP(spent)}</b>} of={most > 0 ? spent / most : 0} />)}</ul>
        : (
          <div>
            <ul>{lines.filter(one => one.share >= 1).map(line)}</ul>
            {small.length > 0 && <More title={small.length === 1 ? '1 smaller one' : `${small.length} smaller ones`} value={formatWholeGBP(small.reduce((sum, one) => sum + one.spent, 0))}><ul>{small.map(line)}</ul></More>}
          </div>
        )}
    </section>
  );
}
