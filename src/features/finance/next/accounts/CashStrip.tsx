import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { pathForTab } from '../../surfaces';
import { FIGURE, Label, Leading, Press } from '../ui';
import { pounds, wholeCash } from './accounts-model';

/** Cash less everything owed on cards and overdrafts. Loans, shares and pensions are not cash, so they are not here. */
export function CashStrip({ className }: { className?: string }) {
  const { bankAccounts } = useFinanceData();
  const { cash, owed, net } = wholeCash(bankAccounts);
  const navigate = useNavigate();
  // The hash opens it where it is folded, and scrolls to it.
  const toCredit = () => navigate({ search: window.location.search, hash: 'your-credit' }, { replace: true });
  // Cash is the accounts listed under it. What is owed on cards is in Your credit, further down, and what is left is what the forecast starts from.
  const credit = bankAccounts.some(a => a.type === 'credit' && !a.closedOn) ? { onOpen: toCredit } : {};
  const parts = [['', '', 'Cash', cash, cash > 0 && 'text-positive', {}], ['−', 'less', 'Owed', owed, owed > 0 && 'text-destructive', credit], ['=', 'leaves', 'Net cash', net, net < 0 && 'text-destructive', { to: pathForTab('forecast') }]] as const;
  return (
    <div role="group" aria-label="Cash" className={cn('min-w-0 [container-type:inline-size]', className)}>
      <div className="flex flex-wrap justify-between gap-x-1 gap-y-2">
        {parts.map(([sign, said, name, amount, tone, leads]) => (
          <p key={name} className="flex items-end gap-[2.5cqi] whitespace-nowrap">
            {sign && <span className="pb-px text-muted-foreground"><span aria-hidden="true">{sign}</span><span className="sr-only">{said}</span></span>}
            <Press {...leads} plain="flex flex-col" className="flex min-h-11 flex-col rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex items-center"><Label>{name}</Label>{Object.keys(leads).length > 0 && <Leading className="size-3" />}</span><span className={cn(FIGURE, 'text-[clamp(0.9375rem,4.8cqi,1.375rem)]', tone)}>{pounds(amount)}</span></Press>
          </p>
        ))}
      </div>
    </div>
  );
}
