import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useChoice } from '@/hooks/useChoice';
import { formatGBP } from '@/features/finance/utils/calculations';
import { cashFlowSankey, monthlyCashFlow, summariseCashFlow } from '@/lib/finance/cash-flow';
import { toISODate } from '@/lib/finance/dates';
import { formatDateLong } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { useSpendingLedger } from '../../useSpendingLedger';
import { useThings } from '../links/context';
import { keyOf } from '../links/things';
import { PageHead } from '../PageHead';
import { goTo } from '../plan/bits';
import { paymentMonths } from './activity-model';
import { CARD, FigureStrip, LineFace, OpenRow, Seg } from '../ui';
import { SEG_BAR, SEG_BOX, SEG_ON } from '@/components/shared/segments';
import {
  cashRange, changePercent, chartColumns, foldPayers, monthCauses, ownMoneyMoved, payerShares,
  spendBetween, spendRows, toCashRows, yearBefore, type RangeMode, type SpendRow,
} from './cash-flow-model';
import { InOutChart, type Side } from './InOutChart';
import { SoFar } from './SoFar';
import { YearCard } from './YearCard';

// Lazy because it carries recharts.
const CashFlowSankey = lazy(() => import('../../components/CashFlowSankey').then(m => ({ default: m.CashFlowSankey })));

/** The tables whose totals are the first two tiles. */
const [WENT, CAME_FROM] = ['cash-went', 'cash-came-from'];
const WHOLE_MONTH = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
const MODES: readonly RangeMode[] = ['month', '3m', '12m', 'custom'];
/** The parts folded to a line, by what the address calls them when open. */
const FOLDS = /^[a-z,]+$/;

/** A row of choices too long for a phone, which then scrolls. */
const SCROLL = 'scrollbar-hide max-w-full overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap';
const ROW_LINK = 'flex min-h-11 min-w-0 flex-col justify-center rounded-lg font-bold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const MONTH_INPUT = 'min-h-11 rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const WIDE = 'hidden [@container(min-width:34rem)]:table-cell';

const percent = (n: number) => `${n.toFixed(1)}%`;
const activityLink = (params: Record<string, string>) => `${pathForTab('transactions')}?${new URLSearchParams(params)}`;

function Change({ now, earlier }: { now: number; earlier: number }) {
  const change = changePercent(now, earlier);
  if (change === null) return <span className="text-muted-foreground">{now > 0 ? 'new' : ''}</span>;
  return (
    <b className={cn(change > 5 && 'text-destructive', change < -5 && 'text-positive')}>
      {change > 0 ? '+' : ''}{percent(change)}
    </b>
  );
}

function SpendTableRow({ row, href, compare, onExpand }: { row: SpendRow; href?: string; compare: boolean; onExpand?: () => void }) {
  const name = (
    <>
      <span className="break-words">{row.name}</span>
      <span className="text-xs font-normal text-muted-foreground [@container(min-width:34rem)]:hidden">{percent(row.share)} of spending</span>
    </>
  );
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-1 text-left">
        {href
          ? <Link to={href} className={ROW_LINK}>{name}</Link>
          : <button type="button" aria-expanded={false} onClick={onExpand} className={cn(ROW_LINK, 'w-full items-start text-left text-primary')}>{name}</button>}
      </th>
      <td className="py-1 pl-2 text-right">{formatGBP(row.amount)}</td>
      <td className={cn(WIDE, 'py-1 pl-6')}>
        <span className="flex items-center gap-3">
          <span className="h-2 min-w-0 flex-1 ticks overflow-hidden bg-muted" aria-hidden="true">
            <span className="block h-full bg-chart-4" style={{ width: `${Math.min(100, Math.max(0, row.share))}%` }} />
          </span>
          <span className="w-12 text-right">{percent(row.share)}</span>
        </span>
      </td>
      <td className={cn(WIDE, 'py-1 pl-3 text-right')}>{formatGBP(row.aMonth)}</td>
      {compare && <td className="py-1 pl-1 text-right"><Change now={row.amount} earlier={row.earlier} /></td>}
    </tr>
  );
}

export default function CashFlowPage() {
  const { mockTransactions, transferExcludedIds, transferLinks, autoTransferLinks, hasLoaded, unloaded } = useFinanceData();
  const { ledger, categoryLedger, exclusionsUnreliable } = useSpendingLedger();
  const { openThing } = useThings();
  const today = toISODate(new Date());
  const thisYear = Number(today.slice(0, 4));

  // In the address, so Back from a payment list returns to the same dates.
  const [params, setParams] = useSearchParams();
  const asked = params.get('range');
  const askedYear = Number(asked);
  const mode = MODES.find(option => option === asked) ?? 'year';
  const year = Number.isInteger(askedYear) && askedYear > 1900 && askedYear <= thisYear ? askedYear : thisYear;
  // Kept here as they are typed: a half-typed year is no address, and one written back late would undo the next key.
  const [custom, setCustom] = useState(() => ({ start: params.get('from') ?? `${thisYear}-01`, end: params.get('to') ?? today.slice(0, 7) }));
  const [shown, setShown] = useChoice<string>('show', FOLDS, '');
  const open = shown.split(',').filter(Boolean);
  const toggle = (key: string) => setShown((open.includes(key) ? open.filter(other => other !== key) : [...open, key]).join());
  // An old bookmark of the year's review still opens it.
  const oldReview = useLocation().pathname.endsWith('/year-review');
  useEffect(() => { if (oldReview) setShown('review'); }, [oldReview, setShown]);
  const show = (range: string, { start, end } = custom) => setParams(
    { range, ...(shown && { show: shown }), ...(range === 'custom' && WHOLE_MONTH.test(start) && WHOLE_MONTH.test(end) && { from: start, to: end }) },
    { replace: true, preventScrollReset: true },
  );
  const [view, setView] = useState<'table' | 'flow'>('table');
  const [allShown, setAllShown] = useState(false);
  /** What the chart draws: pressing its figure changes it. */
  const [side, setSide] = useState<Side>('out');
  // The bar scrolls on a phone, and the page opens on the year, which is past its edge.
  const showYear = useCallback((bar: HTMLDivElement | null) => {
    if (bar) bar.scrollLeft = bar.querySelector<HTMLElement>('[role=combobox]')?.offsetLeft ?? 0;
  }, []);

  const { startMonth, endMonth, from, to } = cashRange(mode, today, year, custom);
  const rows = useMemo(() => toCashRows(categoryLedger), [categoryLedger]);
  // Only the months there are records for, as on Spending: one before them is no £0 month, and has no card to open.
  const months = useMemo(() => {
    const first = paymentMonths(mockTransactions).pop() ?? '';
    return monthlyCashFlow(rows, startMonth, endMonth, today.slice(0, 7)).filter(m => m.key >= first);
  }, [rows, startMonth, endMonth, today, mockTransactions]);
  const summary = useMemo(() => summariseCashFlow(months), [months]);
  const years = useMemo(() => {
    const found = new Set([thisYear, year]);
    for (const tx of ledger) {
      const y = Number(tx.date.slice(0, 4));
      if (y > 0 && y <= thisYear) found.add(y);
    }
    return [...found].sort((a, b) => b - a);
  }, [ledger, thisYear, year]);
  const pairs = useMemo(
    () => [
      ...transferLinks.map(l => ({ outflowId: l.outflowTransactionId, inflowId: l.inflowTransactionId })),
      ...autoTransferLinks,
    ],
    [transferLinks, autoTransferLinks],
  );
  const columns = useMemo(() => chartColumns(months, summary.byYear), [months, summary]);
  const drawn = columns.length > 1;
  const draws = (key: Side) => ({ on: side === key, onOpen: () => setSide(key) });
  /** The one month there is to show, when a range has no more. */
  const begun = months.filter(m => !m.isFuture)[0]?.key;
  const causes = useMemo(() => (columns[0]?.month == null ? [] : monthCauses(months, rows)), [columns, months, rows]);
  const everyPayer = useMemo(() => payerShares(months, rows), [months, rows]);
  const payers = useMemo(() => foldPayers(everyPayer), [everyPayer]);
  const before = yearBefore(from, to);
  const earlier = useMemo(() => spendBetween(rows, before.from, before.to), [rows, before.from, before.to]);
  const spent = spendRows(summary.categories, summary.spend, summary.months, earlier);
  const moved = useMemo(() => ownMoneyMoved(mockTransactions, transferExcludedIds, pairs, from, to), [mockTransactions, transferExcludedIds, pairs, from, to]);
  const sankey = useMemo(() => (view === 'flow' ? cashFlowSankey(months, rows) : null), [view, months, rows]);

  const failed = unloaded.includes('transactions');
  const empty = summary.income === 0 && summary.spend === 0;
  const compare = earlier !== null;
  const earlierName = before.from.slice(0, 4) === before.to.slice(0, 4) ? before.from.slice(0, 4) : 'year before';
  // "1 January to 22 December 2026": the first year is said only when it differs.
  const fromWords = from.slice(0, 4) === to.slice(0, 4) ? formatDateLong(from).slice(0, -5) : formatDateLong(from);
  const subtitle = from > to ? 'No dates in this range' : `${fromWords} to ${formatDateLong(to)}`;
  const span = { from, to };
  const toCameFrom = () => {
    if (!open.includes('from')) toggle('from');
    requestAnimationFrame(() => goTo(CAME_FROM));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6 [container-type:inline-size]">
      <PageHead subtitle={subtitle}>
        <div ref={showYear} className={cn(SEG_BAR, SCROLL)} role="group" aria-label="Range">
          <Seg on={mode === 'month'} onClick={() => show('month')}>This month</Seg>
          <Seg on={mode === '3m'} onClick={() => show('3m')}>3 months</Seg>
          <Seg on={mode === '12m'} onClick={() => show('12m')}>12 months</Seg>
          {/* No value while another range is on, so picking the year already named still switches to it. */}
          <Select value={mode === 'year' ? String(year) : ''} onValueChange={v => show(v)}>
            <SelectTrigger
              aria-label="Year"
              className={cn('min-h-11 w-auto shrink-0 rounded-full border-0 px-4 py-0 text-sm font-medium', mode === 'year' ? cn(SEG_ON, '[&>svg]:text-current') : 'bg-transparent text-muted-foreground')}
            >
              <SelectValue placeholder={String(thisYear)} />
            </SelectTrigger>
            <SelectContent>
              {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Seg on={mode === 'custom'} onClick={() => show('custom')}>Choose dates</Seg>
        </div>
      </PageHead>

      {mode === 'custom' && (
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          {(['start', 'end'] as const).map(edge => (
            <label key={edge} className="flex items-center gap-2 text-sm text-muted-foreground">
              {edge === 'start' ? 'From' : 'To'}
              <input type="month" value={custom[edge]} onChange={e => { const next = { ...custom, [edge]: e.target.value }; setCustom(next); show('custom', next); }} className={cn(MONTH_INPUT, 'text-foreground')} />
            </label>
          ))}
        </div>
      )}

      {exclusionsUnreliable && (
        <p role="alert" className="text-xs text-destructive">
          Confirmed transfers could not load, so own-account moves count as income and spending.
        </p>
      )}

      {!hasLoaded ? (
        <div className="flex flex-col gap-4" role="status" aria-label="Loading cash flow">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : failed ? (
        <p className="text-sm text-muted-foreground">Transactions did not load. Reload to try again.</p>
      ) : empty ? (
        <p className="text-sm text-muted-foreground">
          {from > to ? 'The first month is after the last.' : 'No income or spending recorded in this period.'}
        </p>
      ) : (
        <>
          <section aria-label="In, out and kept" className={cn(CARD, 'flex min-w-0 flex-col overflow-hidden')}>
            <FigureStrip
              label={drawn ? 'What the chart shows' : 'Totals'}
              figures={[
                { label: 'In', value: formatGBP(summary.income), detail: `${formatGBP(summary.avgMonthlyIncome)} a month`, ...(drawn ? draws('in') : { onOpen: summary.income > 0 ? toCameFrom : undefined }) },
                { label: 'Out', value: formatGBP(summary.spend), detail: `${formatGBP(summary.avgMonthlySpend)} a month`, ...(drawn ? draws('out') : { onOpen: () => goTo(WENT) }) },
                {
                  label: 'Kept', value: formatGBP(summary.net), positive: summary.net >= 0,
                  detail: summary.net < 0 ? `${formatGBP(-summary.net)} more out than in` : `${percent(summary.savingsRatePercent ?? 0)} of what came in`,
                  ...(drawn ? draws('kept') : { onOpen: begun ? () => openThing(keyOf('month', begun)) : undefined }),
                },
                {
                  label: 'Own money moved', value: exclusionsUnreliable ? 'did not load' : formatGBP(moved), detail: 'left out: transfers',
                  to: exclusionsUnreliable ? undefined : activityLink({ kind: 'own', ...span }),
                },
              ]}
            />
            {drawn && <InOutChart side={side} columns={columns} causes={causes} onMonth={month => openThing(keyOf('month', month))} />}
          </section>

          <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 [@container(min-width:60rem)]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
              {/* The flow draws its own card and heading. */}
              <section aria-label="Where it went" className={cn('flex min-w-0 flex-col gap-2 [container-type:inline-size]', view === 'table' && cn(CARD, 'p-4 sm:p-6'))}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id={WENT} tabIndex={-1} className={cn('text-base font-bold outline-none', view === 'flow' && 'sr-only')}>Where it went</h2>
                  <div className={cn(SEG_BOX, SCROLL, 'ml-auto')} role="group" aria-label="Show as">
                    <Seg on={view === 'table'} onClick={() => setView('table')}>Table</Seg>
                    <Seg on={view === 'flow'} onClick={() => setView('flow')}>Flow</Seg>
                  </div>
                </div>
                {sankey ? (
                  <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
                    <CashFlowSankey sankey={sankey} />
                  </Suspense>
                ) : summary.spend === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing spent in this period.</p>
                ) : (
                  <table className="w-full table-fixed text-sm tabular-nums">
                    <thead>
                      <tr className="text-right text-xs text-muted-foreground">
                        <th scope="col" className="py-2 text-left font-normal">Category</th>
                        <th scope="col" className="w-[6.25rem] py-2 pl-2 font-normal [@container(min-width:34rem)]:w-28">Spent</th>
                        <th scope="col" className={cn(WIDE, 'py-2 pl-6 text-left font-normal')}>Share</th>
                        <th scope="col" className={cn(WIDE, 'w-28 py-2 pl-3 font-normal')}>A month</th>
                        {compare && <th scope="col" className="w-[4.5rem] py-2 pl-1 font-normal [@container(min-width:34rem)]:w-20">On {earlierName}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {spent.top.map(row => (
                        <SpendTableRow key={row.name} row={row} compare={compare} href={activityLink({ category: row.name, kind: 'out', ...span })} />
                      ))}
                      {spent.rest && (allShown ? spent.others.map(row => (
                        <SpendTableRow key={row.name} row={row} compare={compare} href={activityLink({ category: row.name, kind: 'out', ...span })} />
                      )) : <SpendTableRow row={spent.rest} compare={compare} onExpand={() => setAllShown(true)} />)}
                      {spent.rest && allShown && (
                        <tr className="border-t border-border">
                          <td colSpan={compare ? 5 : 4}>
                            <button type="button" aria-expanded onClick={() => setAllShown(false)} className={cn(ROW_LINK, 'text-primary')}>
                              Show fewer
                            </button>
                          </td>
                        </tr>
                      )}
                      <tr className="border-t-2 border-border font-bold">
                        <th scope="row" className="py-3 text-left">Total</th>
                        <td className="py-3 pl-3 text-right">{formatGBP(summary.spend)}</td>
                        <td className={WIDE} />
                        <td className={cn(WIDE, 'py-3 pl-3 text-right')}>{formatGBP(summary.avgMonthlySpend)}</td>
                        {compare && <td className="py-3 pl-1 text-right"><Change now={summary.spend} earlier={earlier.total} /></td>}
                      </tr>
                    </tbody>
                  </table>
                )}
              </section>
            </div>

            {(summary.income > 0 || mode === 'year') && (
              <section aria-label="More" className={cn(CARD, 'min-w-0 px-4 py-1 sm:px-6')}>
                <ul>
                  {summary.income > 0 && (
                    <OpenRow
                      plain
                      open={open.includes('from')}
                      onToggle={() => toggle('from')}
                      face={<LineFace id={CAME_FROM} name="Where it came from" note={`${everyPayer.length} ${everyPayer.length === 1 ? 'source' : 'sources'}`} />}
                    >
                  <table className="w-full table-fixed text-sm tabular-nums">
                    <thead>
                      <tr className="text-right text-xs text-muted-foreground">
                        <th scope="col" className="py-2 text-left font-normal">From</th>
                        <th scope="col" className="w-28 py-2 pl-3 font-normal">Amount</th>
                        <th scope="col" className="w-16 py-2 pl-3 font-normal">Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...payers.shown, ...(payers.others ? [payers.others] : [])].map(p => (
                        <tr key={p === payers.others ? '' : p.name} className="border-t border-border text-right">
                          <th scope="row" className="py-1 text-left">
                            {p === payers.others
                              ? <span className="flex min-h-11 items-center">{p.name}</span>
                              : <Link to={activityLink({ q: p.name, kind: 'in', ...span })} className={ROW_LINK}><span className="break-words">{p.name}</span></Link>}
                          </th>
                          <td className="py-1 pl-3">{formatGBP(p.amount)}</td>
                          <td className="py-1 pl-3">{percent(p.share)}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-border text-right font-bold">
                        <th scope="row" className="py-3 text-left">Total</th>
                        <td className="py-3 pl-3">{formatGBP(summary.income)}</td>
                        <td className="py-3 pl-3">100%</td>
                      </tr>
                    </tbody>
                  </table>
                    </OpenRow>
                  )}
                  {mode === 'year' && <YearCard year={year} months={months} today={today} open={open.includes('review')} onToggle={() => toggle('review')} />}
                </ul>
              </section>
            )}
          </div>

          {to >= today && <SoFar today={today} open={open.includes('changed')} onToggle={() => toggle('changed')} />}
        </>
      )}
    </div>
  );
}
