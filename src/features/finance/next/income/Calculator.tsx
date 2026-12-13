import { useMemo, useState, type ReactNode } from 'react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { ukTaxInputFromSettings } from '@/features/finance/finance-calcs';
import { useFinanceData } from '@/features/finance/FinanceDataContext';
import { useGlobalFiguresHidden } from '@/features/finance/useHiddenFigures';
import { formatNumberInput, formatWholeGBP } from '@/features/finance/utils/calculations';
import {
  UK_STANDARD_TAX_INPUT,
  UK_TAX_YEAR_LABEL,
  calculateUkTax,
  type UkPensionMethod,
  type UkTaxInput,
} from '@/lib/finance/uk-tax-calculator';
import { cn } from '@/lib/utils';
import { KeptChart } from './KeptChart';
import {
  applyChange,
  availableChanges,
  changeDelta,
  poundSplit,
  raiseOf,
  watchNotes,
  whereItGoes,
  type ChangeKey,
  type Watch,
} from './calculator-model';

type Profile = 'standard' | 'yours';
/** What a visitor changes on top of the starting input; the salary is kept apart. */
type Edits = Partial<Omit<UkTaxInput, 'income'>>;

const STANDARD_SALARY = 60_000;
const amount = (text: string) => {
  const n = Number(text.replace(/[£,\s%]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const signed = (n: number, whole = true) => {
  const text = formatWholeGBP(Math.abs(whole ? n : Math.round(n)));
  return `${n < 0 ? '−' : '+'}${text}`;
};
const pct = (share: number) => `${Math.round(share * 100)}%`;

const WORK = [['employed', 'Employed'], ['self-employed', 'Self-employed']] as const;
const REGIONS = [['rUK', 'England, Wales, NI'], ['scotland', 'Scotland']] as const;
const METHODS: [UkPensionMethod, string][] = [
  ['relief-at-source', 'Relief at source'],
  ['net-pay', 'Net pay'],
  ['salary-sacrifice', 'Salary sacrifice'],
];
const PLANS = [['plan1', 'Plan 1'], ['plan2', 'Plan 2'], ['plan4', 'Plan 4'], ['plan5', 'Plan 5']] as const;

const CHANGES: Record<ChangeKey, { label: string; note: string }> = {
  pension10: { label: 'Pension at 10%', note: 'Put in 10% of your salary' },
  sacrifice: { label: 'Pay it by salary sacrifice', note: 'Pension comes out before NI' },
  noLoan: { label: 'Loan paid off', note: 'What clearing it is worth' },
};

const chipClass =
  'inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted';

const Label2 = ({ children }: { children: string }) => (
  <DotMatrixText text={children} size="xs" className="text-muted-foreground" />
);

const Seg = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      'min-h-11 rounded-lg px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'bg-card shadow-sm' : 'text-muted-foreground',
    )}
  >
    {children}
  </button>
);

const Chip = ({ label, children }: { label: string; children: ReactNode }) => (
  <Popover>
    <PopoverTrigger className={chipClass}>
      {label} <span aria-hidden="true" className="text-muted-foreground">▾</span>
    </PopoverTrigger>
    <PopoverContent align="start" className="flex flex-col gap-2">{children}</PopoverContent>
  </Popover>
);

const Choice = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      'min-h-11 rounded-lg border px-4 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'border-primary bg-primary/10' : 'border-border',
    )}
  >
    {children}
  </button>
);

const Card = ({ label, title, aside, children }: { label: string; title: string; aside?: ReactNode; children: ReactNode }) => (
  <section aria-label={label} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="min-w-0 text-base font-semibold">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);

const BAR_TONE: Record<string, string> = {
  takeHome: 'bg-positive', tax: 'bg-chart-5', ni: 'bg-chart-4', loan: 'bg-muted-foreground', pension: 'bg-chart-2',
};

// Under relief at source the person pays 80% and the provider adds basic-rate relief.
const intoPension = (gross: number, ras: boolean): string => (ras
  ? `Paying ${formatWholeGBP(gross * 0.8)} more into your pension (${formatWholeGBP(gross)} with the tax relief added)`
  : `Putting ${formatWholeGBP(gross)} more into your pension`);

const watchText = (w: Watch): string => {
  switch (w.kind) {
    case 'taper':
      return `You lose ${formatWholeGBP(w.lostAllowance)} of your tax-free allowance. ${intoPension(w.extraPension, w.ras)} would restore it.`;
    case 'taper-ahead':
      return `${formatWholeGBP(w.away)} more and your tax-free allowance starts to shrink, by £1 for every £2.`;
    case 'clawback':
      return w.full
        ? `The child benefit charge takes back all ${formatWholeGBP(w.childBenefit)} of your child benefit, through Self Assessment or your tax code.`
        : `The child benefit charge takes back ${formatWholeGBP(w.charge)} of your ${formatWholeGBP(w.childBenefit)} child benefit, through Self Assessment or your tax code. ${intoPension(w.extraPension, w.ras)} would clear it.`;
    case 'clawback-ahead':
      return `${formatWholeGBP(w.away)} more and the child benefit charge starts taking your child benefit back.`;
    case 'cliff':
      return `${formatWholeGBP(w.away)} more ${w.cliff.kind === 'childcare' ? 'and your childcare support ends' : 'and the marriage allowance ends'}: that costs ${formatWholeGBP(w.cliff.cost)} a year, all at once.`;
  }
};

/** Try any salary against the UK rules. Never writes settings. */
export function Calculator() {
  const { settings } = useFinanceData();
  const [profile, setProfile] = useState<Profile>('standard');
  const [salaries, setSalaries] = useState<Record<Profile, number | null>>({ standard: STANDARD_SALARY, yours: null });
  const [edits, setEdits] = useState<Record<Profile, Edits>>({ standard: {}, yours: {} });
  const [change, setChange] = useState<ChangeKey | null>(null);
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [typing, setTyping] = useState<string | null>(null);

  // A typed-in value is not covered by the hidden-figures mask, so while figures
  // are hidden "Yours" seeds nothing private: no salary, pension or allowance.
  const figuresHidden = useGlobalFiguresHidden();
  const yoursInput = useMemo(() => {
    const own = ukTaxInputFromSettings(settings);
    return figuresHidden
      ? { ...own, income: 0, benefitsInKind: 0, pensionContribution: 0, pensionShare: 0, personalAllowance: undefined }
      : own;
  }, [settings, figuresHidden]);
  const salary = salaries[profile] ?? (profile === 'yours' ? yoursInput.income : STANDARD_SALARY);
  const setSalary = (n: number) => setSalaries(prev => ({ ...prev, [profile]: Math.max(0, Math.round(n)) }));
  const patch = (p: Edits) => setEdits(prev => ({ ...prev, [profile]: { ...prev[profile], ...p } }));

  // Everything but the salary.
  const start = useMemo<UkTaxInput>(
    () => ({ ...(profile === 'yours' ? yoursInput : UK_STANDARD_TAX_INPUT), ...edits[profile], income: 0 }),
    [profile, yoursInput, edits],
  );
  const shape = useMemo(() => {
    const self = start.kind === 'self-employed';
    const base: UkTaxInput = self ? { ...start, pensionMethod: 'relief-at-source', benefitsInKind: 0 } : start;
    return { base, now: applyChange(base, change) };
  }, [start, change]);

  const input = useMemo(() => ({ ...shape.now, income: salary }), [shape.now, salary]);
  const baseInput = useMemo(() => ({ ...shape.base, income: salary }), [shape.base, salary]);
  const result = useMemo(() => calculateUkTax(input), [input]);
  const split = useMemo(() => poundSplit(input), [input]);
  const goes = useMemo(() => whereItGoes(result, salary, period), [result, salary, period]);
  const raise = useMemo(() => raiseOf(input), [input]);
  const watch = useMemo(() => watchNotes(input), [input]);
  const changes = useMemo(
    () => availableChanges(baseInput).map(key => ({ key, delta: changeDelta(baseInput, key) })),
    [baseInput],
  );
  const vsNow = change ? (result.takeHome - calculateUkTax(baseInput).takeHome) / 12 : 0;

  const self = start.kind === 'self-employed';
  const loanLabel = [PLANS.find(l => l[0] === start.undergradPlan)?.[1], start.postgradLoan && 'Postgraduate']
    .filter(Boolean).join(' + ') || 'No loan';
  const keptShare = salary > 0 ? result.takeHome / salary : 0;

  const sentenceParts = [
    split.tax > 0 && `${split.tax}p to income tax`,
    split.ni > 0 && `${split.ni}p to National Insurance`,
    split.loan > 0 && `${split.loan}p to your student loan`,
    split.pension > 0 && `${split.pension}p to your pension`,
    `${split.yours}p to you`,
  ].filter((s): s is string => Boolean(s));
  const sentence = `At ${formatWholeGBP(salary)}, of each extra £1: ${sentenceParts.slice(0, -1).join(', ')}${sentenceParts.length > 1 ? ' and ' : ''}${sentenceParts[sentenceParts.length - 1]}.`;

  const pickProfile = (p: Profile) => {
    setProfile(p);
    setChange(null);
    setTyping(null);
  };

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Start from" className="mr-2 flex rounded-xl bg-muted p-1">
          <Seg on={profile === 'standard'} onClick={() => pickProfile('standard')}>Standard</Seg>
          <Seg on={profile === 'yours'} onClick={() => pickProfile('yours')}>Yours</Seg>
        </div>
        <Chip label={self ? 'Self-employed' : 'Employed'}>
          {WORK.map(([k, l]) => <Choice key={k} on={start.kind === k} onClick={() => patch({ kind: k })}>{l}</Choice>)}
        </Chip>
        <Chip label={start.region === 'scotland' ? 'Scotland' : 'England, Wales, NI'}>
          {REGIONS.map(([k, l]) => <Choice key={k} on={start.region === k} onClick={() => patch({ region: k })}>{l}</Choice>)}
        </Chip>
        <Chip label={`Pension ${Math.round((start.pensionShare ?? 0) * 1000) / 10}%${self ? '' : ` · ${METHODS.find(m => m[0] === start.pensionMethod)?.[1] ?? ''}`}`}>
          <Label htmlFor="calc-pension" className="text-xs text-muted-foreground">Share of salary, %</Label>
          <Input
            id="calc-pension"
            inputMode="decimal"
            defaultValue={Math.round((start.pensionShare ?? 0) * 1000) / 10}
            onChange={e => patch({ pensionShare: Math.min(amount(e.target.value), 100) / 100, pensionBasis: 'salary' })}
            className="min-h-11"
          />
          {!self && METHODS.map(([k, l]) => <Choice key={k} on={start.pensionMethod === k} onClick={() => patch({ pensionMethod: k })}>{l}</Choice>)}
        </Chip>
        <Chip label={loanLabel}>
          <Choice on={start.undergradPlan === 'none' && !start.postgradLoan} onClick={() => patch({ undergradPlan: 'none', postgradLoan: false })}>No loan</Choice>
          {PLANS.map(([k, l]) => <Choice key={k} on={start.undergradPlan === k} onClick={() => patch({ undergradPlan: k })}>{l}</Choice>)}
          {/* A postgraduate loan is repaid alongside an undergraduate one, so it is a toggle of its own. */}
          <Choice on={start.postgradLoan} onClick={() => patch({ postgradLoan: !start.postgradLoan })}>Postgraduate loan too</Choice>
        </Chip>
        <Popover>
          <PopoverTrigger className={cn(chipClass, 'border-dashed text-muted-foreground')}>
            + Children, benefits, marriage allowance
          </PopoverTrigger>
          <PopoverContent align="start" className="flex flex-col gap-4">
            {([
              ['calc-children', 'Children on child benefit', 'children'],
              ['calc-bik', 'Benefits in kind, £ a year', 'benefitsInKind'],
              ['calc-childcare', 'Childcare support, £ a year', 'childcareSupport'],
            ] as const).map(([id, label, key]) => (
              <div key={id} className="flex flex-col gap-2">
                <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
                <Input
                  id={id}
                  inputMode="decimal"
                  defaultValue={start[key] || ''}
                  placeholder="0"
                  disabled={key === 'benefitsInKind' && self}
                  onChange={e => patch({ [key]: key === 'children' ? Math.floor(amount(e.target.value)) : amount(e.target.value) })}
                  className="min-h-11"
                />
              </div>
            ))}
            <div className="flex min-h-11 items-center justify-between gap-4">
              <Label htmlFor="calc-marriage" className="text-sm">Marriage allowance received</Label>
              <Switch id="calc-marriage" checked={start.marriageAllowance} onCheckedChange={v => patch({ marriageAllowance: v })} />
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <section aria-label="Your salary" className="flex min-w-0 flex-col gap-6 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <label className="flex min-w-0 flex-col gap-2">
            <Label2>On a salary of</Label2>
            <span className="flex items-baseline gap-1 border-b-2 border-border focus-within:border-primary">
              <span aria-hidden="true" className="text-4xl font-bold text-muted-foreground">£</span>
              <input
                inputMode="numeric"
                aria-label="Salary, pounds a year"
                value={typing ?? formatNumberInput(salary)}
                onChange={e => {
                  setTyping(e.target.value);
                  setSalary(amount(e.target.value));
                }}
                onBlur={() => setTyping(null)}
                className="min-h-16 w-64 max-w-full bg-transparent text-4xl font-bold tracking-tight tabular-nums outline-none"
              />
            </span>
            {profile === 'yours' && figuresHidden && salaries.yours === null && (
              <span className="text-xs text-muted-foreground">Figures are hidden, so this starts empty.</span>
            )}
          </label>
          <div className="flex min-w-0 flex-col items-end gap-1 text-right" aria-live="polite">
            <Label2>You take home</Label2>
            <span className="text-4xl font-bold tracking-tight tabular-nums text-positive">
              {formatWholeGBP(result.takeHome / 12)}
              <span className="text-lg font-normal text-muted-foreground"> a month</span>
            </span>
            <span className="text-sm text-muted-foreground">
              {formatWholeGBP(result.takeHome)} a year · you keep {pct(keptShare)} of your pay
              {change && (
                <>
                  {' · '}
                  <b className={vsNow < 0 ? 'text-destructive' : 'text-positive'}>{signed(vsNow)} a month vs now</b>
                </>
              )}
            </span>
          </div>
        </div>

        <p className="m-0 rounded-xl bg-muted p-4 text-sm leading-relaxed">
          {salary === 0 ? 'Type a salary above.' : sentence}
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Card
          label="Where it goes"
          title={`Where ${formatWholeGBP(salary)} goes`}
          aside={
            <div role="group" aria-label="Period" className="flex shrink-0 rounded-lg bg-muted p-1">
              <Seg on={period === 'month'} onClick={() => setPeriod('month')}>Month</Seg>
              <Seg on={period === 'year'} onClick={() => setPeriod('year')}>Year</Seg>
            </div>
          }
        >
          {goes.map(r => (
            <div key={r.key} className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-2"><span>{r.label}</span><b className="tabular-nums">{formatWholeGBP(r.value)}</b></div>
              <div className="h-2 rounded-sm bg-muted" aria-hidden="true">
                <div className={cn('h-full origin-left rounded-sm', BAR_TONE[r.key])} style={{ width: `${r.share * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>

        <Card label="A raise" title="A £1,000 raise">
          <span className="text-3xl font-bold tabular-nums text-positive">{signed(raise.kept)}</span>
          <span className="-mt-2 text-sm text-muted-foreground">more in your pocket a year</span>
          <dl className="m-0 flex flex-col gap-2 border-t border-border pt-4 text-sm">
            {raise.pension > 0 && (
              <div className="flex flex-col gap-1">
                <div className="flex justify-between gap-2"><dt>Into your pension</dt><dd className="m-0 font-bold tabular-nums">{signed(raise.pension)}</dd></div>
                {raise.relief > 0 && (
                  <span className="text-xs text-muted-foreground">Includes {formatWholeGBP(raise.relief)} of basic-rate relief your provider adds.</span>
                )}
              </div>
            )}
            {([['Income tax', raise.tax], ['National Insurance', raise.ni], ['Student loan', raise.loan]] as const)
              .filter(([, v]) => Math.abs(v) >= 0.5)
              .map(([l, v]) => (
                <div key={l} className="flex justify-between gap-2"><dt>{l}</dt><dd className="m-0 font-bold tabular-nums">{signed(-v)}</dd></div>
              ))}
          </dl>
        </Card>

        <Card label="Try a change" title="Try a change">
          <div className="flex flex-col gap-2">
          {changes.length === 0 && <p className="m-0 text-sm text-muted-foreground">Nothing to try: you already have each of these.</p>}
          {changes.map(c => (
            <button
              key={c.key}
              type="button"
              aria-pressed={change === c.key}
              onClick={() => setChange(change === c.key ? null : c.key)}
              className={cn(
                'flex min-h-11 flex-col gap-1 rounded-xl border px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                change === c.key ? 'border-primary bg-primary/10' : 'border-border',
              )}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <b className="text-sm">{CHANGES[c.key].label}</b>
                <b className={cn('whitespace-nowrap text-sm tabular-nums', c.delta < 0 ? 'text-destructive' : 'text-positive')}>
                  {signed(c.delta)} a month
                </b>
              </span>
              <span className="text-xs text-muted-foreground">{CHANGES[c.key].note}</span>
            </button>
          ))}
          </div>
        </Card>
      </div>

      <Card label="What a raise keeps" title="What each extra £10k is worth">
        <KeptChart input={input} />
      </Card>

      {watch.length > 0 && (
        <div className="flex items-start gap-4 rounded-xl bg-chart-4/10 p-4 text-sm leading-relaxed">
          <b className="text-chart-4">Watch</b>
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
            {watch.map(w => <li key={w.kind === 'cliff' ? w.cliff.kind : w.kind}>{watchText(w)}</li>)}
          </ul>
        </div>
      )}
      <p className="m-0 text-xs text-muted-foreground">{UK_TAX_YEAR_LABEL} UK rules. Nothing here changes your setup.</p>
    </div>
  );
}
