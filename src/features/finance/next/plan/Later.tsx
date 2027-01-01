import { useState, type ReactNode } from 'react';
import { ExternalLink } from '@/components/ui/icons';
import { InfoTip } from '@/components/ui/info-tip';
import { SAFE_WITHDRAWAL_PERCENT, UK_STATE_PENSION_FULL_YEARS, UK_STATE_PENSION_MIN_YEARS } from '@/lib/finance/retirement';
import { cn } from '@/lib/utils';
import { glance } from '../spending/budgets-model';
import { CARD, OpenRow } from '../ui';
import { GoRow, goTo, Line, Mark, PILL, TEXT_LINK, When } from './bits';
import { monthAt, near, type LaterLife } from './plan-model';

const about = (amount: number) => glance(near(amount));

/** From the last goal to the State Pension, by the year each comes. */
export function Later({ later, pot, yearly, niYears, freed, today, onSettings }: {
  /** Null until the year of birth is known. */
  later: LaterLife | null;
  pot: number;
  yearly: number;
  niYears: number;
  /** When the last goal is reached, which one it is, and the monthly amount no goal needs from then. */
  freed: { months: number; goal: string; amount: number } | null;
  today: string;
  onSettings: () => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => setOpen(now => { const next = new Set(now); if (!next.delete(key)) next.add(key); return next; });
  const thisYear = Number(today.slice(0, 4));
  const yearAt = (age: number) => thisYear + age - later!.age;
  const face = (sign: string, when: ReactNode, name: string, under: string, amount: string, what: string) => (
    <span className="flex items-center gap-3">
      {when}<Mark sign={sign} />
      <span className="flex min-w-0 flex-1 flex-col text-sm"><b>{name}</b><span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{under}</span></span>
      <span className="flex shrink-0 flex-col text-right text-sm tabular-nums"><b>{amount}</b><span className="text-xs text-muted-foreground">{what}</span></span>
    </span>
  );
  const rows: [number, ReactNode][] = [];
  if (freed) {
    const [month, year] = monthAt(today, freed.months).split(' ');
    rows.push([thisYear + freed.months / 12, <GoRow key="freed" onClick={() => goTo('put-away')}><span className="min-w-0 flex-1">{face('put', <When top={month} under={year} />, 'All of it comes here', `after ${freed.goal}`, glance(freed.amount), 'a month')}</span></GoRow>]);
  }
  if (later) {
    const { accessAge, stopAt, stateAge, all, pension, state, locked, bridge, years } = later;
    const fromGoals = all.finalPot - pension.finalPot;
    rows.push([yearAt(accessAge), (
      <OpenRow key="access" open={open.has('access')} onToggle={() => toggle('access')} face={face('🔓', <When top={yearAt(accessAge)} />, 'Pensions unlock', `age ${accessAge}`, about(later.atAccess), 'in pensions')}>
        <dl>
          <Line label="In pensions today" className="font-bold">{glance(pot)}</Line>
          <Line label="Paid in from pay" className="font-bold">{glance(yearly / 12)}/mo</Line>
          <Line label={`Tax-free cash at ${Math.max(stopAt, accessAge, later.age)}`} className="font-bold">{about(later.taxFree)}</Line>
        </dl>
      </OpenRow>
    )]);
    rows.push([yearAt(stopAt), (
      <OpenRow key="stop" open={open.has('stop')} onToggle={() => toggle('stop')} face={face('🌅', <When top={yearAt(stopAt)} />, 'Stop work', `age ${stopAt}`, about(all.finalPot), 'saved')}>
        {locked > 0 && <p className="pb-2 text-sm font-bold text-chart-4">Pensions stay locked until {accessAge}. Other savings have to cover {locked} {locked === 1 ? 'year' : 'years'}.</p>}
        <dl>
          <Line label="From pensions" className="font-bold">{about(pension.finalPot)}</Line>
          {fromGoals >= 5 && <Line label="From finished goals" className="font-bold">{about(fromGoals)}</Line>}
          {years > 0 && <Line label="Of which growth" className="font-bold">{about(all.totalGrowth)}</Line>}
          <Line label={`A month from savings, at ${SAFE_WITHDRAWAL_PERCENT}% a year`} className="font-bold">{about(all.sustainableAnnualIncome / 12)}</Line>
          <Line label={`State Pension, from ${stateAge}`} className="font-bold">+{about(state.annual / 12)}</Line>
          <div aria-hidden="true" className="my-1 border-t border-border" />
          <Line label={`A month from ${Math.max(stopAt, stateAge, later.age)}, before tax`} className="text-base font-bold text-positive">{about(later.income / 12)}</Line>
        </dl>
        {bridge > 0 && <p className="pt-1 text-xs text-muted-foreground">Savings alone carry {bridge} {bridge === 1 ? 'year' : 'years'} before the State Pension.</p>}
        <button type="button" onClick={onSettings} className={cn(TEXT_LINK, '-mb-2 text-sm')}>Change age or growth</button>
      </OpenRow>
    )]);
    rows.push([yearAt(stateAge), (
      <OpenRow key="state" open={open.has('state')} onToggle={() => toggle('state')} face={face('🏛', <When top={yearAt(stateAge)} />, 'State Pension', `age ${stateAge}`, `+${about(state.annual / 12)}`, 'a month')}>
        <dl>
          <Line label="National Insurance years today"><b>{niYears}</b> of {UK_STATE_PENSION_FULL_YEARS}</Line>
          <Line label={`By ${Math.max(stopAt, later.age)}`}><b>{state.qualifyingYears}</b> of {UK_STATE_PENSION_FULL_YEARS}</Line>
          <Line label="A year" className="font-bold">{about(state.annual)}</Line>
        </dl>
        {!state.eligible && <p className="text-sm font-bold text-chart-4">It takes at least {UK_STATE_PENSION_MIN_YEARS} years to get any.</p>}
        <a href="https://www.gov.uk/check-state-pension" target="_blank" rel="noopener noreferrer" className={cn(TEXT_LINK, '-mb-2 text-sm')}>Check your record on GOV.UK<ExternalLink aria-hidden="true" className="size-4" /><span className="sr-only"> (opens in a new tab)</span></a>
      </OpenRow>
    )]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  return (
    <section id="plan-retirement" aria-label="Later in life" className={cn(CARD, 'min-w-0 scroll-mt-4 p-4 sm:p-6')}>
      <h2 className="flex flex-wrap items-center justify-between gap-x-3 text-base font-bold">
        <span className="flex items-center gap-1">
          Later in life
          <InfoTip title="Later in life">
            <p>Estimates, not a promise and not advice. They are in today’s money: growth is what is left after inflation.</p>
            <p>What goes in from pay is held level. Money no goal needs any more is counted as saved for later and growing the same way.</p>
            <p>Over the long run, world shares have grown about 4 to 5% a year above inflation.</p>
          </InfoTip>
        </span>
        {rows.length > 0 && <span className="text-sm font-normal text-muted-foreground">estimates, in today’s money</span>}
      </h2>
      <ul className="-mb-3">{rows.map(([, row]) => row)}</ul>
      {!later && <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 text-sm text-muted-foreground">Your year of birth sets these dates.<button type="button" onClick={onSettings} className={cn(PILL, 'bg-muted text-foreground')}>Add it</button></p>}
    </section>
  );
}
