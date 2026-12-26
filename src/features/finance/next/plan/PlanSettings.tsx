import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SheetTitle } from '@/components/ui/sheet';
import { toISODate } from '@/lib/finance/dates';
import { isPensionAccount } from '@/lib/finance/net-worth';
import { computeUkTaxWrappers, missingEmployerPensionNote } from '@/lib/finance/net-worth-history';
import {
  UK_NI_LOWER_EARNINGS_LIMIT, UK_PENSION_LSA_POT_EQUIVALENT, UK_PENSION_LUMP_SUM_ALLOWANCE, UK_PENSION_MPAA, UK_STATE_PENSION_ANNUAL,
  UK_STATE_PENSION_FULL_YEARS, UK_STATE_PENSION_MIN_YEARS, UK_STATE_PENSION_WEEKLY, ukPrivatePensionAccessAge, ukStatePensionAge,
} from '@/lib/finance/retirement';
import { UK_STATUTORY_PERSONAL_ALLOWANCE } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { IsaPaidIn } from '../../components/IsaPaidIn';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { pathForIncome } from '../income/paths';
import { ShareBar, ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { glance } from '../spending/budgets-model';
import { OpenRow } from '../ui';
import { Line, TEXT_LINK } from './bits';
import { Field } from './GoalForms';
import { near, type LaterLife } from './plan-model';

export interface LaterSettings { birthYear: number | null; retirementAge: number; pensionGrowthPercent: number; niYears: number }

const FIELD = 'min-h-11 text-foreground tabular-nums';

function Allowance({ name, used, of, children }: { name: string; used: number; of: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap justify-between gap-x-3 text-sm">{name}<span className="tabular-nums"><b>{glance(used)}</b> <span className="text-muted-foreground">of {glance(of)} {Math.round((used / of) * 100)}%</span></span></p>
      <ShareBar value={used} of={of} thin />
      <p className="text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

/** What later life is worked out from, and the limits that apply to it. */
export function PlanSettings({ now, later, pot, yearly, payEach, onSave }: {
  now: LaterSettings;
  later: LaterLife | null;
  pot: number;
  yearly: number;
  /** One payday's pay, as the next 60 days count it. */
  payEach: number;
  onSave: (next: LaterSettings) => void;
}) {
  const { bankAccounts, mockTransactions, payslips, settings } = useFinanceData();
  const today = toISODate(new Date());
  const thisYear = Number(today.slice(0, 4));
  const [born, setBorn] = useState(now.birthYear === null ? '' : String(now.birthYear));
  const [stop, setStop] = useState(String(now.retirementAge));
  const [growth, setGrowth] = useState(String(now.pensionGrowthPercent));
  const [ni, setNi] = useState(String(now.niYears));
  const [open, setOpen] = useState<string | null>(null);
  const { pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn } = settings;
  const used = useMemo(
    () => computeUkTaxWrappers({ accounts: bankAccounts, allTransactions: mockTransactions, payslips, today, pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn }),
    [bankAccounts, mockTransactions, payslips, today, pensionType, pensionTypeBefore, pensionTypeSince, isaPaidIn, isaPaidInOn],
  );
  const missing = missingEmployerPensionNote(used.payslipsWithoutEmployerPension);
  const pensions = bankAccounts.filter(a => !a.closedOn && isPensionAccount(a));
  const current = bankAccounts.filter(a => a.type === 'checking' && !a.closedOn).map(a => a.name);
  const [access, state] = [ukPrivatePensionAccessAge(now.birthYear), ukStatePensionAge(now.birthYear)];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ birthYear: born ? Number(born) : null, retirementAge: Number(stop), pensionGrowthPercent: Number(growth), niYears: Number(ni) });
  };
  const number = (label: string, value: string, set: (text: string) => void, min: number, max: number, step: number | 'any' = 1, required = true) => (
    <Field label={label}><Input type="number" inputMode="decimal" min={min} max={max} step={step} required={required} value={value} onChange={e => set(e.target.value)} className={FIELD} /></Field>
  );
  const heading = 'pt-2 text-sm font-bold';
  return (
    <>
      <SheetTitle>Plan settings</SheetTitle>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 items-end gap-4">
          {number('Year born', born, setBorn, thisYear - 100, thisYear - 14, 1, false)}
          {number('Stop work at', stop, setStop, 40, 100)}
          {number('Growth over inflation %', growth, setGrowth, -5, 15, 'any')}
          {number('National Insurance years', ni, setNi, 0, 60)}
        </div>
        <p className="text-xs text-muted-foreground">National Insurance years come from your payslips. A number typed here lasts until you leave the page.</p>
        <Button type="submit" className="h-11">Save</Button>
      </form>

      <h3 className={heading}>Counted from</h3>
      <dl className="-mt-2">
        <Line label="In pensions">{pensions.length === 1
          ? <ThingName thing={keyOf('account', pensions[0]!.id)} className={cn(TEXT_LINK, 'font-bold')}>{glance(pot)}</ThingName>
          : <b>{glance(pot)}</b>}</Line>
        {pensions.length > 1 && <Line label=""><span className="flex flex-col items-end">{pensions.map(a => <ThingName key={a.id} thing={keyOf('account', a.id)} className={TEXT_LINK}>{a.name}</ThingName>)}</span></Line>}
        <Line label={`Paid in, ${settings.personalPensionPercent ?? 0}% you and ${settings.employerPensionPercent ?? 0}% employer`}><Link to={pathForIncome('')} className={cn(TEXT_LINK, 'font-bold')}>{glance(yearly / 12)}/mo</Link></Line>
        <Line label="Pay"><Link to={pathForIncome('')} className={cn(TEXT_LINK, 'font-bold')}>{payEach > 0 ? `${glance(payEach)} a payday` : 'Not set'}</Link></Line>
        {current.length > 0 && <Line label="Next 60 days"><Link to={pathForTab('accounts')} className={TEXT_LINK}>{current.join(', ')}</Link></Line>}
      </dl>

      <h3 className={heading}>Allowances, to 5 April</h3>
      <Allowance name="ISA" used={used.isaUsed} of={used.isaLimit}>{glance(used.isaRemaining)} left</Allowance>
      <IsaPaidIn used={used.isaUsed} since={used.isaTypedOn} />
      <Allowance name="Pension" used={used.pensionUsed} of={used.pensionLimit}>{glance(used.pensionRemaining)} left{missing && `. ${missing}`}</Allowance>
      {later && <Allowance name="Tax-free cash, estimate" used={near(later.taxFree)} of={UK_PENSION_LUMP_SUM_ALLOWANCE}>A quarter of your pensions, up to this limit</Allowance>}

      <ul className="border-t border-border">
        <OpenRow open={open === 'compare'} onToggle={() => setOpen(open === 'compare' ? null : 'compare')} face={<span className="text-sm">State Pension and yours</span>}>
          <table className="w-full text-left text-xs [&_td]:py-2 [&_td]:pr-2 [&_td]:align-top [&_th]:py-2 [&_th]:pr-2 [&_th]:align-top [&_tr+tr]:border-t [&_tr]:border-border">
            <thead><tr><td /><th scope="col">State</th><th scope="col">Yours</th></tr></thead>
            <tbody>
              {[
                ['Built from', `National Insurance, ${UK_STATE_PENSION_MIN_YEARS} to ${UK_STATE_PENSION_FULL_YEARS} years`, 'Your pay, your employer and tax relief'],
                ['Opens at', String(state), `${access}${access > 55 ? ' (55 until April 2028)' : ''}`],
                ['How much', `Up to ${formatGBP(UK_STATE_PENSION_WEEKLY)} a week`, 'What goes in, and how it grows'],
                ['Tax', 'Taxed as income', `25% free, up to ${glance(UK_PENSION_LUMP_SUM_ALLOWANCE)}. The rest is taxed`],
                ['If you die', 'Stops', 'Goes to who you name'],
              ].map(([label, ...cells]) => <tr key={label}><th scope="row" className="font-normal text-muted-foreground">{label}</th>{cells.map(cell => <td key={cell}>{cell}</td>)}</tr>)}
            </tbody>
          </table>
        </OpenRow>
        <OpenRow open={open === 'limits'} onToggle={() => setOpen(open === 'limits' ? null : 'limits')} face={<span className="text-sm">Pension limits</span>}>
          <ul className="flex list-disc flex-col gap-2 pl-4 text-xs">
            <li>Up to {glance(used.pensionLimit)} a year can go in, plus what was not used in the last 3 years. Tax relief on your own part stops at your yearly pay.</li>
            <li>That falls to {glance(UK_PENSION_MPAA)} a year once you draw taxable money flexibly, and can fall when yearly income is above £260,000.</li>
            <li>Tax-free cash reaches its limit at {glance(UK_PENSION_LSA_POT_EQUIVALENT)} in pensions.</li>
            <li>The full State Pension is {glance(UK_STATE_PENSION_ANNUAL)} a year. That leaves {glance(Math.max(0, UK_STATUTORY_PERSONAL_ALLOWANCE - UK_STATE_PENSION_ANNUAL))} of the {glance(UK_STATUTORY_PERSONAL_ALLOWANCE)} you can have before income tax.</li>
            <li>A year counts for the State Pension once you earn {glance(UK_NI_LOWER_EARNINGS_LIMIT)} in it.</li>
          </ul>
        </OpenRow>
      </ul>
    </>
  );
}
