/**
 * Merchants: where a year's spending went, one row per merchant. Every figure
 * comes from lib/finance/merchant-spend; this file only picks a year and formats.
 */

import { useMemo, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { merchantSpendByYear, spendYears } from '@/lib/finance/merchant-spend';
import { toISODate } from '@/lib/finance/dates';
import { cardAccountIdsOf } from '@/lib/finance/people';
import { Link } from 'react-router-dom';
import { pathForIncome } from '../next/income/paths';
import { useFinanceData } from '../FinanceDataContext';
import { useSpendingLedger } from '../useSpendingLedger';
import { useMerchantLogos } from '../useMerchantLogos';
import { MerchantAvatar } from '../components/MerchantAvatar';
import { MerchantDossierDialog } from '../components/MerchantDossierDialog';
import { PillSwitch } from '../components/PillSwitch';
import { formatGBP } from '../utils/calculations';
import { cn } from '@/lib/utils';

const ROW_LIMIT = 50;
const MAX_PILLS = 6;
const WIDE = 'hidden sm:table-cell';
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export default function MerchantsSurface() {
  const { mockTransactions, bankAccounts, hasLoaded, unloaded, dismissedSuggestions } = useFinanceData();
  const { ledger } = useSpendingLedger();
  const today = toISODate(new Date());
  const merchantLogos = useMerchantLogos();
  const years = useMemo(() => spendYears(ledger, today), [ledger, today]);
  const [picked, setPicked] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [dossier, setDossier] = useState<string | null>(null);
  const year = picked !== null && years.includes(picked) ? picked : years[0];
  const cardIds = useMemo(() => cardAccountIdsOf(bankAccounts), [bankAccounts]);
  const data = useMemo(() => (year === undefined ? null : merchantSpendByYear(ledger, year, cardIds, dismissedSuggestions)), [ledger, year, cardIds, dismissedSuggestions]);

  if (!data || year === undefined) {
    if (!hasLoaded) {
      return (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading merchants">
          <Skeleton className="h-8 w-48 rounded-lg" />
          {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
        </div>
      );
    }
    return (
      <p className="font-sans text-sm text-muted-foreground">
        {unloaded.includes('transactions') ? 'Transactions did not load. Reload to try again.' : 'No spending recorded yet.'}
      </p>
    );
  }

  const yearOptions = years.map(y => ({ key: String(y), label: String(y) }));
  const rows = showAll ? data.merchants : data.merchants.slice(0, ROW_LIMIT);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-sans text-lg font-semibold">Merchants</h2>
        {years.length > MAX_PILLS ? (
          <Select value={String(year)} onValueChange={v => { setPicked(Number(v)); setShowAll(false); }}>
            <SelectTrigger aria-label="Year" className="h-11 w-28 font-mono text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              {yearOptions.map(o => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <PillSwitch label="Year" options={yearOptions} value={String(year)} onChange={v => { setPicked(Number(v)); setShowAll(false); }} />
        )}
      </div>

      <p className="font-sans text-sm text-muted-foreground tabular-nums">
        <b className="font-mono font-semibold text-foreground">{formatGBP(data.total)}</b> at {data.merchantCount} merchants in {year}
        {data.previousTotal > 0 && ` (${formatGBP(data.previousTotal)} in ${year - 1})`}
      </p>

      <table className="w-full table-fixed text-sm tabular-nums">
        <thead>
          <tr className="text-right text-xs text-muted-foreground">
            <th scope="col" className="w-8 py-2 text-left font-normal">#</th>
            <th scope="col" className="py-2 pl-2 text-left font-normal">Merchant</th>
            <th scope="col" className={cn('w-28 py-2 pl-3 text-left font-normal', WIDE)}>Category</th>
            <th scope="col" className={cn('w-14 py-2 pl-3 font-normal', WIDE)}>Visits</th>
            <th scope="col" className={cn('w-20 py-2 pl-3 font-normal', WIDE)}>Average</th>
            <th scope="col" className="w-28 py-2 pl-3 font-normal">Spent <span className="block">% of spending</span></th>
            <th scope="col" className="w-20 whitespace-nowrap py-2 pl-3 font-normal">vs {year - 1}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, i) => (
            <tr
              key={m.slug}
              onClick={() => setDossier(m.slug)}
              className={cn('cursor-pointer border-t border-border text-right hover:bg-muted/30')}
            >
              <td className="py-2 text-left text-muted-foreground">{i + 1}</td>
              <th scope="row" className="py-2 pl-2 text-left font-normal">
                <button
                  type="button"
                  aria-label={`Open history for ${m.label}`}
                  onClick={e => { e.stopPropagation(); setDossier(m.slug); }}
                  className={cn('flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md text-left [@media(pointer:coarse)]:min-h-11', focus)}
                >
                  <MerchantAvatar
                    merchant={m.label}
                    fallbackName={m.label}
                    isIncome={false}
                    cachedLogo={merchantLogos.get(m.slug)}
                  />
                  <span className="truncate" title={m.label}>{m.label}</span>
                </button>
              </th>
              <td className={cn('truncate py-2 pl-3 text-left text-muted-foreground', WIDE)} title={m.topCategory}>{m.topCategory}</td>
              <td className={cn('py-2 pl-3 text-muted-foreground', WIDE)}>{m.visits}</td>
              <td className={cn('py-2 pl-3 text-muted-foreground', WIDE)}>{formatGBP(m.average)}</td>
              <td className="py-2 pl-3">
                <span className="font-bold">{formatGBP(m.spend)}</span>{' '}
                <span className="text-xs text-muted-foreground">{m.sharePercent}%</span>
              </td>
              <td className="whitespace-nowrap py-2 pl-3 text-muted-foreground">
                {m.changePercent !== null
                  ? `${m.changePercent > 0 ? '+' : ''}${m.changePercent}%`
                  : m.previousSpend === 0 ? 'new' : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {data.peopleSpend > 0 && (
        <p className="font-sans text-xs text-muted-foreground">
          Payments to people ({formatGBP(data.peopleSpend)}, {data.peopleCount} {data.peopleCount === 1 ? 'person' : 'people'}) are left out.{' '}
          <Link to={pathForIncome('people')} className={cn('inline-flex min-h-11 items-center rounded-sm underline underline-offset-2', focus)}>See People.</Link>
        </p>
      )}

      {data.merchants.length > ROW_LIMIT && (
        <Button variant="ghost" className="min-h-11 self-start" onClick={() => setShowAll(v => !v)}>
          {showAll ? 'Show fewer' : `Show all ${data.merchants.length}`}
        </Button>
      )}

      <MerchantDossierDialog
        merchantName={dossier}
        onOpenChange={open => { if (!open) setDossier(null); }}
        transactions={mockTransactions}
        bankAccounts={bankAccounts}
      />
    </div>
  );
}
