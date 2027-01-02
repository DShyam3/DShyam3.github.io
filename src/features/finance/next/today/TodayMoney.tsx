import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Eye, EyeOff } from '@/components/ui/icons';
import { TodayList, TodayRow } from '@/features/today/pieces';
import { formatDayMonth } from '@/lib/format-date';
import { useFinanceData } from '../../FinanceDataContext';
import { FinanceCard, FinancePartFailed, FinancePartLoading } from '../../FinancePartStates';
import { pathForTab } from '../../surfaces';
import { useHiddenFigures } from '../../useHiddenFigures';
import { trueLayerConnectionQuery } from '../../useTrueLayer';
import { coversAllProfileData } from '../../unloaded-tables';
import { formatGBP } from '../../utils/calculations';
import { keyOf } from '../links/things';
import { useReviewLists } from '../spending/useReviewLists';
import { comingMoney, untilLabel, type ComingBill } from './today-model';
import { useNeedsYou } from './useNeedsYou';
import { useSafeToSpend } from './useSafeToSpend';

/** Rows of each list before the rest is a press away, in Finance. */
const FEW = 3;

const UNAVAILABLE = {
  no_cash_account: 'Add a current account to see what is coming.',
  unknown_balance: 'A current account has no balance to work from.',
  invalid_window: 'The coming days could not be worked out.',
};

/** Finance's card on the site's Today page: the next pay, the week's bills, and the first things Finance asks about. */
export default function TodayMoney() {
  const { hasLoaded, unloaded, profileLoadState, retryProfiles, retryUnloaded, refreshIfStale } = useFinanceData();
  // As on Finance's own page: the rows may be from hours ago.
  useEffect(() => {
    refreshIfStale(10 * 60_000);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening.
  }, []);
  if (profileLoadState === 'error') return <FinancePartFailed onRetry={() => void retryProfiles()} />;
  if (!hasLoaded) return <FinancePartLoading />;
  if (coversAllProfileData(unloaded)) return <FinancePartFailed onRetry={() => void retryUnloaded()} />;
  return <ComingMoney />;
}

function ComingMoney() {
  const { profiles, profileId, unloaded, retryUnloaded } = useFinanceData();
  const { data: bank } = useQuery(trueLayerConnectionQuery);
  const spend = useSafeToSpend();
  const { forecast, notReady, today } = spend;
  const { items } = useNeedsYou(useReviewLists(true), bank?.connections, spend);
  const figures = useHiddenFigures();
  const { pay, bills } = comingMoney(forecast, today);
  const profile = profiles.length > 1 ? profiles.find(p => p.id === profileId)?.name : undefined;
  const when = (bill: ComingBill) => (bill.late ? `${formatDayMonth(bill.date)}, not confirmed paid` : `Due ${untilLabel(bill.date, today)}`);
  const more = Math.max(0, bills.length - FEW);

  return (
    <FinanceCard aside={figures.supported && (
      <Button variant="ghost" size="icon" onClick={figures.toggle} aria-label={figures.hidden ? 'Show figures' : 'Hide figures'} title={figures.hidden ? 'Show figures' : 'Hide figures'}>
        {figures.hidden ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    )}>
      {profile && <p className="text-xs text-muted-foreground">{profile}</p>}
      {notReady ? (
        <p role="alert" className="text-sm text-muted-foreground">{notReady}, so bills and pay are left out.</p>
      ) : forecast.available === false ? (
        <p className="text-sm text-muted-foreground">{UNAVAILABLE[forecast.reason]}</p>
      ) : (
        <>
          <TodayList>
            {pay && <TodayRow to="/finance/income" title="Next pay" detail={untilLabel(pay.date, today).replace(/^t/, 'T')} end={`+${formatGBP(pay.amount)}`} />}
            {bills.slice(0, FEW).map(bill => (
              // The bill's own card, over the page that lists them all.
              <TodayRow key={`${bill.billId} ${bill.date}`} to={pathForTab('recurrings')} state={{ cards: [keyOf('bill', bill.billId)] }} title={bill.name} detail={when(bill)} alert={bill.late} end={formatGBP(bill.amount)} />
            ))}
            {more > 0 && <TodayRow to={pathForTab('recurrings')} title={`${more} more ${more === 1 ? 'bill' : 'bills'} late or due this week`} end={formatGBP(bills.slice(FEW).reduce((sum, bill) => sum + Math.round(bill.amount * 100), 0) / 100)} />}
          </TodayList>
          {bills.length === 0 && <p className="text-sm text-muted-foreground">No bills in the next 7 days.</p>}
        </>
      )}
      {items.length > 0 && (
        <div className="space-y-1 border-t border-border pt-4">
          <h3 className="text-xs text-muted-foreground">Finance asks</h3>
          <TodayList>
            {items.slice(0, FEW).map(item => <TodayRow key={item.key} to={item.to} state={item.card && { cards: [item.card] }} title={item.title} detail={item.detail} />)}
            {items.length > FEW && <TodayRow to="/finance" title={`${items.length - FEW} more in Finance`} />}
          </TodayList>
        </div>
      )}
      {unloaded.length > 0 && <Button variant="outline" className="h-11 self-start" onClick={() => void retryUnloaded()}>Some of Finance did not load. Try again</Button>}
    </FinanceCard>
  );
}
