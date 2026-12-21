/**
 * What the pension is on course to be worth (REHAUL_PLAN.md 7.14).
 *
 * Every figure comes from `projectPension`, which is pure and tested. The three
 * inputs it cannot know — when you stop, what growth to assume, whether
 * contributions rise — are controls rather than hidden constants, because a
 * projection whose assumptions you cannot see is a guess wearing a suit.
 */

import { useEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatGBP } from '@/features/finance/utils/calculations';
import {
  annualPensionContribution,
  computeUkTaxWrappers,
  projectPension,
  qualifyingNiYearsFromPayslips,
  SAFE_WITHDRAWAL_PERCENT,
  toISODate,
  UK_NI_LOWER_EARNINGS_LIMIT,
  UK_PENSION_ANNUAL_ALLOWANCE,
  UK_PENSION_LSA_POT_EQUIVALENT,
  UK_PENSION_LUMP_SUM_ALLOWANCE,
  UK_PENSION_MPAA,
  UK_STATE_PENSION_ANNUAL,
  UK_STATE_PENSION_FULL_YEARS,
  UK_STATE_PENSION_MIN_YEARS,
  UK_STATE_PENSION_WEEKLY,
  UK_STATUTORY_PERSONAL_ALLOWANCE,
  ukPrivatePensionAccessAge,
  ukStatePensionAge,
  ukStatePensionEstimate,
  ukTaxFreeLumpSum,
} from '@/lib/finance';
import { useFinanceData } from '../FinanceDataContext';

export default function RetirementSurface() {
  const { settings, bankAccounts, payslips, mockTransactions, profiles, profileId, updateProfile } = useFinanceData();

  // These live on the profile beside region and currency: they are facts about
  // a person, not about a browser session, and they differ between profiles
  // that share a screen.
  const profile = profiles.find(p => p.id === profileId) ?? null;
  const thisYear = new Date().getFullYear();

  const [birthYear, setBirthYear] = useState('');
  const [retireAge, setRetireAge] = useState('');
  const [growth, setGrowth] = useState('');
  const [niYearsOverride, setNiYearsOverride] = useState<string | null>(null);

  const payslipNiYears = useMemo(() => qualifyingNiYearsFromPayslips(payslips), [payslips]);
  const niYearsSoFarInput = niYearsOverride ?? String(payslipNiYears);
  const niYearsSoFar = Math.max(0, Math.floor(Number(niYearsSoFarInput) || 0));

  // Pulled out as primitives so the effect depends on the values rather than on
  // the object's identity, which changes on every fetch and would re-seed the
  // fields under the cursor.
  const savedId = profile?.id;
  const savedBirthYear = profile?.birthYear ?? null;
  const savedRetireAge = profile?.retirementAge;
  const savedGrowth = profile?.pensionGrowthPercent;

  // Re-seed whenever the stored values change, including on first load and on a
  // profile switch.
  useEffect(() => {
    if (!savedId) return;
    setBirthYear(savedBirthYear ? String(savedBirthYear) : '');
    setRetireAge(savedRetireAge === undefined ? '' : String(savedRetireAge));
    setGrowth(savedGrowth === undefined ? '' : String(savedGrowth));
    setNiYearsOverride(null);
  }, [savedId, savedBirthYear, savedRetireAge, savedGrowth]);

  const commit = (patch: Parameters<typeof updateProfile>[1]) => {
    if (profile) void updateProfile(profile.id, patch);
  };

  const currentAge = birthYear ? String(thisYear - Number(birthYear)) : '';

  // Whatever is already tracked as a pension. Nothing else is assumed to be
  // retirement money -- an ISA is not a pension unless you say so.
  const currentPot = bankAccounts
    .filter(a => /pension|sipp/i.test(a.name) || /pension|sipp/i.test(a.issuer ?? ''))
    .reduce((sum, a) => sum + Math.max(0, a.balance), 0);

  const annualContribution = annualPensionContribution(
    settings.grossSalary ?? 0,
    settings.personalPensionPercent ?? 0,
    settings.employerPensionPercent ?? 0,
  );

  const birthYearNum = birthYear ? Number(birthYear) : null;
  const retireAgeNum = Number(retireAge) || 0;
  const years = Math.max(0, retireAgeNum - (Number(currentAge) || 0));
  const realGrowthPercent = Number(growth) || 0;

  const projection = useMemo(
    () => projectPension({ currentPot, annualContribution, years, realGrowthPercent }),
    [currentPot, annualContribution, years, realGrowthPercent],
  );

  const stateAge = ukStatePensionAge(birthYearNum);
  const privateAccessAge = ukPrivatePensionAccessAge(birthYearNum);
  const projectedNiYears = Math.min(UK_STATE_PENSION_FULL_YEARS, niYearsSoFar + years);
  const stateEstimate = useMemo(
    () => ukStatePensionEstimate(projectedNiYears),
    [projectedNiYears],
  );
  const taxFreeLumpSum = ukTaxFreeLumpSum(projection.finalPot);
  const combinedAnnualIncome = Math.round((projection.sustainableAnnualIncome + stateEstimate.annual) * 100) / 100;
  const bridgeYears = retireAgeNum > 0 && retireAgeNum < stateAge ? stateAge - retireAgeNum : 0;
  const preAccessYears = retireAgeNum > 0 && retireAgeNum < privateAccessAge ? privateAccessAge - retireAgeNum : 0;

  const todayIso = useMemo(() => toISODate(new Date()), []);
  const wrappers = useMemo(
    () =>
      computeUkTaxWrappers({
        accounts: bankAccounts,
        allTransactions: mockTransactions,
        payslips,
        today: todayIso,
        pensionType: settings.pensionType,
        pensionTypeBefore: settings.pensionTypeBefore,
        pensionTypeSince: settings.pensionTypeSince,
      }),
    [bankAccounts, mockTransactions, payslips, todayIso, settings.pensionType, settings.pensionTypeBefore, settings.pensionTypeSince],
  );
  const annualAllowancePct = Math.min(100, Math.round((wrappers.pensionUsed / UK_PENSION_ANNUAL_ALLOWANCE) * 100));
  const lsaPct = Math.min(100, Math.round((taxFreeLumpSum / UK_PENSION_LUMP_SUM_ALLOWANCE) * 100));
  const niCurrentPct = Math.min(100, Math.round((niYearsSoFar / UK_STATE_PENSION_FULL_YEARS) * 100));
  const niProjectedPct = Math.min(100, Math.round((projectedNiYears / UK_STATE_PENSION_FULL_YEARS) * 100));
  const personalAllowanceHeadroom = Math.max(0, Math.round((UK_STATUTORY_PERSONAL_ALLOWANCE - UK_STATE_PENSION_ANNUAL) * 100) / 100);

  // Saved on blur rather than per keystroke: a projection input is worth one
  // write when you have finished typing it, not four while you are mid-number.
  const field = (
    id: string,
    label: string,
    value: string,
    set: (v: string) => void,
    suffix?: string,
    onCommit?: () => void,
  ) => (
    <div className="space-y-1">
      <Label htmlFor={id} className="font-sans text-xs text-muted-foreground">{label}</Label>
      <div className="flex items-baseline gap-1">
        <Input
          id={id}
          inputMode="decimal"
          value={value}
          onChange={e => set(e.target.value)}
          onBlur={onCommit}
          className="h-9 w-20 font-sans text-sm tabular-nums"
        />
        {suffix ? <span className="font-sans text-xs text-muted-foreground">{suffix}</span> : null}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      <div>
        <p className="font-sans text-xs uppercase tracking-wider text-muted-foreground">
          Projected pot at {retireAge}
        </p>
        <p className="font-sans text-3xl font-bold tabular-nums text-foreground sm:text-4xl">
          {formatGBP(projection.finalPot)}
        </p>
        {/* Said plainly, because the alternative -- a nominal figure -- is the
            most misleading number in consumer pension tooling. */}
        <p className="font-sans text-xs text-muted-foreground">
          In today's money, after inflation. Roughly{' '}
          <span className="font-bold text-foreground">{formatGBP(projection.sustainableAnnualIncome)}</span>{' '}
          a year at {SAFE_WITHDRAWAL_PERCENT}%.
        </p>
      </div>

      <div className="flex flex-wrap gap-6">
        {field('ret-birth-year', 'Born', birthYear, setBirthYear,
          currentAge ? `age ${currentAge}` : 'year',
          () => commit({ birthYear: birthYear ? Number(birthYear) : null }))}
        {field('ret-age-stop', 'Retire at', retireAge, setRetireAge, undefined,
          () => commit({ retirementAge: Number(retireAge) || 68 }))}
        {field('ret-growth', 'Real growth', growth, setGrowth, '% a year',
          () => commit({ pensionGrowthPercent: Number(growth) || 0 }))}
        {field(
          'ret-ni-years',
          'NI years so far',
          niYearsSoFarInput,
          setNiYearsOverride,
          niYearsOverride === null && payslipNiYears > 0 ? 'from payslips' : `of ${UK_STATE_PENSION_FULL_YEARS}`,
        )}
      </div>

      {years > 0 ? (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={projection.years} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="pension-pot" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis
                dataKey="year"
                tickFormatter={(y: number) => String((Number(currentAge) || 0) + y)}
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tickFormatter={(v: number) => `£${Math.round(v / 1000)}k`}
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                contentStyle={{
                  background: 'hsl(var(--popover))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: 'var(--radius)',
                  fontSize: 12,
                }}
                labelFormatter={(y: number) => `Age ${(Number(currentAge) || 0) + y}`}
                formatter={(v: number) => [formatGBP(v), 'Pot']}
              />
              <Area
                type="monotone"
                dataKey="pot"
                stroke="hsl(var(--chart-1))"
                strokeWidth={2}
                fill="url(#pension-pot)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="font-sans text-sm text-muted-foreground">
          Set a later retirement age to see a projection.
        </p>
      )}

      <section aria-label="State and private pension combined" className="space-y-4 border-t border-border/40 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="font-sans text-xs uppercase tracking-wider text-muted-foreground">
              Your retirement income (today&apos;s money)
            </h3>
            <InfoTip title="Combined estimate">
              <p>
                Adds your projected private/workplace pension income (at {SAFE_WITHDRAWAL_PERCENT}% a year) to your
                estimated 2026/27 UK new State Pension ({formatGBP(UK_STATE_PENSION_WEEKLY)}/wk full rate).
              </p>
              <p>
                Both figures are before income tax. State Pension starts at age {stateAge}; private pensions can
                normally be accessed from age {privateAccessAge}.
              </p>
            </InfoTip>
          </div>
          <a
            href="https://www.gov.uk/check-state-pension"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 items-center gap-1 font-mono text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            Check NI record on GOV.UK
            <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border/40 bg-card/60 p-4 space-y-1 min-w-0">
            <p className="font-sans text-xs text-muted-foreground">Private &amp; workplace pot</p>
            <p className="font-sans text-xl font-bold tabular-nums text-foreground">
              {formatGBP(projection.sustainableAnnualIncome)}
              <span className="text-xs font-normal text-muted-foreground"> / yr</span>
            </p>
            <p className="font-sans text-xs text-muted-foreground">
              From age <b className="text-foreground">{privateAccessAge}</b> · up to{' '}
              <b className="text-foreground">{formatGBP(taxFreeLumpSum)}</b> tax-free lump sum (25%).
            </p>
          </div>

          <div className="rounded-xl border border-border/40 bg-card/60 p-4 space-y-1 min-w-0">
            <p className="font-sans text-xs text-muted-foreground">
              UK State Pension ({stateEstimate.qualifyingYears}/{UK_STATE_PENSION_FULL_YEARS} NI yrs at {retireAge || stateAge})
            </p>
            <p className="font-sans text-xl font-bold tabular-nums text-foreground">
              {formatGBP(stateEstimate.annual)}
              <span className="text-xs font-normal text-muted-foreground"> / yr</span>
            </p>
            <p className="font-sans text-xs text-muted-foreground">
              {stateEstimate.eligible
                ? <>From age <b className="text-foreground">{stateAge}</b> · {formatGBP(stateEstimate.weekly)}/wk ({niYearsSoFar} so far + {years} working yrs left).</>
                : <>Needs at least <b className="text-foreground">{UK_STATE_PENSION_MIN_YEARS} qualifying years</b> ({niYearsSoFar} so far + {years} working yrs left).</>}
            </p>
          </div>

          <div className="rounded-xl border border-border/40 bg-card/60 p-4 space-y-1 min-w-0">
            <p className="font-sans text-xs text-muted-foreground">Combined from age {stateAge}</p>
            <p className="font-sans text-xl font-bold tabular-nums text-positive">
              {formatGBP(combinedAnnualIncome)}
              <span className="text-xs font-normal text-muted-foreground"> / yr</span>
            </p>
            <p className="font-sans text-xs text-muted-foreground">
              About <b className="text-foreground">{formatGBP(combinedAnnualIncome / 12)}</b> a month before tax.
            </p>
          </div>
        </div>

        {preAccessYears > 0 && (
          <p className="rounded-lg border border-chart-4/30 bg-chart-4/5 px-3.5 py-2.5 font-sans text-xs text-foreground">
            Retiring at <b className="tabular-nums">{retireAgeNum}</b> is{' '}
            <b className="tabular-nums">{preAccessYears}</b> year{preAccessYears === 1 ? '' : 's'} before the UK
            minimum private pension age (<b className="tabular-nums">{privateAccessAge}</b>). You would need ISAs or
            other non-pension savings to cover those years.
          </p>
        )}

        {bridgeYears > 0 && (
          <p className="rounded-lg border border-border/50 bg-muted/40 px-3.5 py-2.5 font-sans text-xs text-muted-foreground">
            Retiring at <b className="tabular-nums text-foreground">{retireAgeNum}</b> leaves{' '}
            <b className="tabular-nums text-foreground">{bridgeYears}</b> bridge year{bridgeYears === 1 ? '' : 's'}{' '}
            before your State Pension starts at <b className="tabular-nums text-foreground">{stateAge}</b> — your
            private pot (and ISAs) carry those years alone until State Pension kicks in.
          </p>
        )}
      </section>

      <section aria-label="Tax-free allowances and maximum thresholds" className="space-y-4 border-t border-border/40 pt-6">
        <h3 className="font-sans text-xs uppercase tracking-wider text-muted-foreground">
          Allowances &amp; max thresholds ({wrappers.taxYearLabel})
        </h3>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border/40 bg-card/60 p-5 space-y-4 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-sans text-sm font-semibold text-foreground">Private &amp; workplace</h4>
              <InfoTip title="Private pension limits">
                <p>
                  Annual Allowance is {formatGBP(UK_PENSION_ANNUAL_ALLOWANCE)}/yr (plus up to 3 prior years&apos; unused
                  carry-forward). Personal contributions get tax relief up to 100% of salary
                  {settings.grossSalary > 0 ? ` (${formatGBP(settings.grossSalary)})` : ''}; employer contributions can
                  still take the total to {formatGBP(UK_PENSION_ANNUAL_ALLOWANCE)}.
                </p>
                <p>
                  Drops to {formatGBP(UK_PENSION_MPAA)}/yr once you flexibly draw taxable cash (MPAA) or above £260,000
                  adjusted income. Pots above {formatGBP(UK_PENSION_LSA_POT_EQUIVALENT)} still grow tax-free, with
                  withdrawals taxed as income.
                </p>
              </InfoTip>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">Annual Allowance</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatGBP(wrappers.pensionUsed)} / {formatGBP(UK_PENSION_ANNUAL_ALLOWANCE)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-chart-1" style={{ width: `${annualAllowancePct}%` }} />
              </div>
              <p className="font-sans text-xs text-muted-foreground">
                <b className="tabular-nums text-foreground">{formatGBP(wrappers.pensionRemaining)}</b> left this tax year.
              </p>
            </div>

            <div className="space-y-1.5 border-t border-border/40 pt-3">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">25% Tax-Free Lump Sum</span>
                <span className="font-mono tabular-nums text-foreground">
                  {formatGBP(taxFreeLumpSum)} / {formatGBP(UK_PENSION_LUMP_SUM_ALLOWANCE)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-positive" style={{ width: `${lsaPct}%` }} />
              </div>
              <p className="font-sans text-xs text-muted-foreground">
                Maxes at a <b className="tabular-nums text-foreground">{formatGBP(UK_PENSION_LSA_POT_EQUIVALENT)}</b> pot.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border/40 bg-card/60 p-5 space-y-4 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-sans text-sm font-semibold text-foreground">State Pension</h4>
              <InfoTip title="State Pension thresholds">
                <p>
                  You need at least {UK_STATE_PENSION_MIN_YEARS} NI qualifying years to receive anything and{' '}
                  {UK_STATE_PENSION_FULL_YEARS} for the full {formatGBP(UK_STATE_PENSION_WEEKLY)}/wk (
                  {formatGBP(UK_STATE_PENSION_ANNUAL)}/yr). Extra years past 35 add nothing further.
                </p>
                <p>
                  The full State Pension uses almost all of your {formatGBP(UK_STATUTORY_PERSONAL_ALLOWANCE)} Personal
                  Allowance (leaving {formatGBP(personalAllowanceHeadroom)}/yr headroom), so taxable private drawdown on
                  top is usually taxed at 20% up to £50,270.
                </p>
              </InfoTip>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">NI qualifying years</span>
                <span className="font-mono tabular-nums text-foreground">
                  {niYearsSoFar} now · {projectedNiYears} / {UK_STATE_PENSION_FULL_YEARS} projected
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="absolute inset-y-0 left-0 rounded-full bg-chart-2/35" style={{ width: `${niProjectedPct}%` }} />
                <div className="absolute inset-y-0 left-0 rounded-full bg-chart-2" style={{ width: `${niCurrentPct}%` }} />
              </div>
              <p className="font-sans text-xs text-muted-foreground">
                {UK_STATE_PENSION_MIN_YEARS} yrs min · {UK_STATE_PENSION_FULL_YEARS} yrs max ({formatGBP(UK_STATE_PENSION_WEEKLY)}/wk).
              </p>
            </div>

            <dl className="space-y-2 border-t border-border/40 pt-3 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">1 qualifying year (LEL)</dt>
                <dd className="font-mono font-semibold tabular-nums text-foreground">
                  {formatGBP(UK_NI_LOWER_EARNINGS_LIMIT)} / yr
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">Tax-free Personal Allowance</dt>
                <dd className="font-mono font-semibold tabular-nums text-foreground">
                  {formatGBP(UK_STATUTORY_PERSONAL_ALLOWANCE)} / yr
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section aria-label="State Pension vs Private Pension guide" className="space-y-3 border-t border-border/40 pt-6">
        <h3 className="font-sans text-xs uppercase tracking-wider text-muted-foreground">
          State vs Private at a glance
        </h3>

        <div className="overflow-x-auto rounded-xl border border-border/40 bg-card/60">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/40 text-muted-foreground">
                <th scope="col" className="w-1/4 px-4 py-2.5 font-normal" />
                <th scope="col" className="w-[37.5%] px-4 py-2.5 font-semibold text-foreground">UK State Pension</th>
                <th scope="col" className="w-[37.5%] px-4 py-2.5 font-semibold text-foreground">Private &amp; Workplace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {[
                ['Built from', `NI years (${UK_STATE_PENSION_MIN_YEARS}–${UK_STATE_PENSION_FULL_YEARS}), no personal pot`, 'Your pay + employer match + tax relief'],
                ['Unlocks at', `Age ${stateAge}`, `Age ${privateAccessAge} (55 until Apr 2028)`],
                ['How much', `Up to ${formatGBP(UK_STATE_PENSION_WEEKLY)}/wk · Triple Lock`, 'Depends on pot size & growth'],
                ['Tax on drawdown', 'Taxable income · no lump sum', `25% tax-free (max ${formatGBP(UK_PENSION_LUMP_SUM_ALLOWANCE)}), rest taxable`],
                ['On death', 'Stops', 'Passes to nominated beneficiaries'],
              ].map(([label, stateText, privateText]) => (
                <tr key={label}>
                  <th scope="row" className="px-4 py-2.5 font-medium text-muted-foreground">{label}</th>
                  <td className="px-4 py-2.5 text-foreground">{stateText}</td>
                  <td className="px-4 py-2.5 text-foreground">{privateText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3 border-t border-border/40 pt-6">
        <div className="flex items-center gap-2">
          <p className="font-sans text-xs uppercase tracking-wider text-muted-foreground">Assumptions</p>
          <InfoTip title="Assumptions">
            <p>Contributions are held flat in real terms. Growth is after inflation, so results are in today&apos;s money.</p>
            <p>Long-run global equity returns sit around 4-5% real.</p>
          </InfoTip>
        </div>
        {[
          {
            label: 'Pot today',
            value: formatGBP(currentPot),
            note: 'Accounts named pension or SIPP.',
          },
          {
            label: 'Paid in each year',
            value: formatGBP(annualContribution),
            note: `${settings.personalPensionPercent ?? 0}% from you and ${settings.employerPensionPercent ?? 0}% from your employer, on ${formatGBP(settings.grossSalary ?? 0)}.`,
          },
          {
            label: 'Growth',
            value: `${realGrowthPercent}% a year`,
            note: 'After inflation.',
          },
          {
            label: 'Of which growth',
            value: formatGBP(projection.totalGrowth),
            note: `${formatGBP(projection.totalContributed)} paid in over ${years} years.`,
          },
        ].map(a => (
          <div key={a.label}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-sans text-sm text-muted-foreground">{a.label}</span>
              <span className="font-sans text-sm font-bold tabular-nums text-foreground">{a.value}</span>
            </div>
            <p className="font-sans text-xs text-muted-foreground">{a.note}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
