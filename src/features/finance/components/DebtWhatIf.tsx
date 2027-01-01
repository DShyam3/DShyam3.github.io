import { useState } from 'react';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Debt } from '@/features/finance/finance-types';
import { paymentMonth, payoffPlans, type PayoffDebt, type StrategyPlan } from '@/lib/finance/debt-what-if';
import { formatMonthYear } from '@/lib/format-date';
import { CARD, OpenRow } from '../next/ui';
import { formatGBP } from '../utils/calculations';

const toPayoff = (d: Debt): PayoffDebt => ({
  id: d.id,
  name: d.name,
  balance: d.balance,
  interestRate: d.interestRate,
  ratePeriods: d.ratePeriods,
  minPayment: d.minPayment,
  floor: d.repaymentType === 'pcp' ? d.finalPayment ?? 0 : 0,
});

const names = (list: { name: string }[]) => list.map(d => d.name).join(', ');

const monthOf = (month: number, today: Date) => formatMonthYear(paymentMonth(month, today));

const samePlan = (a: StrategyPlan, b: StrategyPlan) =>
  JSON.stringify([a.months, a.totalInterest, a.cleared]) === JSON.stringify([b.months, b.totalInterest, b.cleared]);

function PlanRow({ name, plan, today, pcps }: { name: string; plan: StrategyPlan; today: Date; pcps: Set<string> }) {
  const [open, setOpen] = useState(false);
  const { saving } = plan;
  // A PCP stops at its final payment, so a plan holding one never says "Clear".
  const debts = [...plan.cleared, ...plan.neverClears];
  const clear = debts.every(d => pcps.has(d.id)) ? 'Down to final payment' : debts.some(d => pcps.has(d.id)) ? 'All done' : 'Clear';
  return (
    <OpenRow
      open={open}
      onToggle={() => setOpen(o => !o)}
      face={
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap justify-between gap-x-3 text-sm font-medium">
            <span>{name}</span>
            <span className="tabular-nums">{plan.months === null ? 'Not clearing' : `${clear} ${monthOf(plan.months, today)}`}</span>
          </span>
          {saving && (
            <span className="break-words text-xs tabular-nums text-muted-foreground">
              {saving.months} {saving.months === 1 ? 'month' : 'months'} sooner · {formatGBP(saving.interest)} interest saved
            </span>
          )}
        </span>
      }
    >
      {plan.cleared.length > 0 && (
        <ol aria-label="Order they clear" className="m-0 list-inside list-decimal space-y-2 p-0 text-sm">
          {plan.cleared.map(d => (
            <li key={d.id} className="break-words">{d.name} <span className="text-muted-foreground">· {pcps.has(d.id) && 'down to its final payment · '}{monthOf(d.month, today)}</span></li>
          ))}
        </ol>
      )}
      {plan.neverClears.length > 0 && <p className="m-0 break-words text-sm">Never clears: {names(plan.neverClears)}</p>}
    </OpenRow>
  );
}

/** What an extra amount a month would do. Nothing typed here is saved. */
export function DebtWhatIf({ debts }: { debts: Debt[] }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const today = new Date();
  const extra = Number(amount.replace(/[£,\s]/g, ''));
  const { today: base, highestRate, smallestBalance } = payoffPlans(debts.map(toPayoff), extra, today);
  const owing = debts.filter(d => d.balance > 0);
  if (owing.length === 0) return null;

  const leftOut = owing.filter(d => {
    const { balance, interestRate, minPayment, floor } = toPayoff(d);
    return ![balance, interestRate, minPayment, floor].every(Number.isFinite) || balance - floor < 0.005;
  });
  const single = owing.length - leftOut.length === 1;
  const pcps = new Set(owing.filter(d => toPayoff(d).floor > 0).map(d => d.id));

  return (
    <ul className={`${CARD} m-0 list-none px-4 sm:px-6`}>
      <OpenRow open={open} onToggle={() => setOpen(o => !o)} face={<span className="text-sm font-medium">Pay extra each month?</span>}>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <Label htmlFor="debt-extra" className="text-xs text-muted-foreground">Extra a month (£)</Label>
              <InfoTip title="Paying extra">
                <p>When a debt clears, its payment moves to the next one.</p>
                <p>Saved compared with the same debts and order, with nothing extra.</p>
                <p>Check your lender's early repayment charges.</p>
                <p>A PCP's final payment is not included. Student loans are left out.</p>
              </InfoTip>
            </div>
            <Input id="debt-extra" inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} className="min-h-11 max-w-40 tabular-nums" />
          </div>
          {base.neverClears.length > 0 && (
            <p className="m-0 break-words text-sm">Not clearing at today's payment: {names(base.neverClears)}</p>
          )}
          {leftOut.length > 0 && <p className="m-0 break-words text-xs text-muted-foreground">Left out: {names(leftOut)}</p>}
          {highestRate && smallestBalance && (
            <ul className="m-0 list-none p-0">
              {single || samePlan(highestRate, smallestBalance) ? (
                <PlanRow name="With the extra" plan={highestRate} today={today} pcps={pcps} />
              ) : (
                <>
                  <PlanRow name="Highest rate first" plan={highestRate} today={today} pcps={pcps} />
                  <PlanRow name="Smallest balance first" plan={smallestBalance} today={today} pcps={pcps} />
                </>
              )}
            </ul>
          )}
        </div>
      </OpenRow>
    </ul>
  );
}
