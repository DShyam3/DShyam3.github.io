import { Link } from 'react-router-dom';
import { InfoTip } from '@/components/ui/info-tip';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import type { StudentLoanPlanKey } from '@/lib/finance';
import { UK_TAX_YEAR_LABEL } from '@/lib/finance/uk-tax-core';
import { cn } from '@/lib/utils';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { PublishedRates } from '../../components/PublishedRates';
import { useStudentLoanRules } from '../../useStudentLoanRules';
import { pathForIncome } from '../income/paths';
import { LINK } from '../ui';
import { Est, HALVES, Line, LINES, NumberField, QUIET, SECOND } from './bits';
import { monthYear, numberOr, percent, taxYearLabel } from './loan-model';
import type { Assumptions } from './useAssumptions';
import type { MyLoan } from './useMyLoan';

export type RatesTab = 'now' | 'published' | 'assumed';

/** What sets the interest today, and the income SLC works it out from. */
function Now({ mine }: { mine: MyLoan }) {
  const { plan, rate, incomeNow, taxYearNow, incomes } = mine;
  const { rpi, rateCap } = rate.assumptions;
  const capped = rateCap > 0 && Math.abs(rate.rate - rateCap) < 0.005;
  const byIncome = mine.rateByIncome;
  const why = plan === 'plan2' ? `RPI ${rpi}% + 3% until the April after your course`
    : plan === 'plan5' ? `RPI ${rpi}%`
    : plan === 'postgrad' ? `RPI ${rpi}% + 3%`
    : `The lower of RPI ${rpi}% and Bank Rate + 1%`;
  return (
    <div className={HALVES}>
      <div className="flex flex-col gap-2">
        <dl className={LINES}>
          {byIncome && <Line label="Charged all year (RPI)" value={percent(rate.provisional)} />}
          {byIncome && <Line label={`Added later, on ${formatWholeGBP(incomeNow)}`} value={`+${percent(rate.rate - rate.provisional)}`} />}
          <Line sum label={<>{mine.ratesPublished ? 'Interest this year' : 'Interest this year, assumed'}{byIncome && <Est />}</>} value={percent(rate.rate)} />
        </dl>
        {(!byIncome || capped) && <p className="m-0 text-xs text-muted-foreground">{[!byIncome && why, capped && `held at the ${percent(rateCap)} cap`].filter(Boolean).join(', ')}</p>}
      </div>
      {incomes.length > 0 && (
        <div className={cn(SECOND, 'flex flex-col gap-2')}>
          <h3 className="m-0 text-sm font-bold">Income by tax year</h3>
          <dl className={LINES}>
            {incomes.slice(-4).reverse().map(i => (
              <Line
                key={i.taxYear}
                label={<>{taxYearLabel(i.taxYear)}{(i.basis === 'projected' || i.payslips < 12) && <small className="text-xs text-muted-foreground"> {i.basis === 'projected' ? 'not over yet' : i.payslips === 1 ? '1 payslip' : `${i.payslips} payslips`}</small>}</>}
                value={<>{formatWholeGBP(i.income)}{i.basis !== 'actual' && i.taxYear >= taxYearNow && <Est />}</>}
              />
            ))}
          </dl>
          <Link to={pathForIncome('payslips')} className={cn(LINK, 'my-0 self-start')}>From your payslips →</Link>
        </div>
      )}
    </div>
  );
}

/** What the projection cannot know. The page follows as you type; nothing is saved. */
function Assumed({ guesses, plan, id }: { guesses: Assumptions; plan: StudentLoanPlanKey; id: string }) {
  const { planRules, rowNow } = useStudentLoanRules();
  const { threshold, repaymentRate } = planRules(plan);
  const { text, set } = guesses;
  const field = (key: keyof typeof text, label: string) => <NumberField id={`${id}-${key}`} label={label} value={text[key]} onChange={v => set(key, v)} />;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 [@container(min-width:36rem)]:grid-cols-3">
        {field('payRises', 'Pay rises, % a year')}
        {field('rpi', 'RPI in later years, %')}
        {field('rateCap', 'Interest cap, %')}
        {field('inflation', 'Inflation, % a year')}
        {plan === 'plan2' && field('upperInterestThreshold', 'Full rate at, £ a year')}
        {(plan === 'plan1' || plan === 'plan4') && field('baseRate', 'Bank Rate, %')}
        {plan === 'plan2' && field('lag', 'Income interest lands, months after April')}
      </div>
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <span>You pay {repaymentRate}% of pay over {formatGBP(threshold)}, {UK_TAX_YEAR_LABEL} rules.</span>
        <InfoTip title="How interest is worked out">
          <ul className="list-disc space-y-1 pl-4">
            <li>
              {plan === 'plan2' && `Plan 2 charges RPI + 3% while studying, then RPI at the threshold rising to RPI + 3% at ${formatGBP(numberOr(text.upperInterestThreshold))}.`}
              {plan === 'plan5' && 'Plan 5 charges RPI only, at every stage.'}
              {(plan === 'plan1' || plan === 'plan4') && 'Plans 1 and 4 charge the lower of RPI and Bank Rate + 1%.'}
              {plan === 'postgrad' && 'Postgraduate loans charge RPI + 3% throughout.'}
              {' '}Every rate is held at the cap when it would go above it.
            </li>
            <li>
              {rowNow
                ? `Until ${monthYear(`${Number(rowNow.effectiveFrom.slice(0, 4)) + 1}-${rowNow.effectiveFrom.slice(5)}`)} the published rates apply: RPI ${rowNow.rpi}%${rowNow.rateCap !== null ? `, capped at ${rowNow.rateCap}%` : ''}${rowNow.plan2UpperThreshold ? `, full rate from ${formatGBP(rowNow.plan2UpperThreshold)}` : ''}.`
                : 'No published rates cover today, so the figures above apply throughout.'}
              {' '}Everything here is a guess for the years after.
            </li>
            <li>
              Thresholds rise with RPI each April.{plan === 'plan2' && ' Plan 2’s are frozen until April 2030.'}
              {plan === 'postgrad' && ' The postgraduate one has not moved since 2019, so this is a guess.'}
            </li>
            {plan === 'plan2' && (
              <li>
                SLC adds Plan 2&apos;s income-linked interest once HMRC confirms the year&apos;s income, so the balance steps up yearly.
                Here it lands {guesses.slcTiming.confirmationLagMonths} months after the April the tax year ends; until then it earns no interest, so lifetime interest is slightly understated.
              </li>
            )}
            <li>Interest is added monthly; SLC works it out daily, so statements differ slightly.</li>
          </ul>
        </InfoTip>
      </div>
      <button type="button" onClick={guesses.reset} className={cn(QUIET, 'self-start')}>Reset</button>
    </div>
  );
}

const TABS = [
  { key: 'now', label: 'Now' },
  { key: 'published', label: 'Published' },
  { key: 'assumed', label: 'Assumed' },
] as const;

/** Interest now, SLC's published rates, and the guesses. Without a loan of your own there is no "now". */
export function Rates({ id, tab, onTab, guesses, plan, mine }: {
  id: string;
  tab: RatesTab;
  onTab: (tab: RatesTab) => void;
  guesses: Assumptions;
  plan: StudentLoanPlanKey;
  mine?: MyLoan;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PillSwitch label="Rates" options={mine ? TABS : TABS.slice(1)} value={tab} onChange={onTab} />
      {tab === 'now' && mine ? <Now mine={mine} /> : tab === 'published' ? <PublishedRates /> : <Assumed id={id} guesses={guesses} plan={plan} />}
    </div>
  );
}
