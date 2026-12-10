/**
 * Employment history, read off the payslips rather than typed in.
 *
 * One record per employer: when the job started and ended, what it paid, what
 * the employer put into the pension, and the recurring extras. Everything is
 * inferred from captured figures by fixed rules, so the same payslips always
 * give the same history. Where a figure cannot be established it is `null`
 * rather than a guess, and a payslip with no captured figures (gross <= 0) is
 * counted but never feeds a salary, a pension rate or a date.
 *
 * Pure, like the rest of this directory. No clock (`asOf` is passed in), no
 * Supabase, no React.
 */

import { formatPayslipLineLabel, sumPayslips, type Payslip, type PayslipLine, type PayslipTotals } from './payslip';

export interface EmploymentPayItem {
  label: string;
  kind: PayslipLine['kind'];
  count: number;
  total: number;
  typical: number;
}

export interface EmploymentExtra {
  payDate: string;
  amount: number;
}

export interface EmploymentRecord {
  /** The newest payslip's spelling, trimmed; blank becomes 'Unattributed'. */
  employer: string;
  payslipCount: number;
  firstPayDate: string;
  lastPayDate: string;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  monthlySalary: number | null;
  annualSalary: number | null;
  pensionEmployeePercent: number | null;
  pensionEmployerPercent: number | null;
  pensionEmployerAnnual: number | null;
  /** The modal employee pension per payslip, as printed. */
  pensionEmployeeMonthly: number | null;
  pensionStartDate: string | null;
  annualPackage: number | null;
  payItems: EmploymentPayItem[];
  extras: EmploymentExtra[];
  totals: PayslipTotals;
  /** Runs of steady base pay, oldest first; part-month end payslips excluded. */
  payHistory: EmploymentPayRun[];
  /** One per boundary between consecutive runs, oldest first. */
  payChanges: EmploymentPayChange[];
}

export interface EmploymentPayRun { from: string; to: string; monthlyBase: number; payslips: number }
export interface EmploymentPayChange { month: string; from: number; to: number; changePercent: number; tentative: boolean }

/** Inclusive `YYYY-MM` months. */
export interface EmploymentGap {
  from: string;
  to: string;
}

const normalizeEmployer = (employer?: string): string => (employer ?? '').trim().toLowerCase();
const pence = (n: number): number => Math.round(n * 100);
const fromPence = (p: number): number => p / 100;

const BASE_LABEL = /\b(base|basic)\b|salary/i;
const STATUTORY_LABEL = [
  /pension/i,
  /income tax|\bpaye\b|^tax$/i,
  /national insurance|^ni$/i,
  /student loan|postgrad/i,
];
const PRESENT_WITHIN_DAYS = 45;
// Payslips arrive before payday, so a pay date this far ahead still counts as present.
const PRESENT_AHEAD_DAYS = 31;

// --- calendar helpers (UTC, so the machine's timezone never moves a day) ---

const pad = (n: number): string => String(n).padStart(2, '0');
const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isWeekday = (y: number, m: number, d: number): boolean => {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow !== 0 && dow !== 6;
};
const weekdaysInMonth = (y: number, m: number): number => {
  let n = 0;
  for (let d = 1; d <= daysInMonth(y, m); d += 1) if (isWeekday(y, m, d)) n += 1;
  return n;
};
const dayNumber = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const addMonths = (month: string, delta: number): string => {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
};

// --- statistics ---

interface Sample { value: number; date: string }

/** Most frequent value (in pence); a tie goes to the one on the newest payslip. */
const modal = (samples: readonly Sample[]): { value: number; count: number } | null => {
  const groups = new Map<number, { count: number; latest: string }>();
  for (const s of samples) {
    const key = pence(s.value);
    const g = groups.get(key);
    if (!g) groups.set(key, { count: 1, latest: s.date });
    else {
      g.count += 1;
      if (s.date > g.latest) g.latest = s.date;
    }
  }
  let best: { key: number; count: number; latest: string } | null = null;
  for (const [key, g] of groups) {
    if (!best || g.count > best.count || (g.count === best.count && g.latest > best.latest)) {
      best = { key, ...g };
    }
  }
  return best ? { value: fromPence(best.key), count: best.count } : null;
};

/** Share of base pay as a percentage, in integer pence, to 2dp. */
const percentOf = (part: number, base: number): number =>
  Math.round((pence(part) * 10_000) / pence(base)) / 100;

// --- payslip reading ---

const paymentLines = (p: Payslip): PayslipLine[] => (p.lines ?? []).filter(l => l.kind === 'payment');

/** The base-pay line's amount; gross when the slip lists no payments; else null. */
const basePay = (p: Payslip): number | null => {
  const payments = paymentLines(p);
  if (payments.length === 0) return p.gross;
  return payments.find(l => BASE_LABEL.test(l.label))?.amount ?? null;
};

type ProrationMethod = { counted: 'weekday' | 'calendar'; daysFor: (y: number, m: number, monthly: number, annual: number) => { perDay: number; available: number } };

const METHODS: ProrationMethod[] = [
  // a. working days at annual / 260
  { counted: 'weekday', daysFor: (y, m, _mo, annual) => ({ perDay: annual / 260, available: weekdaysInMonth(y, m) }) },
  // b. calendar days at annual / 365
  { counted: 'calendar', daysFor: (y, m, _mo, annual) => ({ perDay: annual / 365, available: daysInMonth(y, m) }) },
];

/**
 * Works out how many days a part-month payslip paid for, trying each
 * proration method in turn and taking the first that lands on a whole number
 * of days. Returns null when none does -- a part payment that is not a clean
 * proration is something else (a bonus, a correction), not a start date.
 *
 * shortcut: the pay period is the calendar month of payDate; payroll periods
 * that straddle months are not modelled. Upgrade when a payslip carries its
 * own period start and end.
 * shortcut: bank holidays are ignored when counting working days.
 */
const impliedDays = (
  base: number, payDate: string, monthly: number,
): { n: number; counted: 'weekday' | 'calendar'; y: number; m: number } | null => {
  const [y, m] = payDate.split('-').map(Number);
  const annual = monthly * 12;
  for (const method of METHODS) {
    const { perDay, available } = method.daysFor(y, m, monthly, annual);
    const raw = base / perDay;
    const n = Math.round(raw);
    if (Math.abs(raw - n) <= 0.02 && n >= 1 && n < available) return { n, counted: method.counted, y, m };
  }
  return null;
};

const startFrom = (base: number, payDate: string, monthly: number): string | null => {
  const hit = impliedDays(base, payDate, monthly);
  if (!hit) return null;
  const { n, counted, y, m } = hit;
  const last = daysInMonth(y, m);
  if (counted === 'calendar') return `${y}-${pad(m)}-${pad(last - n + 1)}`;
  let seen = 0;
  for (let d = last; d >= 1; d -= 1) {
    if (!isWeekday(y, m, d)) continue;
    seen += 1;
    if (seen === n) return `${y}-${pad(m)}-${pad(d)}`;
  }
  return null;
};

const endFrom = (base: number, payDate: string, monthly: number): string | null => {
  const hit = impliedDays(base, payDate, monthly);
  if (!hit) return null;
  const { n, counted, y, m } = hit;
  if (counted === 'calendar') return `${y}-${pad(m)}-${pad(n)}`;
  let seen = 0;
  for (let d = 1; d <= daysInMonth(y, m); d += 1) {
    if (!isWeekday(y, m, d)) continue;
    seen += 1;
    if (seen === n) return `${y}-${pad(m)}-${pad(d)}`;
  }
  return null;
};

const buildPayItems = (slips: readonly Payslip[]): EmploymentPayItem[] => {
  interface Acc { label: string; kind: PayslipLine['kind']; amounts: Sample[]; total: number }
  const groups = new Map<string, Acc>();
  // slips arrive oldest first, so the last write for a key is the newest occurrence.
  for (const p of slips) {
    for (const line of p.lines ?? []) {
      if (line.kind === 'payment' && BASE_LABEL.test(line.label)) continue;
      if (STATUTORY_LABEL.some(re => re.test(line.label))) continue;
      const label = formatPayslipLineLabel(line.label);
      const key = label.trim().toLowerCase();
      const acc = groups.get(key) ?? { label, kind: line.kind, amounts: [], total: 0 };
      acc.label = label;
      acc.kind = line.kind;
      acc.amounts.push({ value: line.amount, date: p.payDate });
      acc.total += pence(line.amount);
      groups.set(key, acc);
    }
  }
  return [...groups.values()]
    .map(a => ({
      label: a.label,
      kind: a.kind,
      count: a.amounts.length,
      total: fromPence(a.total),
      typical: modal(a.amounts)?.value ?? 0,
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total);
};

interface BaseEntry { month: string; base: number }

const buildPayHistory = (entries: readonly BaseEntry[]): { payHistory: EmploymentPayRun[]; payChanges: EmploymentPayChange[] } => {
  const value = (run: BaseEntry[]): number => modal(run.map(e => ({ value: e.base, date: e.month })))?.value ?? 0;
  const close = (a: number, b: number): boolean => Math.abs(pence(a) - pence(b)) <= 100;
  const runs: BaseEntry[][] = [];
  for (const e of entries) {
    const cur = runs[runs.length - 1];
    if (cur && close(e.base, value(cur))) cur.push(e);
    else runs.push([e]);
  }
  // A single payslip between two runs of the same value is a one-off, not a change.
  const stack: BaseEntry[][] = [];
  for (const r of runs) {
    stack.push(r);
    while (stack.length >= 3 && stack[stack.length - 2].length === 1 && close(value(stack[stack.length - 1]), value(stack[stack.length - 3]))) {
      const [a, b, c] = stack.splice(stack.length - 3, 3);
      stack.push([...a, ...b, ...c]);
    }
  }
  const payHistory = stack.map(r => ({ from: r[0].month, to: r[r.length - 1].month, monthlyBase: value(r), payslips: r.length }));
  const payChanges = payHistory.slice(1).map((run, i) => {
    const prev = payHistory[i].monthlyBase;
    return {
      month: run.from,
      from: prev,
      to: run.monthlyBase,
      changePercent: Math.round(((pence(run.monthlyBase) - pence(prev)) / pence(prev)) * 1000) / 10,
      tentative: i === payHistory.length - 2 && run.payslips === 1,
    };
  });
  return { payHistory, payChanges };
};

const summarizeOne = (group: readonly Payslip[], asOf: string, paidElsewhereSince = false): EmploymentRecord => {
  const slips = [...group].sort((a, b) => (a.payDate < b.payDate ? -1 : a.payDate > b.payDate ? 1 : 0));
  const newest = slips[slips.length - 1];
  const employer = (newest.employer ?? '').trim() || 'Unattributed';
  const captured = slips.filter(p => p.gross > 0);
  const firstPayDate = slips[0].payDate;
  const lastPayDate = newest.payDate;

  const bases = captured.flatMap(p => {
    const b = basePay(p);
    return b === null ? [] : [{ p, base: b }];
  });
  const percentMode = (pick: (p: Payslip) => number): number | null => {
    const samples = bases
      .filter(b => pick(b.p) > 0 && b.base > 0)
      .map(b => ({ value: percentOf(pick(b.p), b.base), date: b.p.payDate }));
    return modal(samples)?.value ?? null;
  };
  const employerMonthly = modal(
    captured.filter(p => p.pensionEmployer > 0).map(p => ({ value: p.pensionEmployer, date: p.payDate })),
  );
  const pensionEmployerAnnual = employerMonthly ? fromPence(pence(employerMonthly.value) * 12) : null;
  const employeeMonthly = modal(
    captured.filter(p => p.pensionEmployee > 0).map(p => ({ value: p.pensionEmployee, date: p.payDate })),
  );
  const pensionStartDate = captured.find(p => p.pensionEmployee > 0 || p.pensionEmployer > 0)?.payDate ?? null;

  const sinceLast = dayNumber(asOf) - dayNumber(lastPayDate);
  const pos = bases.filter(b => b.base > 0);
  const monthOf = (b: { p: Payslip }): string => b.p.payDate.slice(0, 7);
  const toEntries = (list: typeof pos): BaseEntry[] => list.map(b => ({ month: monthOf(b), base: b.base }));
  const runAt = (hist: readonly EmploymentPayRun[], month: string) => hist.find(r => r.from <= month && month <= r.to);

  // Runs over every captured based payslip decide which neighbours are full months.
  const all = buildPayHistory(toEntries(pos)).payHistory;
  const isFullMonth = (b: (typeof pos)[number]): boolean => {
    const run = runAt(all, monthOf(b));
    return run !== undefined && Math.abs(pence(b.base) - pence(run.monthlyBase)) <= 100;
  };

  // A part month needs a full-month neighbour to prorate against. A rise that happens to equal a whole number
  // of days (3250 -> 3520.83 at annual/260) can still read as a start; unpaid days on a current job never end it.
  const firstSlip = captured[0];
  const lastSlip = captured[captured.length - 1];
  let startDate: string | null = null;
  let endDate: string | null = null;
  let dropTrailing = false;
  if (pos.length >= 2) {
    const [first, second] = pos;
    if (first.p === firstSlip && first.base < second.base - 0.01 && isFullMonth(second)) {
      startDate = startFrom(first.base, first.p.payDate, second.base);
    }
    const lastB = pos[pos.length - 1];
    const prev = pos[pos.length - 2];
    if (lastB.p === lastSlip && lastB.base < prev.base - 0.01 && isFullMonth(prev)) {
      if (sinceLast > PRESENT_WITHIN_DAYS || paidElsewhereSince) endDate = endFrom(lastB.base, lastB.p.payDate, prev.base);
      else dropTrailing = true; // unpaid days, not a pay cut: keep it out of the pay history
    }
  }

  const { payHistory, payChanges } = buildPayHistory(
    toEntries(pos.filter(b => !(startDate !== null && b.p === firstSlip) && !((endDate !== null || dropTrailing) && b.p === lastSlip))),
  );

  // The job as it is now (or ended): the newest run that is not a single unconfirmed payslip.
  let monthlySalary: number | null = null;
  if (payHistory.some(r => r.payslips >= 2)) {
    const tentative = payHistory.length >= 2 && payHistory[payHistory.length - 1].payslips === 1;
    monthlySalary = payHistory[payHistory.length - (tentative ? 2 : 1)].monthlyBase;
  } else {
    const salaryMode = modal(bases.map(b => ({ value: b.base, date: b.p.payDate })));
    monthlySalary = salaryMode && salaryMode.count >= 2 ? salaryMode.value : null;
  }
  const annualSalary = monthlySalary === null ? null : fromPence(pence(monthlySalary) * 12);

  const isCurrent = endDate === null && !paidElsewhereSince && sinceLast >= -PRESENT_AHEAD_DAYS && sinceLast <= PRESENT_WITHIN_DAYS;

  // Without lines, an extra is gross over the run the payslip belongs to; the payslip that starts a later run is a raise.
  const extras: EmploymentExtra[] = [];
  for (const p of captured) {
    if (paymentLines(p).length > 0) continue;
    const month = p.payDate.slice(0, 7);
    const idx = payHistory.findIndex(r => r.from <= month && month <= r.to);
    if (idx < 0 || (idx > 0 && payHistory[idx].from === month)) continue;
    const extra = pence(p.gross) - pence(payHistory[idx].monthlyBase);
    if (extra > 100) extras.push({ payDate: p.payDate, amount: fromPence(extra) });
  }

  const totals = sumPayslips(slips);
  for (const key of Object.keys(totals) as (keyof PayslipTotals)[]) {
    if (key !== 'count') totals[key] = fromPence(pence(totals[key]));
  }

  return {
    employer,
    payslipCount: slips.length,
    firstPayDate,
    lastPayDate,
    startDate,
    endDate,
    isCurrent,
    monthlySalary,
    annualSalary,
    pensionEmployeePercent: percentMode(p => p.pensionEmployee),
    pensionEmployerPercent: percentMode(p => p.pensionEmployer),
    pensionEmployerAnnual,
    pensionEmployeeMonthly: employeeMonthly?.value ?? null,
    pensionStartDate,
    annualPackage: annualSalary === null ? null : fromPence(pence(annualSalary) + pence(pensionEmployerAnnual ?? 0)),
    payItems: buildPayItems(slips),
    extras,
    totals,
    payHistory,
    payChanges,
  };
};

/** One record per employer, the one most recently paid first. */
export const summarizeEmployment = (payslips: readonly Payslip[], asOf: string): EmploymentRecord[] => {
  const groups = new Map<string, Payslip[]>();
  for (const p of payslips) {
    const key = normalizeEmployer(p.employer);
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  const firsts = [...groups.values()].map(g => g.reduce((m, p) => (p.payDate < m ? p.payDate : m), g[0].payDate));
  return [...groups.values()]
    .map((g, i) => {
      const last = g.reduce((m, p) => (p.payDate > m ? p.payDate : m), g[0].payDate);
      return summarizeOne(g, asOf, firsts.some((f, j) => j !== i && f > last));
    })
    .sort((a, b) => (a.lastPayDate < b.lastPayDate ? 1 : a.lastPayDate > b.lastPayDate ? -1 : 0));
};

/**
 * Months with no employer paying, oldest first. Overlapping jobs are not gaps:
 * the latest last-pay month seen so far is what a new job's first month is
 * compared against.
 */
export const findEmploymentGaps = (records: readonly EmploymentRecord[]): EmploymentGap[] => {
  const sorted = [...records].sort((a, b) => (a.firstPayDate < b.firstPayDate ? -1 : a.firstPayDate > b.firstPayDate ? 1 : 0));
  const gaps: EmploymentGap[] = [];
  let latest: string | null = null;
  for (const r of sorted) {
    const first = r.firstPayDate.slice(0, 7);
    const last = r.lastPayDate.slice(0, 7);
    if (latest !== null && first > addMonths(latest, 1)) {
      gaps.push({ from: addMonths(latest, 1), to: addMonths(first, -1) });
    }
    if (latest === null || last > latest) latest = last;
  }
  return gaps;
};

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** A CV month ('September 2024', 'Sep 2024', '2024-09') as `YYYY-MM`; 'Present' as 'present'. */
export const parseResumeMonth = (label: string | undefined): string | 'present' | null => {
  const text = (label ?? '').trim();
  if (/^(present|current)$/i.test(text)) return 'present';
  const iso = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(text);
  if (iso) {
    const m = Number(iso[2]);
    return m >= 1 && m <= 12 ? `${iso[1]}-${iso[2]}` : null;
  }
  const named = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(text);
  if (named) {
    const word = named[1].toLowerCase();
    const index = MONTH_NAMES.findIndex(name => name.startsWith(word));
    if (index >= 0) return `${named[2]}-${pad(index + 1)}`;
  }
  return null;
};

/** Inclusive `YYYY-MM` overlap; 'present' on the second range means `asOfMonth`. */
export const monthRangesOverlap = (
  a: { from: string; to: string },
  b: { from: string; to: string | 'present' },
  asOfMonth: string,
): boolean => {
  const bTo = b.to === 'present' ? asOfMonth : b.to;
  return a.from <= bTo && b.from <= a.to;
};

// --- role linking ---

export interface RoleSpan { id: string; title: string; from: string; to: string | 'present' }
export interface LinkedPay { from: string; to: string; monthlyBase: number }
export interface LinkedRole { role: RoleSpan; pay: LinkedPay[] }
export type CareerPrompt =
  | { kind: 'pay-change-without-role'; month: string; from: number; to: number; changePercent: number; tentative: boolean }
  | { kind: 'no-role' };

const NOTICEABLE_CHANGE_PERCENT = 3;

/** Attaches pay runs to the roles that cover them, and asks about what no role explains. */
export const linkRolesToPay = (
  record: EmploymentRecord,
  roles: readonly RoleSpan[],
  asOfMonth: string,
): { linked: LinkedRole[]; unlinkedPay: LinkedPay[]; prompts: CareerPrompt[] } => {
  const sorted = [...roles].sort((a, b) => (a.from < b.from ? 1 : a.from > b.from ? -1 : 0));
  const earliest = sorted[sorted.length - 1];
  const linked: LinkedRole[] = sorted.map(role => ({ role, pay: [] }));
  const unlinkedPay: LinkedPay[] = [];
  for (const run of record.payHistory) {
    const pay = { from: run.from, to: run.to, monthlyBase: run.monthlyBase };
    const hits = linked.filter(l => run.from >= l.role.from && run.from <= (l.role.to === 'present' ? asOfMonth : l.role.to));
    if (hits.length > 0) hits.forEach(l => l.pay.push(pay));
    else if (earliest && run.from < earliest.from && monthRangesOverlap(run, earliest, asOfMonth)) {
      linked[linked.length - 1].pay.push(pay);
    } else unlinkedPay.push(pay);
  }
  for (const l of linked) l.pay.reverse();
  unlinkedPay.reverse();

  const prompts: CareerPrompt[] = [];
  if (roles.length === 0 && record.payslipCount >= 1) prompts.push({ kind: 'no-role' });
  for (const c of [...record.payChanges].reverse()) {
    if (Math.abs(c.changePercent) < NOTICEABLE_CHANGE_PERCENT) continue;
    const lo = addMonths(c.month, -1);
    const hi = addMonths(c.month, 1);
    if (roles.some(r => r.from >= lo && r.from <= hi)) continue;
    prompts.push({ kind: 'pay-change-without-role', ...c });
  }
  return { linked, unlinkedPay, prompts };
};

// --- job package ---

export interface JobPackage {
  salary: number;
  employerPensionMonthly: number | null;
  employerPensionPercent: number | null;
  employerPensionAnnual: number;
  sacrificedMonthly: number | null;
  benefitsAnnual: number;
  total: number;
}

/**
 * Salary plus the employer's own pension plus benefits, for one job. Under
 * salary sacrifice the payslip's employer figure includes the employee's
 * sacrificed amount, so that amount is taken back out.
 */
export const jobPackage = (
  record: EmploymentRecord,
  options: { salarySacrifice: boolean; benefitsAnnual?: number },
): JobPackage | null => {
  if (record.annualSalary === null || record.monthlySalary === null) return null;
  const printed = record.pensionEmployerAnnual === null ? null : Math.round(pence(record.pensionEmployerAnnual) / 12);
  const employee = record.pensionEmployeeMonthly === null ? null : pence(record.pensionEmployeeMonthly);
  const sacrifice = options.salarySacrifice && printed !== null && employee !== null && printed >= employee;
  const own = printed === null ? null : sacrifice ? printed - employee : printed;
  const annual = (own ?? 0) * 12;
  const benefits = pence(options.benefitsAnnual ?? 0);
  return {
    salary: record.annualSalary,
    employerPensionMonthly: own === null ? null : fromPence(own),
    employerPensionPercent: own === null ? null : percentOf(fromPence(own), record.monthlySalary),
    employerPensionAnnual: fromPence(annual),
    sacrificedMonthly: sacrifice ? fromPence(employee) : null,
    benefitsAnnual: fromPence(benefits),
    total: fromPence(pence(record.annualSalary) + annual + benefits),
  };
};
