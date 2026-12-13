/**
 * Jobs, as the payslips tell them, tied to the roles on the About page.
 *
 * Every figure comes from `summarizeEmployment` and friends over payslip
 * rows. The About page's experience and education entries only label what
 * the payslips already show -- role titles and their dates, the client
 * behind a contracting payroll, a degree running through a gap -- and are
 * never a source of pay. Where the two disagree (pay moved but no new role
 * starts then), the job says so and points at the About page.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, GraduationCap } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Payslip } from '@/lib/finance/payslip';
import {
  findEmploymentGaps,
  jobPackage,
  linkRolesToPay,
  monthRangesOverlap,
  parseResumeMonth,
  summarizeEmployment,
  type EmploymentRecord,
  type RoleSpan,
} from '@/lib/finance/employment-history';
import { formatIsoMonthYear } from '@/lib/finance/account-spend';
import { toISODate } from '@/lib/finance/dates';
import type { Education, Experience } from '@/hooks/useResume';
import { formatGBP, formatWholeGBP } from '@/features/finance/utils/calculations';
import { employerLogo, matchEmployerOrg } from '../employer-logo';

type Org = { name: string; aliases?: readonly string[]; logoUrl?: string | null };

/** The About page, opened on the CV. */
const EXPERIENCE_HREF = '/?view=experience';

const monthLabel = (month: string) => formatIsoMonthYear(`${month}-01`);
const dayLabel = (iso: string) => `${Number(iso.slice(8, 10))} ${formatIsoMonthYear(iso)}`;
const spanLabel = (from: string, to: string) => (from === to ? monthLabel(from) : `${monthLabel(from)} – ${monthLabel(to)}`);
const percent = (value: number) => `${Number(value.toFixed(2))}%`;
const normalize = (employer: string | undefined) => (employer ?? '').trim().toLowerCase();

export interface CareerJob {
  record: EmploymentRecord;
  /** About-page roles at this employer, newest first. */
  roles: Experience[];
  /** The payroll name, when it matched a role only through the role's aliases (an agency). */
  via: string | null;
}
export interface CareerGap {
  from: string;
  to: string;
  study: Education[];
  /** About-page roles in the gap with no payslips behind them. */
  roles: Experience[];
}

/** Jobs keyed by normalised employer, and the gaps between them. */
export function useCareer(payslips: readonly Payslip[], experience: readonly Experience[], education: readonly Education[]) {
  return useMemo(() => {
    const today = toISODate(new Date());
    const thisMonth = today.slice(0, 7);
    const records = summarizeEmployment(payslips, today);
    const matched = new Set<string>();
    const jobs = new Map<string, CareerJob>();
    for (const record of records) {
      // One role at a time, so every role at the company is found, not only the best.
      const roles = experience
        .filter(role => matchEmployerOrg(record.employer, [{ name: role.company, aliases: role.aliases }]))
        .sort((a, b) => (parseResumeMonth(b.start_date) ?? '').localeCompare(parseResumeMonth(a.start_date) ?? ''));
      roles.forEach(role => matched.add(role.id));
      // "Acme Robotics UK Ltd" still matches "Acme Robotics" by name; only an alias match means a different payroll.
      const viaAlias = roles.length > 0 && !roles.some(role => matchEmployerOrg(record.employer, [{ name: role.company }]));
      jobs.set(normalize(record.employer), { record, roles, via: viaAlias ? record.employer : null });
    }
    const rangeOf = (start: string, end: string) => {
      const from = parseResumeMonth(start);
      const to = parseResumeMonth(end);
      return from && from !== 'present' && to ? { from, to } : null;
    };
    const gaps: CareerGap[] = findEmploymentGaps(records).map(gap => ({
      ...gap,
      study: education.filter(course => {
        const range = rangeOf(course.start_date, course.end_date);
        return range !== null && monthRangesOverlap(gap, range, thisMonth);
      }),
      roles: experience.filter(role => {
        const range = rangeOf(role.start_date, role.end_date);
        return !matched.has(role.id) && range !== null && monthRangesOverlap(gap, range, thisMonth);
      }),
    }));
    return { gaps, thisMonth, jobFor: (employer: string) => jobs.get(normalize(employer)) ?? null };
  }, [payslips, experience, education]);
}

export function CareerGapRow({ gap }: { gap: CareerGap }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-dashed border-border/50 px-4 py-3 text-sm">
      <GraduationCap className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <div className="font-medium text-foreground">
          {spanLabel(gap.from, gap.to)}
          <span className="font-normal text-muted-foreground"> · no payslips</span>
        </div>
        {gap.study.map(course => (
          <div key={course.id} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {course.degree}, {course.school}
          </div>
        ))}
        {gap.roles.map(role => (
          <div key={role.id} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {role.company} · {[role.title, role.employment_type].filter(Boolean).join(' · ')} · no payslips added
          </div>
        ))}
      </div>
    </div>
  );
}

export function JobDialog({
  job,
  orgs,
  thisMonth,
  salarySacrifice,
  benefitsAnnual,
  onOpenChange,
}: {
  job: CareerJob | null;
  orgs: readonly Org[];
  thisMonth: string;
  /** The pension setting, which describes the current job only. */
  salarySacrifice: boolean;
  /** Benefits in the package settings, which describe the current job only. */
  benefitsAnnual: number;
  onOpenChange: (open: boolean) => void;
}) {
  // Keep the last job on screen while the dialog animates closed.
  const [shown, setShown] = useState(job);
  if (job !== null && job !== shown) setShown(job);
  return (
    <Dialog open={job !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto border border-border/40 bg-card p-6 sm:rounded-lg">
        {shown && <JobDetail job={shown} orgs={orgs} thisMonth={thisMonth} salarySacrifice={salarySacrifice} benefitsAnnual={benefitsAnnual} />}
      </DialogContent>
    </Dialog>
  );
}

function PayRun({ run }: { run: { from: string; to: string; monthlyBase: number } }) {
  return (
    <li className="text-xs text-muted-foreground">
      <span className="font-mono font-semibold tabular-nums text-foreground">{formatWholeGBP(run.monthlyBase * 12)}</span> a year
      <span> · {spanLabel(run.from, run.to)}</span>
    </li>
  );
}

function JobDetail({ job, orgs, thisMonth, salarySacrifice, benefitsAnnual }: {
  job: CareerJob;
  orgs: readonly Org[];
  thisMonth: string;
  salarySacrifice: boolean;
  benefitsAnnual: number;
}) {
  const { record, roles, via } = job;
  const lead = roles[0] ?? null;
  const name = lead?.company ?? record.employer;
  const logo = employerLogo(record.employer, orgs);
  const from = record.startDate ? dayLabel(record.startDate) : monthLabel(record.firstPayDate.slice(0, 7));
  const to = record.isCurrent
    ? 'present'
    : record.endDate ? dayLabel(record.endDate) : monthLabel(record.lastPayDate.slice(0, 7));

  const spans: RoleSpan[] = roles.flatMap(role => {
    const start = parseResumeMonth(role.start_date);
    const end = parseResumeMonth(role.end_date);
    return start && start !== 'present' && end ? [{ id: role.id, title: role.title, from: start, to: end }] : [];
  });
  const { linked, unlinkedPay, prompts } = linkRolesToPay(record, spans, thisMonth);
  const typeById = new Map(roles.map(role => [role.id, role.employment_type]));
  const pkg = jobPackage(record, {
    salarySacrifice: record.isCurrent && salarySacrifice,
    benefitsAnnual: record.isCurrent ? benefitsAnnual : 0,
  });
  const recurring = record.payItems.filter(item => item.count > 1);
  const oneOff = record.payItems.filter(item => item.count === 1);
  const facts = [
    record.monthlySalary !== null && ['Monthly base', formatGBP(record.monthlySalary)],
    record.pensionEmployeePercent !== null && ['Your pension', percent(record.pensionEmployeePercent)],
    pkg?.employerPensionPercent != null && ['Employer pension', `${percent(pkg.employerPensionPercent)}${pkg.sacrificedMonthly !== null ? ' of their own' : ''}`],
    ['Earned', formatGBP(record.totals.gross)],
    ['Take-home', formatGBP(record.totals.net)],
  ].filter((fact): fact is [string, string] => Array.isArray(fact));

  return (
    <div className="space-y-5">
      <DialogHeader>
        <div className="flex min-w-0 items-start gap-3">
          {logo && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white p-2 ring-1 ring-black/10">
              <img src={logo} alt="" className="h-full w-full object-contain" />
            </div>
          )}
          <div className="min-w-0 text-left">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-base font-semibold text-foreground">
              <span className="[overflow-wrap:anywhere]">{name}</span>
              {record.isCurrent && (
                <span className="rounded-full border border-positive/30 bg-positive/10 px-2 py-1 text-xs font-normal text-positive">Current</span>
              )}
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {[lead?.employment_type, via && `paid via ${via}`, `${from} – ${to}`, `${record.payslipCount} payslip${record.payslipCount === 1 ? '' : 's'}`]
                .filter(Boolean)
                .join(' · ')}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      {prompts.length > 0 && (
        <ul className="space-y-2">
          {prompts.map(prompt => (
            <li
              key={prompt.kind === 'no-role' ? 'no-role' : prompt.month}
              className="rounded-lg border border-chart-4/30 bg-chart-4/5 px-3 py-2 text-xs text-foreground"
            >
              {prompt.kind === 'no-role' ? (
                <>{name} is not on your About page yet, so this job has no role title.</>
              ) : (
                <>
                  Pay {prompt.to > prompt.from ? 'rose' : 'fell'} {Math.abs(prompt.changePercent)}% in {monthLabel(prompt.month)},{' '}
                  <span className="font-mono tabular-nums">{formatGBP(prompt.from)}</span> to{' '}
                  <span className="font-mono tabular-nums">{formatGBP(prompt.to)}</span> a month
                  {prompt.tentative ? ' (one payslip so far)' : ''}. No role on your About page starts then. A promotion?
                </>
              )}{' '}
              <Link to={EXPERIENCE_HREF} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {prompt.kind === 'no-role' ? 'Add it' : 'Update roles'} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(linked.length > 0 || unlinkedPay.length > 0) && (
        <section aria-labelledby="job-progression-heading" className="space-y-3">
          <h3 id="job-progression-heading" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Progression</h3>
          <ol className="ml-1 space-y-4 border-l border-border/60 pl-4">
            {linked.map(({ role, pay }) => (
              <li key={role.id} className="relative">
                <span className="absolute -left-4 top-1 h-2 w-2 -translate-x-1/2 rounded-full bg-primary" aria-hidden="true" />
                <div className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{role.title}</div>
                <div className="text-xs text-muted-foreground">
                  {[typeById.get(role.id), `${monthLabel(role.from)} – ${role.to === 'present' ? 'present' : monthLabel(role.to)}`].filter(Boolean).join(' · ')}
                </div>
                {pay.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {pay.map(run => <PayRun key={run.from} run={run} />)}
                  </ul>
                ) : (
                  <div className="mt-1 text-xs text-muted-foreground">No payslips in these months</div>
                )}
              </li>
            ))}
            {unlinkedPay.length > 0 && (
              <li className="relative">
                <span className="absolute -left-4 top-1 h-2 w-2 -translate-x-1/2 rounded-full bg-muted-foreground/50" aria-hidden="true" />
                <div className="text-sm font-semibold text-foreground">{linked.length > 0 ? 'Outside your About roles' : 'Pay'}</div>
                <ul className="mt-2 space-y-1">
                  {unlinkedPay.map(run => <PayRun key={run.from} run={run} />)}
                </ul>
              </li>
            )}
          </ol>
        </section>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>

      {pkg && (pkg.employerPensionAnnual > 0 || pkg.benefitsAnnual > 0) && (
        <section aria-labelledby="job-package-heading" className="space-y-2 rounded-lg border border-border/40 bg-muted/20 p-3 text-xs">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id="job-package-heading" className="font-semibold uppercase tracking-wider text-muted-foreground">Package</h3>
            <span className="font-mono text-sm font-semibold tabular-nums text-foreground">{formatWholeGBP(pkg.total)} a year</span>
          </div>
          <dl className="space-y-1 text-muted-foreground">
            <div className="flex justify-between gap-3"><dt>Salary</dt><dd className="font-mono tabular-nums">{formatGBP(pkg.salary)}</dd></div>
            {pkg.employerPensionAnnual > 0 && (
              <div className="flex justify-between gap-3">
                <dt>Employer pension{pkg.sacrificedMonthly !== null ? ', their own' : ''}</dt>
                <dd className="font-mono tabular-nums">{formatGBP(pkg.employerPensionAnnual)}</dd>
              </div>
            )}
            {pkg.benefitsAnnual > 0 && (
              <div className="flex justify-between gap-3"><dt>Benefits</dt><dd className="font-mono tabular-nums">{formatGBP(pkg.benefitsAnnual)}</dd></div>
            )}
          </dl>
          {pkg.sacrificedMonthly !== null && (
            <p className="text-muted-foreground">
              The payslip&apos;s employer pension also carries the{' '}
              <span className="font-mono tabular-nums">{formatGBP(pkg.sacrificedMonthly)}</span> a month you sacrifice, which is already in your salary.
            </p>
          )}
        </section>
      )}

      {(recurring.length > 0 || oneOff.length > 0 || record.extras.length > 0 || record.pensionStartDate) && (
        <ul className="space-y-1 border-t border-border/40 pt-3 text-xs text-muted-foreground">
          {record.pensionStartDate && record.pensionStartDate > record.firstPayDate && (
            <li>Pension contributions from {dayLabel(record.pensionStartDate)}</li>
          )}
          {recurring.map(item => (
            <li key={item.label} className="[overflow-wrap:anywhere]">
              {item.label}: <span className="font-mono tabular-nums text-foreground">{formatGBP(item.typical)}</span> on {item.count} payslips
            </li>
          ))}
          {oneOff.map(item => (
            <li key={item.label} className="[overflow-wrap:anywhere]">
              {item.label}: <span className="font-mono tabular-nums text-foreground">{formatGBP(item.total)}</span> once
            </li>
          ))}
          {record.extras.length > 0 && (
            <li className="[overflow-wrap:anywhere]">
              Paid above base:{' '}
              {record.extras.map((extra, index) => (
                <span key={extra.payDate}>
                  {index > 0 && ', '}
                  <span className="font-mono tabular-nums text-foreground">{formatGBP(extra.amount)}</span> in {monthLabel(extra.payDate.slice(0, 7))}
                </span>
              ))}
            </li>
          )}
        </ul>
      )}

      <Link
        to={EXPERIENCE_HREF}
        className="inline-flex min-h-8 items-center gap-1 rounded-md text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-11"
      >
        Open Experience &amp; CV <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </div>
  );
}
