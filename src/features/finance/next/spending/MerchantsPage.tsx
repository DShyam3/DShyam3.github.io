/**
 * Merchants: where a year's spending went, one row per merchant. Every figure
 * comes from lib/finance/merchant-spend; this file only picks a year and formats.
 */

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toISODate } from '@/lib/finance/dates';
import { merchantRemainder, merchantSpendByYear, spendYears } from '@/lib/finance/merchant-spend';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { cn } from '@/lib/utils';
import { MerchantAvatar } from '../../components/MerchantAvatar';
import { MerchantDossierDialog } from '../../components/MerchantDossierDialog';
import { useFinanceData } from '../../FinanceDataContext';
import { useMerchantLogos } from '../../useMerchantLogos';
import { useSpendingLedger } from '../../useSpendingLedger';
import { formatGBP } from '../../utils/calculations';
import { pathForIncome } from '../income/paths';
import { PageHead } from '../PageHead';
import { CARD, LINK, Seg, SEG_BOX } from '../ui';

const FIRST_ROWS = 10;
const MORE_ROWS = 50;
const YEAR_BUTTONS = 3;
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Minor columns drop out as the card narrows; visits and average move under the name.
const MID = 'hidden [@container(min-width:40rem)]:table-cell';
const BAR = 'hidden [@container(min-width:52rem)]:table-cell';
const CHANGE = 'hidden [@container(min-width:60rem)]:table-cell';
const NARROW_ONLY = '[@container(min-width:40rem)]:hidden';

const num = 'py-3 pl-3 text-right';
const sub = 'text-xs font-normal text-muted-foreground';
const tile = 'grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-xs font-bold text-muted-foreground';

const visitsText = (n: number) => `${n} ${n === 1 ? 'visit' : 'visits'}`;
const changeText = (percent: number | null) =>
  percent === null ? 'new' : `${percent < 0 ? '−' : '+'}${Math.abs(percent).toFixed(1)}%`;

function Share({ percent }: { percent: number }) {
  return (
    <td className={cn('py-3 pl-6', BAR)}>
      <span className="flex items-center gap-3">
        <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-chart-4" style={{ width: `${percent}%` }} />
        </span>
        <span className="w-14 shrink-0 text-right">{percent.toFixed(1)}%</span>
      </span>
    </td>
  );
}

export default function MerchantsPage() {
  const { mockTransactions, bankAccounts, hasLoaded, unloaded, dismissedSuggestions } = useFinanceData();
  const { ledger } = useSpendingLedger();
  const today = toISODate(new Date());
  const merchantLogos = useMerchantLogos();
  const years = useMemo(() => spendYears(ledger, today), [ledger, today]);
  const [picked, setPicked] = useState<number | 'all' | null>(null);
  const [shown, setShown] = useState(FIRST_ROWS);
  const [search, setSearch] = useState('');
  const [dossier, setDossier] = useState<string | null>(null);
  const year = picked === 'all' || (picked !== null && years.includes(picked)) ? picked : years[0];
  const cardIds = useMemo(() => cardAccountIdsOf(bankAccounts), [bankAccounts]);
  const data = useMemo(
    () => (year === undefined ? null : merchantSpendByYear(ledger, year, cardIds, dismissedSuggestions, today)),
    [ledger, year, cardIds, dismissedSuggestions, today],
  );

  if (unloaded.includes('transactions')) {
    return <p className="text-sm text-muted-foreground">Transactions did not load. Reload to try again.</p>;
  }
  if (!data) {
    if (!hasLoaded) {
      return (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading merchants">
          <Skeleton className="h-8 w-48 rounded-lg" />
          {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
        </div>
      );
    }
    return <p className="text-sm text-muted-foreground">No spending yet.</p>;
  }

  const pick = (next: number | 'all') => { setPicked(next); setShown(FIRST_ROWS); };
  const yearName = data.year === 'all' ? 'all years' : String(data.year);
  const showChange = data.year !== 'all' && data.previousTotal > 0;
  const query = search.trim().toLowerCase();
  const ranked = data.merchants.map((m, i) => ({ ...m, rank: i + 1 }));
  const rows = query
    ? ranked.filter(m => m.label.toLowerCase().includes(query) || m.topCategory.toLowerCase().includes(query))
    : ranked.slice(0, shown);
  const rest = merchantRemainder(data, shown);
  const earlier = years.slice(YEAR_BUTTONS);
  const peopleLink = <Link to={pathForIncome('people')} className={LINK}>People →</Link>;

  return (
    <div className="flex min-w-0 flex-col">
      <PageHead
        subtitle={`${data.year === 'all' ? 'All years' : data.year} · ${formatGBP(data.total)} spent at ${data.merchantCount} ${data.merchantCount === 1 ? 'merchant' : 'merchants'}`}
      >
        <div className="relative w-full sm:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Find a merchant"
            placeholder="Find a merchant"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="h-11 rounded-full border-transparent bg-card pl-9 pr-11 shadow-card"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={e => { setSearch(''); e.currentTarget.parentElement?.querySelector('input')?.focus(); }}
              className={cn('absolute right-0 top-0 grid size-11 place-items-center rounded-lg text-muted-foreground', focus)}
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
      </PageHead>

      <section aria-label="Top merchants" className={cn(CARD, 'flex min-w-0 flex-col gap-3 p-4 sm:p-6 [container-type:inline-size]')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold">Top merchants of {yearName}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {earlier.length > 0 && (
              <Select value={typeof year === 'number' && earlier.includes(year) ? String(year) : ''} onValueChange={v => pick(Number(v))}>
                <SelectTrigger aria-label="Earlier years" className="!min-h-11 w-32">
                  <SelectValue placeholder="Earlier" />
                </SelectTrigger>
                <SelectContent>
                  {earlier.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <div role="group" aria-label="Year" className={SEG_BOX}>
              {years.slice(0, YEAR_BUTTONS).map(y => <Seg key={y} on={year === y} onClick={() => pick(y)}>{y}</Seg>)}
              <Seg on={year === 'all'} onClick={() => pick('all')}>All</Seg>
            </div>
          </div>
        </div>

        {query && rows.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">No merchant matches.</p>
        ) : (
          <table className="w-full table-fixed text-sm tabular-nums">
            <thead>
              <tr className="text-right text-xs text-muted-foreground">
                <th scope="col" className="py-2 text-left font-normal">Merchant</th>
                <th scope="col" className={cn('w-20 py-2 pl-3 font-normal', MID)}>Visits</th>
                <th scope="col" className={cn('w-28 py-2 pl-3 font-normal', MID)}>Average</th>
                <th scope="col" className="w-28 py-2 pl-3 font-normal [@container(min-width:40rem)]:w-32">Spent</th>
                <th scope="col" className={cn('w-52 py-2 pl-6 text-left font-normal', BAR)}>Share of spending</th>
                {showChange && <th scope="col" className={cn('w-24 py-2 pl-3 font-normal', CHANGE)}>On {Number(data.year) - 1}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(m => (
                <tr key={m.slug} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => setDossier(m.slug)}
                      className={cn('flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg text-left', focus)}
                    >
                      <span aria-hidden="true">
                        <MerchantAvatar merchant={m.label} fallbackName={m.label} isIncome={false} cachedLogo={merchantLogos.get(m.slug)} className="size-9" />
                      </span>
                      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                        <span className="font-bold">{m.rank}. {m.label}</span>
                        <span className={sub}>{m.topCategory}</span>
                        <span className={cn(sub, NARROW_ONLY)}>{visitsText(m.visits)} · average {formatGBP(m.average)}</span>
                      </span>
                    </button>
                  </th>
                  <td className={cn(num, MID)}>{m.visits}</td>
                  <td className={cn(num, MID)}>{formatGBP(m.average)}</td>
                  <td className={cn(num, 'font-bold [overflow-wrap:anywhere]')}>{formatGBP(m.spend)}</td>
                  <Share percent={m.sharePercent} />
                  {showChange && <td className={cn(num, CHANGE)}>{changeText(m.changePercent)}</td>}
                </tr>
              ))}

              {!query && rest.count > 0 && (
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => setShown(n => n + MORE_ROWS)}
                      className={cn('flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg text-left', focus)}
                    >
                      <span aria-hidden="true" className={tile}>+</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-bold">{rest.count} more {rest.count === 1 ? 'merchant' : 'merchants'}</span>
                        <span className={cn(sub, NARROW_ONLY)}>{visitsText(rest.visits)}</span>
                      </span>
                    </button>
                  </th>
                  <td className={cn(num, MID)}>{rest.visits}</td>
                  <td className={MID} />
                  <td className={cn(num, 'font-bold [overflow-wrap:anywhere]')}>{formatGBP(rest.spend)}</td>
                  <Share percent={rest.sharePercent} />
                  {showChange && <td className={CHANGE} />}
                </tr>
              )}

              {!query && data.peopleCount > 0 && (
                <tr className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">
                    <span className="flex min-h-11 min-w-0 items-center gap-3">
                      <span aria-hidden="true" className={tile}>PP</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-bold">People, not shops</span>
                        <span className={sub}>{data.peopleCount} {data.peopleCount === 1 ? 'person' : 'people'}</span>
                        <span className={cn(sub, NARROW_ONLY)}>{visitsText(data.peopleVisits)}</span>
                        <span className={cn(showChange && '[@container(min-width:60rem)]:hidden')}>{peopleLink}</span>
                      </span>
                    </span>
                  </th>
                  <td className={cn(num, MID)}>{data.peopleVisits}</td>
                  <td className={MID} />
                  <td className={cn(num, 'font-bold [overflow-wrap:anywhere]')}>{formatGBP(data.peopleSpend)}</td>
                  <Share percent={data.peopleSharePercent} />
                  {showChange && <td className={cn('pl-3 text-right', CHANGE)}>{peopleLink}</td>}
                </tr>
              )}
            </tbody>
            {!query && (
              <tfoot>
                <tr className="border-t-2 border-border font-bold">
                  <th scope="row" className="py-3 text-left">Total</th>
                  <td className={MID} />
                  <td className={MID} />
                  <td className={cn(num, '[overflow-wrap:anywhere]')}>{formatGBP(data.allSpend)}</td>
                  <td className={BAR} />
                  {showChange && <td className={CHANGE} />}
                </tr>
              </tfoot>
            )}
          </table>
        )}

        <p className="text-xs text-muted-foreground">
          Pick a merchant for its full history. A split payment counts here in full; its parts count in Budget and Cash flow.
        </p>
      </section>

      <MerchantDossierDialog
        merchantName={dossier}
        onOpenChange={open => { if (!open) setDossier(null); }}
        transactions={mockTransactions}
        bankAccounts={bankAccounts}
      />
    </div>
  );
}
