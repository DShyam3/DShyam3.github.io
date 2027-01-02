import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import {
  MONEY_HUB_COSTS, MONEY_HUB_ELIGIBILITY_LABELS, MONEY_HUB_EQUIVALENT_SALARY_TOLERANCE, MONEY_HUB_MAX_EQUIVALENT_SALARY,
  MONEY_HUB_PROVISION_KINDS, MONEY_HUB_RELOCATION_ITEMS, calculateMoneyHubCity,
  calculateMoneyHubHousingSensitivity, calculateMoneyHubRelocation, compareMoneyHubCity,
  emptyMoneyHubBudget, emptyMoneyHubRelocation, evaluateMoneyHubBudget,
  moneyHubProvisionsFor, solveMoneyHubEquivalentSalary,
  type MoneyHubCityResult, type MoneyHubCostId, type MoneyHubEquivalentSalary,
  type MoneyHubRelocationItemId,
} from '@/lib/finance/money-hub';
import {
  MONEY_HUB_CITIES, MONEY_HUB_COUNTRIES, MONEY_HUB_CURRENCIES, MONEY_HUB_JURISDICTIONS,
  moneyHubJurisdiction, type MoneyHubCityId, type MoneyHubCurrency, type MoneyHubJurisdiction,
} from '@/lib/finance/money-hub-catalogue';
import { convertMoneyHubAmount, moneyHubFxSnapshot } from '@/lib/finance/money-hub-fx';
import { MONEY_HUB_PAYROLL_SCOPES, type MoneyHubPayrollOptions } from '@/lib/finance/money-hub-payroll';
import { DE_AVERAGE_HEALTH_ADDITIONAL_RATE } from '@/lib/finance/de-tax-calculator';
import { UK_AUTO_ENROLMENT, type UkPensionBasis, type UkPensionMethod, type UkUndergradPlan } from '@/lib/finance/uk-tax-calculator';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { Fold } from '@/components/shared/Fold';

type SalaryMode = 'converted' | 'local-number' | 'offers';

const SALARY_MODES: readonly { key: SalaryMode; label: string }[] = [
  { key: 'converted', label: 'Same salary, converted' },
  { key: 'local-number', label: 'Same number, local currency' },
  { key: 'offers', label: 'Actual offers' },
];

const PENSION_METHODS: readonly { id: UkPensionMethod; label: string }[] = [
  { id: 'salary-sacrifice', label: 'Salary sacrifice' },
  { id: 'net-pay', label: 'Net pay' },
  { id: 'relief-at-source', label: 'Relief at source' },
];

const PENSION_BASES: readonly { id: UkPensionBasis; label: string }[] = [
  { id: 'salary', label: 'Full salary' },
  {
    id: 'qualifying',
    label: `Qualifying earnings (£${UK_AUTO_ENROLMENT.lowerQualifyingEarnings.toLocaleString('en-GB')}–£${UK_AUTO_ENROLMENT.upperQualifyingEarnings.toLocaleString('en-GB')})`,
  },
];

const UNDERGRAD_PLANS: readonly { id: UkUndergradPlan; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'plan1', label: 'Plan 1' },
  { id: 'plan2', label: 'Plan 2' },
  { id: 'plan4', label: 'Plan 4' },
  { id: 'plan5', label: 'Plan 5' },
];

const FOLD_CARD = 'rounded-2xl bg-card px-4 py-2 shadow-card sm:px-6';

const DEFAULT_BASELINE: MoneyHubCityId = 'london';
const DEFAULT_DESTINATION: MoneyHubCityId = 'berlin';
const DEFAULT_SALARY = '50000';

const formatters = new Map<MoneyHubCurrency, Intl.NumberFormat>();
const formatterFor = (currency: MoneyHubCurrency): Intl.NumberFormat => {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency });
    formatters.set(currency, formatter);
  }
  return formatter;
};

const parseAmount = (raw: string): number | null => raw.trim() === '' ? null : Number(raw);
const formatPercent = (share: number | null): string => share === null ? '—' : `${(share * 100).toFixed(1)}%`;
const formatDeltaLabel = (delta: number): string => {
  const pct = Math.round(delta * 100);
  return pct > 0 ? `+${pct}%` : `${pct}%`;
};
const formatMonths = (months: number | null): string =>
  months === null || !Number.isFinite(months) ? '—' : `${months.toFixed(1)} months`;
const cityById = (id: MoneyHubCityId) => MONEY_HUB_CITIES.find(city => city.id === id)!;
const costLabel = (id: MoneyHubCostId, jurisdiction: MoneyHubJurisdiction): string =>
  id === 'localCharges' ? jurisdiction.localChargesLabel : MONEY_HUB_COSTS.find(cost => cost.id === id)!.label;
const isUk = (jurisdiction: MoneyHubJurisdiction) => jurisdiction.countryCode === 'GB';

interface ShownCity {
  id: MoneyHubCityId;
  name: string;
  jurisdiction: MoneyHubJurisdiction;
  currency: MoneyHubCurrency;
  budget: ReturnType<typeof emptyMoneyHubBudget>;
  gross: number | null;
  grossKey: string;
  validGross: boolean;
  /** Take-home comes from the calculator rather than the user. */
  calculated: boolean;
  /** The calculator declined this income; the user's net figure stands in. */
  unsupported: string | null;
  rawNet: string;
  result: MoneyHubCityResult;
}

function CityPicker({ id, label, value, exclude, onChange }: {
  id: string;
  label: string;
  value: MoneyHubCityId;
  exclude?: MoneyHubCityId;
  onChange: (value: MoneyHubCityId) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {MONEY_HUB_COUNTRIES.map(country => (
            <SelectGroup key={country.countryCode}>
              <SelectLabel>{country.countryName}</SelectLabel>
              {country.cities.filter(city => city.id !== exclude).map(city => (
                <SelectItem key={city.id} value={city.id}>{city.name}</SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CurrencyPicker({ id, label, value, onChange }: {
  id: string;
  label: string;
  value: MoneyHubCurrency;
  onChange: (value: MoneyHubCurrency) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          {MONEY_HUB_CURRENCIES.map(currency => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function MoneyHub() {
  const [mode, setMode] = useState<SalaryMode>('converted');
  const [salary, setSalary] = useState(DEFAULT_SALARY);
  const [salaryCurrency, setSalaryCurrency] = useState<MoneyHubCurrency>('GBP');
  const [offers, setOffers] = useState<Partial<Record<MoneyHubCityId, string>>>({});
  const [baseline, setBaseline] = useState<MoneyHubCityId>(DEFAULT_BASELINE);
  const [destination, setDestination] = useState<MoneyHubCityId>(DEFAULT_DESTINATION);
  const [displayCurrency, setDisplayCurrency] = useState<MoneyHubCurrency>('GBP');
  const [fxAnchor, setFxAnchor] = useState<MoneyHubCurrency>('GBP');
  /** Raw rate inputs keyed `${anchor}/${currency}`, so changing the anchor and back keeps them. */
  const [rates, setRates] = useState<Record<string, string>>({});
  const [rateDate, setRateDate] = useState('');
  const [manualNet, setManualNet] = useState<Partial<Record<MoneyHubCityId, { gross: string; raw: string }>>>({});
  const [ownNet, setOwnNet] = useState<Partial<Record<MoneyHubCityId, boolean>>>({});
  const [costs, setCosts] = useState<Partial<Record<MoneyHubCityId, Partial<Record<MoneyHubCostId, string>>>>>({});
  const [relocation, setRelocation] = useState<Partial<Record<MoneyHubCityId, Partial<Record<MoneyHubRelocationItemId, string>>>>>({});
  const [pensionPercent, setPensionPercent] = useState('0');
  const [pensionMethod, setPensionMethod] = useState<UkPensionMethod>('salary-sacrifice');
  const [pensionBasis, setPensionBasis] = useState<UkPensionBasis>('salary');
  const [undergradPlan, setUndergradPlan] = useState<UkUndergradPlan>('none');
  const [postgradLoan, setPostgradLoan] = useState(false);
  const [personalAllowance, setPersonalAllowance] = useState('');
  const [deAged23, setDeAged23] = useState(true);
  const [deHealthPercent, setDeHealthPercent] = useState('');

  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const fold = (key: string) => ({
    open: opened[key] ?? false,
    onOpenChange: (open: boolean) => setOpened(previous => ({ ...previous, [key]: open })),
  });

  const resetToDefaults = () => {
    setMode('converted');
    setBaseline(DEFAULT_BASELINE);
    setDestination(DEFAULT_DESTINATION);
    setSalary(DEFAULT_SALARY);
    setSalaryCurrency('GBP');
    setOffers({});
    setDisplayCurrency('GBP');
    setFxAnchor('GBP');
    setRates({});
    setRateDate('');
    setManualNet({});
    setOwnNet({});
    setCosts({});
    setRelocation({});
    setPensionPercent('0');
    setPensionMethod('salary-sacrifice');
    setPensionBasis('salary');
    setUndergradPlan('none');
    setPostgradLoan(false);
    setPersonalAllowance('');
    setDeAged23(true);
    setDeHealthPercent('');
  };

  const payrollOptions: MoneyHubPayrollOptions = {
    uk: {
      pensionPercent: pensionPercent.trim() === '' ? 0 : Number(pensionPercent),
      pensionMethod,
      pensionBasis,
      undergradPlan,
      postgradLoan,
      personalAllowance: personalAllowance.trim() === '' ? null : Number(personalAllowance),
    },
    de: {
      aged23OrOver: deAged23,
      healthAdditionalPercent: deHealthPercent.trim() === '' ? null : Number(deHealthPercent),
    },
  };

  const baselineCity = cityById(baseline);
  const destinationCity = cityById(destination);
  const baselineJurisdiction = moneyHubJurisdiction(baselineCity.jurisdiction);
  const destinationJurisdiction = moneyHubJurisdiction(destinationCity.jurisdiction);

  // Every currency this comparison touches; each one other than the anchor needs a rate.
  const involved = [...new Set<MoneyHubCurrency>([
    baselineJurisdiction.currency,
    destinationJurisdiction.currency,
    displayCurrency,
    ...(mode === 'converted' ? [salaryCurrency] : []),
  ])];
  const needsFx = involved.length > 1;
  const rateCurrencies = involved.filter(currency => currency !== fxAnchor);
  const rateKey = (currency: MoneyHubCurrency) => `${fxAnchor}/${currency}`;
  const fx = moneyHubFxSnapshot(
    rateDate,
    fxAnchor,
    Object.fromEntries(rateCurrencies.map(currency => [currency, parseAmount(rates[rateKey(currency)] ?? '')])),
  );
  const missingRates = rateCurrencies.filter(currency => fx?.perAnchor[currency] === undefined);
  const fxReady = !needsFx || (fx !== null && missingRates.length === 0);
  const fxTouched = rateDate !== '' || rateCurrencies.some(currency => (rates[rateKey(currency)] ?? '') !== '');

  const shown: ShownCity[] = [baselineCity, destinationCity].map(city => {
    const jurisdiction = moneyHubJurisdiction(city.jurisdiction);
    const currency = jurisdiction.currency;
    const budget = emptyMoneyHubBudget();
    for (const cost of MONEY_HUB_COSTS) budget[cost.id] = parseAmount(costs[city.id]?.[cost.id] ?? '');
    const gross = mode === 'offers'
      ? parseAmount(offers[city.id] ?? '')
      : mode === 'local-number'
      ? parseAmount(salary)
      : convertMoneyHubAmount(parseAmount(salary), salaryCurrency, currency, fx);
    const grossKey = String(gross);
    const validGross = gross !== null && Number.isFinite(gross) && gross >= 0;
    const rawNet = manualNet[city.id]?.gross === grossKey ? manualNet[city.id]!.raw : '';
    const wantsCalculation = jurisdiction.payroll === 'calculated' && !ownNet[city.id];
    const calculatedResult = wantsCalculation ? calculateMoneyHubCity(jurisdiction.id, gross, budget, payrollOptions) : null;
    const unsupported = calculatedResult?.unsupported ?? null;
    const calculated = calculatedResult !== null && unsupported === null;
    return {
      id: city.id,
      name: city.name,
      jurisdiction,
      currency,
      budget,
      gross,
      grossKey,
      validGross,
      calculated,
      unsupported,
      rawNet,
      result: calculated ? calculatedResult : evaluateMoneyHubBudget(validGross ? parseAmount(rawNet) : null, budget),
    };
  });
  const [baselineShown, destinationShown] = shown;

  const money = (value: number | null, currency: MoneyHubCurrency) =>
    value === null || !Number.isFinite(value) ? '—' : formatterFor(currency).format(value);

  const equivalentFor = (city: ShownCity): MoneyHubEquivalentSalary | null => {
    // The current gross may sit in an unmodelled band; the solver searches every income and says if the answer does too.
    if (city.jurisdiction.payroll !== 'calculated' || ownNet[city.id]) return null;
    const target = convertMoneyHubAmount(baselineShown.result.monthlySurplus, baselineShown.currency, city.currency, fx);
    return solveMoneyHubEquivalentSalary(city.jurisdiction.id, city.budget, target, payrollOptions);
  };

  const formatEquivalentSalary = (equivalent: MoneyHubEquivalentSalary | null, city: ShownCity): string => {
    if (equivalent === null) return 'Needs calculated payroll';
    switch (equivalent.status) {
      case 'complete': return `${money(equivalent.annualGross, city.currency)} a year`;
      case 'unattainable-below-zero': return `Not needed: ${money(0, city.currency)} still beats the baseline deficit`;
      case 'unattainable-above-bound': return `Outside the ${money(MONEY_HUB_MAX_EQUIVALENT_SALARY, city.currency)} solver bound`;
      case 'unattainable': return `No gross reproduces this surplus within ${MONEY_HUB_EQUIVALENT_SALARY_TOLERANCE} a month`;
      case 'unsupported': return 'Below the incomes this calculator covers';
      case 'not-calculated': return 'Needs calculated payroll';
      default: return '—';
    }
  };

  const shownJurisdictions = [...new Map(shown.map(city => [city.jurisdiction.id, city.jurisdiction])).values()];
  const showsUkOptions = shown.some(city => isUk(city.jurisdiction) && city.jurisdiction.payroll === 'calculated' && !ownNet[city.id]);
  const showsDeOptions = shown.some(city => city.jurisdiction.id === 'DE' && !ownNet[city.id]);
  // The answer is the surplus difference; until both surpluses are known, a take-home that is.
  const answerDifference = compareMoneyHubCity(destinationShown.result, destinationShown.currency, baselineShown.result, baselineShown.currency, displayCurrency, fx);
  const answerCity = [destinationShown, baselineShown].find(city => city.result.monthlyTakeHome !== null);

  /** The first thing still missing from the comparison, and where it is typed. */
  const nextStep = ((): { label: string; focus: string; open: string[] } | null => {
    if (answerDifference !== null) return null;
    if (needsFx && !fxReady) {
      const missing = rateDate === '' || fx === null ? 'money-hub-rate-date' : `money-hub-rate-${missingRates[0]}`;
      return { label: 'Add the exchange rate', focus: missing, open: ['currency'] };
    }
    const ordered = [destinationShown, baselineShown];
    const noGross = ordered.find(city => !city.validGross);
    if (noGross) {
      return { label: 'Enter a salary', focus: mode === 'offers' ? `money-hub-offer-${noGross.id}` : 'money-hub-salary', open: [] };
    }
    const noPay = ordered.find(city => city.result.monthlyTakeHome === null);
    if (noPay?.result.invalid && !ownNet[noPay.id] && noPay.jurisdiction.payroll === 'calculated') {
      return { label: 'Check the payroll settings', focus: isUk(noPay.jurisdiction) ? 'money-hub-pension-percent' : 'money-hub-de-health', open: ['payroll'] };
    }
    if (noPay) return { label: `Enter net pay in ${noPay.name}`, focus: `money-hub-net-${noPay.id}`, open: [] };
    const noCosts = ordered.filter(city => city.result.missingCosts.length > 0);
    if (noCosts.length === 0) return null;
    return {
      label: 'Add monthly costs to compare',
      focus: `money-hub-${noCosts[0].id}-${noCosts[0].result.missingCosts[0]}`,
      open: noCosts.map(city => `costs-${city.id}`),
    };
  })();

  const takeNextStep = () => {
    if (!nextStep) return;
    setOpened(previous => ({ ...previous, ...Object.fromEntries(nextStep.open.map(key => [key, true])) }));
    // The box is only focusable once its fold has opened.
    requestAnimationFrame(() => document.getElementById(nextStep.focus)?.focus());
  };

  const currencyLine = [
    `Shown in ${displayCurrency}`,
    mode === 'converted' && salaryCurrency !== 'GBP' ? `salary in ${salaryCurrency}` : null,
    mode === 'converted' ? null : SALARY_MODES.find(option => option.key === mode)!.label,
    ...rateCurrencies
      .filter(currency => (rates[rateKey(currency)] ?? '') !== '')
      .map(currency => `1 ${fxAnchor} = ${rates[rateKey(currency)]} ${currency}`),
  ].filter(Boolean).join(' · ');

  const ukChanges = !showsUkOptions ? [] : [
    ...(Number(pensionPercent) === 0 ? [] : [
      `${pensionPercent}% pension`,
      pensionMethod === 'salary-sacrifice' ? null : PENSION_METHODS.find(method => method.id === pensionMethod)!.label,
      pensionBasis === 'salary' ? null : 'qualifying earnings',
    ]),
    undergradPlan === 'none' ? null : UNDERGRAD_PLANS.find(plan => plan.id === undergradPlan)!.label,
    postgradLoan ? 'postgraduate loan' : null,
    personalAllowance.trim() === '' ? null : `allowance £${personalAllowance}`,
  ];
  const deChanges = !showsDeOptions ? [] : [
    deAged23 ? null : 'under 23',
    deHealthPercent.trim() === '' ? null : `health rate ${deHealthPercent}%`,
  ];
  const payrollLine = [...ukChanges, ...deChanges].filter(Boolean).join(' · ') || 'Usual settings';

  const moves = shown.map(city => {
    const inputs = emptyMoneyHubRelocation();
    for (const item of MONEY_HUB_RELOCATION_ITEMS) inputs[item.id] = parseAmount(relocation[city.id]?.[item.id] ?? '');
    const gain = city.id === baseline
      ? null
      : compareMoneyHubCity(city.result, city.currency, baselineShown.result, baselineShown.currency, city.currency, fx);
    const entered = MONEY_HUB_RELOCATION_ITEMS.filter(item => inputs[item.id] !== null).length;
    return { city, entered, result: calculateMoneyHubRelocation(inputs, city.result.monthlySurplus, gain) };
  });
  const movingLine = moves.map(({ city, entered, result }) => {
    if (result.totalUpfrontCash !== null) return `${city.name} ${money(result.totalUpfrontCash, city.currency)}`;
    return entered === 0 ? null : `${city.name} ${entered} of ${MONEY_HUB_RELOCATION_ITEMS.length} entered`;
  }).filter(Boolean).join(' · ') || 'None entered';

  const countryCount = MONEY_HUB_COUNTRIES.length;
  const calculatedCountries = [...new Set(MONEY_HUB_JURISDICTIONS.filter(j => j.payroll === 'calculated').map(j => j.countryName))];

  return (
    <div className="flex flex-col gap-8">
      <header className="space-y-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="font-sans text-lg font-bold">Money Hub</h2>
          <InfoTip title="Money Hub">
            <p>How far a salary goes in another city: take-home pay and living costs between {MONEY_HUB_CITIES.length} cities in {countryCount} countries.</p>
            <p>Pay is calculated for {calculatedCountries.join(', ')}; elsewhere you enter the net pay. Costs and exchange rates are your own inputs, not market estimates.</p>
          </InfoTip>
        </div>
      </header>

      <section className="space-y-4" aria-label="Salary and cities">
        {mode !== 'offers' && (
          <div className="max-w-xl space-y-2">
            <Label htmlFor="money-hub-salary">
              {mode === 'converted' ? `Annual gross salary (${salaryCurrency})` : 'Annual gross (same number in each local currency)'}
            </Label>
            <Input id="money-hub-salary" type="text" inputMode="decimal" value={salary} onChange={event => setSalary(event.target.value)} autoComplete="off" />
          </div>
        )}

        <div className="grid grid-cols-1 max-w-xl gap-4 sm:grid-cols-2">
          <CityPicker
            id="money-hub-baseline"
            label="Baseline city"
            value={baseline}
            onChange={value => {
              setBaseline(value);
              if (value === destination) setDestination(baseline);
            }}
          />
          <CityPicker id="money-hub-destination" label="Compare with" value={destination} exclude={baseline} onChange={setDestination} />
        </div>

        {mode === 'offers' && (
          <div className="grid grid-cols-1 max-w-xl gap-4 sm:grid-cols-2">
            {shown.map(city => (
              <div key={city.id} className="space-y-2">
                <Label htmlFor={`money-hub-offer-${city.id}`}>Offer in {city.name} ({city.currency})</Label>
                <Input id={`money-hub-offer-${city.id}`} type="text" inputMode="decimal" value={offers[city.id] ?? ''} onChange={event => { const next = event.target.value; setOffers(previous => ({ ...previous, [city.id]: next })); }} autoComplete="off" />
              </div>
            ))}
          </div>
        )}
      </section>

      <Card className="space-y-2 p-4 sm:p-6" aria-label="Answer" role="region">
        {answerDifference !== null ? (
          <>
            <p className="text-sm text-muted-foreground">{destinationShown.name} against {baselineShown.name}, left over a month</p>
            <p className={cn('break-words text-4xl font-bold tabular-nums', answerDifference < 0 && 'text-destructive')}>
              {answerDifference > 0 && '+'}{money(answerDifference, displayCurrency)}
            </p>
          </>
        ) : answerCity && (
          <>
            <p className="text-sm text-muted-foreground">Take-home a month in {answerCity.name}</p>
            <p className="break-words text-4xl font-bold tabular-nums">{money(answerCity.result.monthlyTakeHome, answerCity.currency)}</p>
          </>
        )}
        {nextStep && (
          <Button variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" onClick={takeNextStep}>{nextStep.label}</Button>
        )}
      </Card>

      <section className="space-y-4 lg:space-y-6" aria-label="Comparison settings">
        <Fold title="Currency" line={currencyLine} {...fold('currency')} className={FOLD_CARD}>
          <PillSwitch label="Salary basis" options={SALARY_MODES} value={mode} onChange={setMode} className="bg-muted shadow-none" />
          {mode === 'local-number' && (
            <p className="text-xs text-muted-foreground">
              Compares local pay scales, not purchasing power.
            </p>
          )}
          {mode === 'converted' && (
            <div className="max-w-xs">
              <CurrencyPicker id="money-hub-salary-currency" label="Salary currency" value={salaryCurrency} onChange={setSalaryCurrency} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CurrencyPicker id="money-hub-display-currency" label="Comparison currency" value={displayCurrency} onChange={setDisplayCurrency} />
            {needsFx && (
              <>
                <CurrencyPicker id="money-hub-fx-anchor" label="Rates quoted per 1" value={fxAnchor} onChange={setFxAnchor} />
                <div className="space-y-2">
                  <Label htmlFor="money-hub-rate-date">Exchange rate date</Label>
                  <Input id="money-hub-rate-date" type="date" value={rateDate} onChange={event => setRateDate(event.target.value)} />
                </div>
              </>
            )}
          </div>
          {needsFx && rateCurrencies.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {rateCurrencies.map(currency => (
                <div key={currency} className="space-y-2">
                  <Label htmlFor={`money-hub-rate-${currency}`}>{currency} per 1 {fxAnchor}</Label>
                  <Input
                    id={`money-hub-rate-${currency}`}
                    type="text"
                    inputMode="decimal"
                    value={rates[rateKey(currency)] ?? ''}
                    onChange={event => {
                      const next = event.target.value;
                      setRates(previous => ({ ...previous, [rateKey(currency)]: next }));
                    }}
                    autoComplete="off"
                  />
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{needsFx ? 'Rates are your own dated quotes, not live.' : `Everything here is in ${involved[0]}; no rate needed.`}</span>
            {needsFx && (
              <InfoTip title="Exchange rates">
                <p>
                  This comparison uses {involved.join(', ')}. Rates convert {mode === 'converted' ? "the salary into each city's currency, which sets the gross that is taxed there, and " : ''}the surpluses and the target for the gross needed.
                </p>
                <p>Living costs come from each city&apos;s own budget, not the rate; the comparison currency changes only how results are shown.</p>
              </InfoTip>
            )}
          </div>
        </Fold>
        {needsFx && !fxReady && fxTouched && (
          <p role="alert" className="text-sm text-destructive">
            {fx === null ? 'Enter a valid date (YYYY-MM-DD) for these rates.' : `Enter a positive rate for ${missingRates.join(', ')}.`}
          </p>
        )}

        {(showsUkOptions || showsDeOptions) && (
          <Fold title="Payroll" line={payrollLine} {...fold('payroll')} className={FOLD_CARD}>
            {showsUkOptions && (
              <>
                <h3 className="text-sm font-bold">UK</h3>
                <p className="text-xs text-muted-foreground">
                  Employee pension starts at 0%. Auto-enrolment&apos;s minimum is {UK_AUTO_ENROLMENT.minimumEmployeeShare * 100}% of qualifying earnings.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-pension-percent">Employee pension (%)</Label>
                    <Input id="money-hub-pension-percent" type="text" inputMode="decimal" value={pensionPercent} onChange={event => setPensionPercent(event.target.value)} placeholder="0" autoComplete="off" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-pension-method">Pension method</Label>
                    <Select value={pensionMethod} onValueChange={(value: UkPensionMethod) => setPensionMethod(value)}>
                      <SelectTrigger id="money-hub-pension-method"><SelectValue /></SelectTrigger>
                      <SelectContent>{PENSION_METHODS.map(method => <SelectItem key={method.id} value={method.id}>{method.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-pension-basis">Pension earnings basis</Label>
                    <Select value={pensionBasis} onValueChange={(value: UkPensionBasis) => setPensionBasis(value)}>
                      <SelectTrigger id="money-hub-pension-basis"><SelectValue /></SelectTrigger>
                      <SelectContent>{PENSION_BASES.map(basis => <SelectItem key={basis.id} value={basis.id}>{basis.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-undergrad-plan">Undergraduate student loan</Label>
                    <Select value={undergradPlan} onValueChange={(value: UkUndergradPlan) => setUndergradPlan(value)}>
                      <SelectTrigger id="money-hub-undergrad-plan"><SelectValue /></SelectTrigger>
                      <SelectContent>{UNDERGRAD_PLANS.map(plan => <SelectItem key={plan.id} value={plan.id}>{plan.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-personal-allowance">Base personal allowance (£/yr)</Label>
                    <Input id="money-hub-personal-allowance" type="text" inputMode="decimal" value={personalAllowance} onChange={event => setPersonalAllowance(event.target.value)} placeholder="12570 (default)" autoComplete="off" />
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:pt-6">
                    <Label htmlFor="money-hub-postgrad-loan">Postgraduate loan</Label>
                    <Switch id="money-hub-postgrad-loan" checked={postgradLoan} onCheckedChange={setPostgradLoan} />
                  </div>
                </div>
              </>
            )}
            {showsDeOptions && (
              <>
                <h3 className="text-sm font-bold">Germany</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 sm:pt-6">
                    <Label htmlFor="money-hub-de-aged-23">Aged 23 or over (childless care surcharge)</Label>
                    <Switch id="money-hub-de-aged-23" checked={deAged23} onCheckedChange={setDeAged23} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="money-hub-de-health">Health fund additional rate (%)</Label>
                    <Input
                      id="money-hub-de-health"
                      type="text"
                      inputMode="decimal"
                      value={deHealthPercent}
                      onChange={event => setDeHealthPercent(event.target.value)}
                      placeholder={`${(DE_AVERAGE_HEALTH_ADDITIONAL_RATE * 100).toFixed(1)} (2026 average)`}
                      autoComplete="off"
                    />
                  </div>
                </div>
              </>
            )}
          </Fold>
        )}

        <Fold title="Moving costs" line={movingLine} {...fold('moving')} className={FOLD_CARD}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6">
            {moves.map(({ city, result: relocationResult }) => {
              const isBaseline = city.id === baseline;
              return (
                <div key={city.id} className="space-y-4">
                  <h3 className="text-sm font-bold">{city.name} ({city.currency})</h3>
                    {MONEY_HUB_RELOCATION_ITEMS.map(item => (
                      <div key={item.id} className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor={`money-hub-reloc-${city.id}-${item.id}`}>{item.label}</Label>
                          <Badge variant="outline">{item.kind === 'deposit' ? 'Refundable deposit' : 'Consumed expense'}</Badge>
                        </div>
                        <Input
                          id={`money-hub-reloc-${city.id}-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          value={relocation[city.id]?.[item.id] ?? ''}
                          placeholder="0 if none"
                          autoComplete="off"
                          onChange={event => {
                            const nextValue = event.target.value;
                            setRelocation(previous => ({ ...previous, [city.id]: { ...previous[city.id], [item.id]: nextValue } }));
                          }}
                        />
                      </div>
                    ))}
                    {(relocationResult.totalUpfrontCash !== null) && (
                    <dl className="space-y-2 border-t border-border pt-4 text-sm">
                      {relocationResult.depositsTiedUp !== null && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">Refundable deposits tied up</dt>
                          <dd className="tabular-nums">{money(relocationResult.depositsTiedUp, city.currency)}</dd>
                        </div>
                      )}
                      {relocationResult.consumedExpenses !== null && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">Consumed moving expenses</dt>
                          <dd className="tabular-nums">{money(relocationResult.consumedExpenses, city.currency)}</dd>
                        </div>
                      )}
                      {relocationResult.totalUpfrontCash !== null && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">Total upfront cash needed</dt>
                          <dd className="font-semibold tabular-nums">{money(relocationResult.totalUpfrontCash, city.currency)}</dd>
                        </div>
                      )}
                      {relocationResult.monthsOfSurplusToRecoverConsumed !== null && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">Months of surplus to recover consumed costs</dt>
                          <dd className="tabular-nums">{formatMonths(relocationResult.monthsOfSurplusToRecoverConsumed)}</dd>
                        </div>
                      )}
                      {!isBaseline && relocationResult.monthsOfGainToRecoverConsumed !== null && (
                        <div className="flex items-baseline justify-between gap-3">
                          <dt className="text-muted-foreground">Months of surplus gain vs {baselineShown.name} to recover consumed costs</dt>
                          <dd className="tabular-nums">{formatMonths(relocationResult.monthsOfGainToRecoverConsumed)}</dd>
                        </div>
                      )}
                    </dl>
                    )}
                </div>
              );
            })}
          </div>
        </Fold>
        {moves.some(move => move.result.invalid) && (
          <p role="alert" className="text-sm text-destructive">
            Enter valid relocation amounts of zero or more.
          </p>
        )}
        <Button variant="ghost" className="min-h-11" onClick={resetToDefaults}>Reset to defaults</Button>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-6">
        {shown.map(city => {
          const isBaseline = city.id === baseline;
          const difference = compareMoneyHubCity(city.result, city.currency, baselineShown.result, baselineShown.currency, displayCurrency, fx);
          const commonSurplus = convertMoneyHubAmount(city.result.monthlySurplus, city.currency, displayCurrency, fx);
          const equivalent = isBaseline ? null : equivalentFor(city);
          const targetSurplusInCityCurrency = isBaseline
            ? null
            : convertMoneyHubAmount(baselineShown.result.monthlySurplus, baselineShown.currency, city.currency, fx);
          const housingSensitivity = calculateMoneyHubHousingSensitivity(city.result, city.budget, targetSurplusInCityCurrency);
          const manualInput = !city.calculated;
          const costsEntered = MONEY_HUB_COSTS.filter(cost => city.budget[cost.id] !== null).length;
          return (
            <Card key={city.id}>
              <CardHeader>
                <CardTitle className="text-lg">{city.name}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {city.jurisdiction.name === city.jurisdiction.countryName ? city.jurisdiction.countryName : `${city.jurisdiction.name}, ${city.jurisdiction.countryName}`} · {city.currency}
                </p>
                <p className="text-xs text-muted-foreground">{isBaseline ? 'Baseline' : `Compared with ${baselineShown.name}`}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                {city.gross !== null && Number.isFinite(city.gross) && <p className="text-sm text-muted-foreground">Annual local gross: {money(city.gross, city.currency)}</p>}
                {city.jurisdiction.payroll === 'calculated' && (
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor={`money-hub-own-net-${city.id}`} className="text-sm font-normal">Use my own net figure instead</Label>
                    <Switch id={`money-hub-own-net-${city.id}`} checked={ownNet[city.id] ?? false} onCheckedChange={checked => setOwnNet(previous => ({ ...previous, [city.id]: checked }))} />
                  </div>
                )}
                {city.unsupported && (
                  <p className="text-sm text-muted-foreground" role="status">
                    {city.unsupported} Enter net pay instead.
                  </p>
                )}
                {manualInput && (
                  <div className="space-y-2">
                    {city.jurisdiction.payroll === 'user-supplied' && <p className="text-sm font-medium">Pay is not calculated here yet: enter the net pay</p>}
                    <Label htmlFor={`money-hub-net-${city.id}`}>Monthly net pay ({city.currency})</Label>
                    <Input
                      id={`money-hub-net-${city.id}`}
                      type="text"
                      inputMode="decimal"
                      value={city.rawNet}
                      disabled={!city.validGross}
                      onChange={event => { const next = event.target.value; setManualNet(previous => ({ ...previous, [city.id]: { gross: city.grossKey, raw: next } })); }}
                      autoComplete="off"
                    />
                    <p className="text-xs text-muted-foreground">
                      Monthly net after all deductions ({city.jurisdiction.taxPeriod}). Changing the gross clears it.{' '}
                      Official starting point:{' '}
                      {city.jurisdiction.references.map((reference, index) => (
                        <span key={reference.url}>
                          {index > 0 && ', '}
                          <a className="underline underline-offset-4" href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a>
                        </span>
                      ))}.
                    </p>
                  </div>
                )}
                {city.gross !== null && !city.validGross && <p role="alert" className="text-sm text-destructive">Enter a valid annual gross amount of zero or more.</p>}
                {city.result.invalid && <p role="alert" className="text-sm text-destructive">Enter valid amounts of zero or more, with percentages in range.</p>}
                <dl className="space-y-4 text-sm">
                  {city.result.monthlyTakeHome !== null && <div><dt className="text-muted-foreground">Monthly take-home {city.calculated ? '(calculated)' : '(your figure)'}</dt><dd className="text-lg font-bold tabular-nums">{money(city.result.monthlyTakeHome, city.currency)}</dd></div>}
                  {city.result.monthlyDeductions && (
                    <div>
                      <dt className="text-muted-foreground">Monthly deductions</dt>
                      <dd>
                        <ul className="space-y-1 pt-1">
                          {city.result.monthlyDeductions.map(line => (
                            <li key={line.id} className="flex items-baseline justify-between gap-3">
                              <span>{line.label}</span>
                              <span className="tabular-nums">{money(line.amount, city.currency)}</span>
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                  )}
                  {city.result.monthlyCosts !== null && <div><dt className="text-muted-foreground">Monthly basket total</dt><dd className="tabular-nums">{money(city.result.monthlyCosts, city.currency)}</dd></div>}
                  {city.result.housingShareOfTakeHome !== null && <div><dt className="text-muted-foreground">Housing share of take-home</dt><dd className="tabular-nums">{formatPercent(city.result.housingShareOfTakeHome)}</dd></div>}
                  {city.result.largestCost && (
                    <div>
                      <dt className="text-muted-foreground">Largest monthly cost</dt>
                      <dd className="tabular-nums">
                        {costLabel(city.result.largestCost.id, city.jurisdiction)} ({money(city.result.largestCost.amount, city.currency)})
                      </dd>
                    </div>
                  )}
                  {city.result.monthlySurplus !== null && <div><dt className="text-muted-foreground">Monthly surplus / deficit</dt><dd className={cn('text-lg font-bold tabular-nums', city.result.monthlySurplus < 0 && 'text-destructive')}>{money(city.result.monthlySurplus, city.currency)}</dd></div>}
                  {city.currency !== displayCurrency && commonSurplus !== null && (
                    <div><dt className="text-muted-foreground">Monthly surplus in {displayCurrency}</dt><dd className="tabular-nums">{money(commonSurplus, displayCurrency)}</dd></div>
                  )}
                  {!isBaseline && (
                    <>
                      {difference !== null && <div><dt className="text-muted-foreground">Surplus difference vs {baselineShown.name} ({displayCurrency})</dt><dd className="tabular-nums">{money(difference, displayCurrency)}</dd></div>}
                      {equivalent !== null && !['not-calculated', 'unsupported'].includes(equivalent.status) && <div><dt className="text-muted-foreground">Gross needed to match {baselineShown.name}&apos;s surplus</dt><dd className="font-semibold tabular-nums">{formatEquivalentSalary(equivalent, city)}</dd></div>}
                    </>
                  )}
                  {housingSensitivity && (
                    <>
                      <div>
                        <dt className="text-muted-foreground">Break-even monthly housing</dt>
                        <dd className="tabular-nums">
                          {housingSensitivity.breakEvenHousing === null
                            ? 'Non-housing costs exceed take-home'
                            : money(housingSensitivity.breakEvenHousing, city.currency)}
                        </dd>
                      </div>
                      {!isBaseline && targetSurplusInCityCurrency !== null && (
                        <div>
                          <dt className="text-muted-foreground">Housing to match {baselineShown.name}&apos;s surplus</dt>
                          <dd className="tabular-nums">
                            {housingSensitivity.housingToMatchBaselineSurplus === null
                              ? 'Requires negative housing'
                              : money(housingSensitivity.housingToMatchBaselineSurplus, city.currency)}
                          </dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
                {city.result.monthlyTakeHome === null && !city.result.invalid && !city.unsupported && (
                  <p className="text-xs text-muted-foreground">
                    {city.gross === null && mode === 'converted' && city.currency !== salaryCurrency && !fxReady
                      ? `Converting the salary into ${city.currency} needs a dated rate above.`
                      : manualInput ? 'Enter a valid gross and its monthly net pay.' : 'Enter a valid gross salary.'}
                  </p>
                )}
                {city.result.missingCosts.length > 0 && <p className="text-xs text-muted-foreground">Complete every monthly cost; enter 0 where none applies.</p>}
                {housingSensitivity && (
                  <Fold title="Housing sensitivity" line="-20% to +20%" {...fold(`housing-${city.id}`)} className="border-t border-border pt-2">
                    <ul className="space-y-2 text-xs">
                      {housingSensitivity.points.map(point => (
                        <li key={point.delta} className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium">
                            {formatDeltaLabel(point.delta)} ({money(point.housingCost, city.currency)})
                          </span>
                          <span className={cn('tabular-nums', point.monthlySurplus < 0 && 'text-destructive')}>
                            Surplus {money(point.monthlySurplus, city.currency)} · {formatPercent(point.housingShareOfTakeHome)} of take-home
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Fold>
                )}
                <Fold
                  title={`Monthly costs (${city.currency})`}
                  line={city.result.monthlyCosts !== null ? money(city.result.monthlyCosts, city.currency) : costsEntered === 0 ? 'None entered' : `${costsEntered} of ${MONEY_HUB_COSTS.length} entered`}
                  {...fold(`costs-${city.id}`)}
                  className="border-t border-border pt-2"
                >
                    {MONEY_HUB_COSTS.map(cost => {
                      const rawVal = costs[city.id]?.[cost.id] ?? '';
                      return (
                        <div key={cost.id} className="space-y-2">
                          <Label htmlFor={`money-hub-${city.id}-${cost.id}`}>{costLabel(cost.id, city.jurisdiction)}</Label>
                          <Input
                            id={`money-hub-${city.id}-${cost.id}`}
                            type="text"
                            inputMode="decimal"
                            value={rawVal}
                            placeholder="Required; 0 if none"
                            autoComplete="off"
                            onChange={event => {
                              const nextValue = event.target.value;
                              setCosts(previous => ({ ...previous, [city.id]: { ...previous[city.id], [cost.id]: nextValue } }));
                            }}
                          />
                          {cost.id === 'healthcare' && <p className="text-xs text-muted-foreground">{city.jurisdiction.healthcareNote}</p>}
                        </div>
                      );
                    })}
                </Fold>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <section className="space-y-4 border-t border-border pt-4 text-sm" aria-label="Payroll coverage">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="font-sans text-lg font-semibold">How take-home is worked out</h3>
          <InfoTip title="How take-home is worked out">
            {shownJurisdictions.map(jurisdiction => {
              const scope = jurisdiction.id in MONEY_HUB_PAYROLL_SCOPES
                ? MONEY_HUB_PAYROLL_SCOPES[jurisdiction.id as keyof typeof MONEY_HUB_PAYROLL_SCOPES]
                : null;
              return (
                <p key={jurisdiction.id}>
                  <span className="font-medium">{jurisdiction.name === jurisdiction.countryName ? jurisdiction.name : `${jurisdiction.name}, ${jurisdiction.countryName}`}</span>
                  {' '}· {jurisdiction.taxPeriod}:{' '}
                  {scope
                    ? `${scope.rules}, calculated locally. Covers ${scope.covers.charAt(0).toLowerCase()}${scope.covers.slice(1)} Not modelled: ${scope.excludes.charAt(0).toLowerCase()}${scope.excludes.slice(1)}`
                    : 'not calculated here yet. Net pay is your own figure and is not verified.'}
                  {' '}Official reference:{' '}
                  {jurisdiction.references.map((reference, index) => (
                    <span key={reference.url}>
                      {index > 0 && ', '}
                      <a className="underline underline-offset-4" href={reference.url} target="_blank" rel="noreferrer">{reference.label}</a>
                    </span>
                  ))}.
                </p>
              );
            })}
          </InfoTip>
        </div>
        <details className="rounded-2xl bg-card p-4 sm:p-6 shadow-card">
          <summary className="min-h-11 cursor-pointer content-center font-medium">Coverage: {MONEY_HUB_CITIES.length} cities in {countryCount} countries</summary>
          <ul className="space-y-2 pt-4">
            {MONEY_HUB_JURISDICTIONS.map(jurisdiction => (
              <li key={jurisdiction.id} className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {jurisdiction.name === jurisdiction.countryName ? jurisdiction.name : `${jurisdiction.name}, ${jurisdiction.countryName}`}
                </span>
                {' '}· {MONEY_HUB_CITIES.filter(city => city.jurisdiction === jurisdiction.id).map(city => city.name).join(', ')}
                {' '}· {jurisdiction.currency} · {jurisdiction.taxPeriod} · {jurisdiction.payroll === 'calculated' ? 'pay calculated' : 'net pay entered by you'}
              </li>
            ))}
          </ul>
        </details>
      </section>

      <section className="space-y-4 border-t border-border pt-4" aria-label="Benefits, services and protections">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="font-sans text-lg font-semibold">Benefits, services and protections</h3>
          <InfoTip title="Benefits, services and protections">
            <p>Non-cash entitlements and unassessed benefits never add cash to take-home or surplus.</p>
          </InfoTip>
        </div>
        {shownJurisdictions.map(jurisdiction => {
          const provisions = moneyHubProvisionsFor(jurisdiction.id);
          if (provisions.length === 0) {
            return (
              <p key={jurisdiction.id} className="text-sm text-muted-foreground">
                {jurisdiction.name}: not assessed yet.
              </p>
            );
          }
          return (
            <div key={jurisdiction.id} className="space-y-4">
              <h4 className="text-sm font-medium">{jurisdiction.name}</h4>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
                {MONEY_HUB_PROVISION_KINDS.map(group => (
                  <Card key={group.id}>
                    <CardHeader>
                      <CardTitle className="text-sm">{group.label}</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      {provisions.filter(provision => provision.kind === group.id).map(provision => (
                        <div key={provision.id} className="space-y-2 border-t border-border pt-4 first:border-t-0 first:pt-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h5 className="font-medium text-foreground">{provision.title}</h5>
                            <Badge variant="outline">{MONEY_HUB_ELIGIBILITY_LABELS[provision.eligibilityState]}</Badge>
                          </div>
                          <dl className="space-y-2 break-words text-xs text-muted-foreground">
                            <div><dt className="font-medium text-foreground">Statutory baseline</dt><dd>{provision.statutoryEntitlement}</dd></div>
                            <div><dt className="font-medium text-foreground">Employer package</dt><dd>{provision.employerPackageNote}</dd></div>
                            <div><dt className="font-medium text-foreground">Charges and limits</dt><dd>{provision.separateChargesAndLimits}</dd></div>
                            <div><dt className="font-medium text-foreground">Across {jurisdiction.name}</dt><dd>{provision.cityComparisonNote}</dd></div>
                          </dl>
                          <p className="text-xs text-muted-foreground">
                            Source:{' '}
                            <a className="underline underline-offset-4" href={provision.sourceUrl} target="_blank" rel="noreferrer">{provision.sourceLabel}</a>{' '}
                            (reviewed {provision.reviewedDate}).
                          </p>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <section className="flex items-center gap-2 border-t border-border pt-4" aria-label="Assumptions and sources">
        <h3 className="font-medium text-foreground">Assumptions and sources</h3>
        <InfoTip title="Assumptions and sources">
          <ul className="list-disc space-y-1 pl-4">
            <li>One adult, employed for the full tax period, with no other income and no cash benefits. Figures are annual estimates divided by 12, not a payslip; German income tax is the annual assessment.</li>
            <li>The gross needed to match the baseline is solved only where pay is calculated: between 0 and {MONEY_HUB_MAX_EQUIVALENT_SALARY.toLocaleString('en-GB')} in the destination&apos;s currency, converted at your rates and verified within {MONEY_HUB_EQUIVALENT_SALARY_TOLERANCE} a month.</li>
            <li>Use comparable homes and the same lifestyle in each city. Blank costs are unknown; enter 0 where none applies. Break-even housing and the ±10% / ±20% sensitivity hold non-housing costs constant.</li>
            <li>Refundable deposits tie up cash; consumed expenses are one-off moving costs. Recovery months divide only consumed expenses by positive monthly surplus or surplus gain.</li>
            <li>Nothing you enter is saved or sent anywhere; inputs clear when you leave the page.</li>
          </ul>
        </InfoTip>
      </section>
    </div>
  );
}
