import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Calculator } from './Calculator';
import { Leave } from './Leave';
import { Overview } from './Overview';
import { PayBreakdown } from './PayBreakdown';
import { Payslips } from './Payslips';
import { People } from './People';
import { SetupSheet } from './SetupSheet';
import { INCOME_SUBTABS, OLD_INCOME_PATH, incomeSubFromPath, pathForIncome } from './paths';

const SUBTITLES: Record<ReturnType<typeof incomeSubFromPath>, string> = {
  '': 'What you earn, what comes off, and when it lands',
  breakdown: 'Your pay, per period',
  payslips: 'Every payslip, read on this device',
  calculator: 'Try any salary. Never changes your setup',
  leave: 'Your year of leave, booked and planned',
  people: 'Who paid you, and what for',
};

/** The redesigned Income & tax page: one header, five sub tabs. */
export default function IncomePage({ onMoreSettings }: { onMoreSettings: () => void }) {
  const sub = incomeSubFromPath(useLocation().pathname);
  const [setupOpen, setSetupOpen] = useState(false);
  const onEditSetup = () => setSetupOpen(true);
  const navSub = sub === 'breakdown' ? '' : sub;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">Income &amp; tax</h1>
          <p className="text-sm text-muted-foreground">{SUBTITLES[sub]}</p>
        </div>
        <Link
          to={OLD_INCOME_PATH}
          className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Old page
        </Link>
      </header>
      <nav aria-label="Income and tax" className="-mx-1 flex gap-1 overflow-x-auto border-b border-border">
        {INCOME_SUBTABS.map(tab => {
          const active = tab.key === navSub;
          return (
            <Link
              key={tab.key || 'overview'}
              to={pathForIncome(tab.key)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-2 text-sm sm:px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active ? 'border-primary font-bold text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {sub === '' && <Overview onEditSetup={onEditSetup} />}
      {sub === 'breakdown' && <PayBreakdown />}
      {sub === 'payslips' && <Payslips />}
      {sub === 'calculator' && <Calculator />}
      {sub === 'leave' && <Leave onEditSetup={onEditSetup} />}
      {sub === 'people' && <People />}
      <SetupSheet
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onMoreSettings={() => { setSetupOpen(false); onMoreSettings(); }}
      />
    </div>
  );
}
