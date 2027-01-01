import { useMemo, useState } from 'react';
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cellGround } from '@/components/ui/chart-cells';
import { InfoTip } from '@/components/ui/info-tip';
import { Switch } from '@/components/ui/switch';
import { toISODate } from '@/lib/finance/dates';
import { netWorthChangeSince, splitNetWorthChange } from '@/lib/finance/history';
import { holdingsMarketValue } from '@/lib/finance/net-worth';
import { computeUkTaxWrappers, missingEmployerPensionNote, reconstructNetWorthHistory, type NetWorthHistoryPoint } from '@/lib/finance/net-worth-history';
import { describeMilestone, netWorthMilestones } from '@/lib/finance/net-worth-milestones';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../FinanceDataContext';
import { BEFORE_FROM, datedPoints, milestoneLabel, monthYear, plural, pounds, spacedMilestones, splitWords } from '../next/accounts/accounts-model';
import { ShareBar } from '../next/links/pieces';
import { CARD, FIGURE, Seg } from '../next/ui';
import { SEG_BOX } from '@/components/shared/segments';
import { formatWholeGBP } from '../utils/calculations';
import { IsaPaidIn } from './IsaPaidIn';

/** How many monthly points each range shows: the month or year before, and now. */
const RANGES = [['1m', '1M', 2], ['1y', '1Y', 13], ['all', 'All', Infinity]] as const;
type Range = (typeof RANGES)[number][0];

/** A month worked back from payments rather than recorded. The running month is today's balances, so it is neither. */
const isEstimate = (point: NetWorthHistoryPoint, today: string) => point.source === 'reconstructed' && point.month !== today.slice(0, 7);

/** Net worth now, how it got here and where the change came from. */
export function HistoricalNetWorthCard() {
  const { bankAccounts, mockTransactions, spendingLedger, investmentHoldings, debts, netWorthHistory, payslips, settings } = useFinanceData();
  const [includeStudentLoan, setIncludeStudentLoan] = useState(false);
  const [range, setRange] = useState<Range>('all');
  const today = toISODate(new Date());

  const nw = useMemo(
    () => reconstructNetWorthHistory({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      holdingsValue: holdingsMarketValue(investmentHoldings),
      debts,
      // Not this month's: last night's record would hide a balance changed since.
      snapshots: netWorthHistory.filter(p => p.capturedOn.slice(0, 7) !== today.slice(0, 7)),
      includeStudentLoan,
      today,
    }),
    [bankAccounts, mockTransactions, investmentHoldings, debts, netWorthHistory, includeStudentLoan, today],
  );
  const allowances = useMemo(
    () => computeUkTaxWrappers({
      accounts: bankAccounts,
      allTransactions: mockTransactions,
      payslips,
      pensionType: settings.pensionType,
      pensionTypeBefore: settings.pensionTypeBefore,
      pensionTypeSince: settings.pensionTypeSince,
      isaPaidIn: settings.isaPaidIn,
      isaPaidInOn: settings.isaPaidInOn,
      today,
    }),
    [bankAccounts, mockTransactions, payslips, settings.pensionType, settings.pensionTypeBefore, settings.pensionTypeSince, settings.isaPaidIn, settings.isaPaidInOn, today],
  );

  const series = useMemo(() => nw.series.slice(-RANGES.find(([key]) => key === range)![2]), [nw.series, range]);
  const { change, split } = useMemo(() => {
    const points = datedPoints(series, today);
    const change = netWorthChangeSince(points, points[0]?.capturedOn ?? today);
    return { change, split: splitNetWorthChange(change, spendingLedger) };
  }, [series, spendingLedger, today]);

  const recorded = nw.series.filter(p => p.source === 'snapshot').length;
  const estimated = nw.series.filter(p => isEstimate(p, today)).length;
  const pensionNote = missingEmployerPensionNote(allowances.payslipsWithoutEmployerPension);

  return (
    <section aria-label="Net worth" className={cn(CARD, 'flex min-w-0 flex-col gap-4 p-4 sm:p-6')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1 text-sm text-muted-foreground">
            Net worth
            <InfoTip title="Net worth">
              <p>Today is what your accounts, shares and debts come to now.</p>
              {estimated > 0 && <p>{plural(estimated, 'earlier month')} {estimated === 1 ? 'is an estimate' : 'are estimates'}, worked back from today through your payments. Shares and loans count at today’s value in all of them.</p>}
              {recorded > 0 && <p>{plural(recorded, 'month')} {recorded === 1 ? 'was' : 'were'} recorded on the night.</p>}
              {netWorthHistory.length > 0 && !includeStudentLoan && <p>Recorded nights include the student loan, so they show only when it is counted.</p>}
            </InfoTip>
          </h2>
          <p className={cn(FIGURE, 'text-3xl')}>{pounds(nw.currentNetWorth)}</p>
        </div>
        {nw.series.length > 1 && (
          <div role="group" aria-label="How far back" className={SEG_BOX}>
            {RANGES.map(([key, label]) => <Seg key={key} on={range === key} onClick={() => setRange(key)}>{label}</Seg>)}
          </div>
        )}
        <p className="basis-full text-xs tabular-nums text-muted-foreground">{pounds(nw.currentAssets)} owned, {pounds(nw.currentLiabilities)} owed</p>
      </div>

      {series.length > 1 && <WorthChart series={series} range={range} today={today} />}

      {change.previous && split && (
        <div aria-live="polite">
          <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <b className={cn('tabular-nums', change.absolute < 0 ? 'text-destructive' : 'text-positive')}>
              {change.absolute < 0 ? '' : '+'}{pounds(change.absolute)}
              {/* A percentage of next to nothing, or of a debt, says nothing. */}
              {change.previous.netWorth > 0 && change.percent !== null && Math.abs(change.percent) < 1000 && ` (${Math.round(change.percent)}%)`}
            </b>
            <span>since {range === 'all' ? '' : 'the end of '}{monthYear(series[0]!.month)}{isEstimate(series[0]!, today) && ', estimated'}</span>
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">{splitWords(split, series[0]!.source === 'snapshot')}</p>
        </div>
      )}

      {nw.studentLoanBalance > 0 && (
        <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
          Count the student loan
          <Switch checked={includeStudentLoan} onCheckedChange={setIncludeStudentLoan} />
        </label>
      )}

      <div className="flex flex-col gap-2 text-xs">
        <h3 className="text-xs text-muted-foreground">Paid in this tax year, {allowances.taxYearLabel}</h3>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] items-end gap-x-4 gap-y-2">
          <Allowance name="ISA" used={allowances.isaUsed} limit={allowances.isaLimit} />
          <Allowance name="Pension" used={allowances.pensionUsed} limit={allowances.pensionLimit} note={pensionNote} />
        </div>
        <IsaPaidIn used={allowances.isaUsed} since={allowances.isaTypedOn} />
      </div>
    </section>
  );
}

const Allowance = ({ name, used, limit, note }: { name: string; used: number; limit: number; note?: string | null }) => (
  <div className="flex min-w-0 flex-col gap-1">
    <p className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1">{name}{note && <InfoTip title={`${name} may read low`}><p>{note}</p></InfoTip>}</span>
      <span className="whitespace-nowrap tabular-nums text-muted-foreground"><b className="text-foreground">{pounds(used)}</b> of {pounds(limit)}</span>
    </p>
    <ShareBar value={used} of={limit} over={used > limit} thin />
  </div>
);

interface LabelBox { viewBox?: { x?: number; y?: number; width?: number; height?: number } }

/** Words beside a dot on the line, on whichever side of it there is room. */
const dotLabel = (text: string, side: 'before' | 'after', below = false) => ({ viewBox }: LabelBox) => {
  const [x, y] = [(viewBox?.x ?? 0) + (viewBox?.width ?? 0) / 2, (viewBox?.y ?? 0) + (viewBox?.height ?? 0) / 2];
  return (
    <text x={x + (side === 'before' ? -4 : 0)} y={y + (below ? 20 : -10)} textAnchor={side === 'before' ? 'end' : 'start'} className="fill-muted-foreground text-xs tabular-nums">
      {text}
    </text>
  );
};

function WorthChart({ series, range, today }: { series: readonly NetWorthHistoryPoint[]; range: Range; today: string }) {
  const values = series.map(p => p.netWorth);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const first = series[0]!;
  const last = series[series.length - 1]!;
  const whole = range === 'all';
  const all = whole ? netWorthMilestones(series) : [];
  const shown = spacedMilestones(all, series);
  // A filled shape starts at nought. A short range is a line on its own scale, so it is not filled.
  const floor = whole ? (low < 0 ? low - (Math.max(0, high) - low) * 0.22 : 0) : low - (high - low || Math.abs(high) || 1) * 0.35;
  const ceiling = high + (high - floor || 1) * 0.18;
  const every = Math.ceil(series.length / 12 / 5);
  const ticks = whole && series.length > 24
    ? series.filter(p => p.month.endsWith('-01') && Number(p.month.slice(0, 4)) % every === 0).map(p => p.month)
    : series.filter((_, i) => series.length < 5 || i % 4 === 0).map(p => p.month);
  const years = whole && series.length > 24;

  return (
    <figure className="m-0">
      <div className="h-40 w-full [@container(min-width:60rem)]:h-56">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={series as NetWorthHistoryPoint[]}
            margin={{ top: 4, right: 6, bottom: 0, left: 6 }}
            className="[&_svg]:overflow-visible"
            accessibilityLayer
            aria-label={`Net worth each month from ${monthYear(first.month)}, ${pounds(first.netWorth)}, to now, ${pounds(last.netWorth)}`}
          >
            {cellGround('worth-ground', 'hsl(var(--positive))')}
            <XAxis
              dataKey="month" ticks={ticks} interval={0} tickLine={false} axisLine={false} height={22}
              tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(month: string) => (years ? month.slice(0, 4) : monthYear(month).slice(0, 3))}
            />
            <YAxis hide domain={[floor, ceiling]} />
            <Tooltip
              cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as NetWorthHistoryPoint | undefined;
                if (!active || !point) return null;
                return (
                  <p className="whitespace-nowrap rounded-xl bg-card px-3 py-2 text-xs shadow-raised">
                    <b className="tabular-nums">{pounds(point.netWorth)}</b> {point.month === today.slice(0, 7) ? 'now' : monthYear(point.month)}{isEstimate(point, today) && ', estimated'}
                  </p>
                );
              }}
            />
            {floor < 0 && whole && <ReferenceLine y={0} stroke="hsl(var(--input))" label={{ value: '£0', position: first.netWorth < 0 ? 'insideBottomLeft' : 'insideTopRight', fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />}
            <Area
              type="monotone" dataKey="netWorth" stroke="hsl(var(--positive))" strokeWidth={2} isAnimationActive={false}
              fill="url(#worth-ground)" fillOpacity={whole ? 1 : 0}
              activeDot={{ r: 5, fill: 'hsl(var(--positive))', stroke: 'hsl(var(--card))', strokeWidth: 2 }}
            />
            {shown.map(m => {
              const index = series.findIndex(p => p.month === m.month);
              const side = index > series.length * BEFORE_FROM ? 'before' : 'after';
              // Above the line, unless the line climbs through where the words would stand.
              const beside = series[Math.min(series.length - 1, Math.max(0, index + Math.ceil(series.length * 0.15) * (side === 'before' ? -1 : 1)))]!;
              return <ReferenceDot key={`${m.month}-${m.kind}`} x={m.month} y={m.netWorth} r={4} fill="hsl(var(--positive))" stroke="none" label={dotLabel(milestoneLabel(m), side, beside.netWorth > m.netWorth)} />;
            })}
            {!whole && <ReferenceDot x={first.month} y={first.netWorth} r={4} fill="hsl(var(--positive))" stroke="none" label={dotLabel(pounds(first.netWorth), 'after', (series[1]?.netWorth ?? 0) >= first.netWorth)} />}
            <ReferenceDot x={last.month} y={last.netWorth} r={4} fill="hsl(var(--positive))" stroke="none" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {all.length > 0 && (
        <figcaption className="sr-only">
          Milestones: {all.map(m => `${monthYear(m.month)}, ${describeMilestone(m, formatWholeGBP)}`).join('; ')}.
        </figcaption>
      )}
    </figure>
  );
}
