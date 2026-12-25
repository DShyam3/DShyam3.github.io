import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { FIGURE, Label } from '../ui';
import { pounds, wholeCash } from './accounts-model';

/** Cash less everything owed on cards and overdrafts. Loans, shares and pensions are not cash, so they are not here. */
export function CashStrip({ className }: { className?: string }) {
  const { bankAccounts } = useFinanceData();
  const { cash, owed, net } = wholeCash(bankAccounts);
  const parts = [['', '', 'Cash', cash, false], ['−', 'less', 'Owed', owed, owed > 0], ['=', 'leaves', 'Net cash', net, net < 0]] as const;
  return (
    <div role="group" aria-label="Cash" className={cn('min-w-0 [container-type:inline-size]', className)}>
      <div className="flex flex-wrap justify-between gap-x-1 gap-y-2">
        {parts.map(([sign, said, name, amount, red]) => (
          <p key={name} className="flex items-end gap-[2.5cqi] whitespace-nowrap">
            {sign && <span className="pb-px text-muted-foreground"><span aria-hidden="true">{sign}</span><span className="sr-only">{said}</span></span>}
            <span className="flex flex-col"><Label>{name}</Label><span className={cn(FIGURE, 'text-[clamp(0.9375rem,4.8cqi,1.375rem)]', red && 'text-destructive')}>{pounds(amount)}</span></span>
          </p>
        ))}
      </div>
    </div>
  );
}
