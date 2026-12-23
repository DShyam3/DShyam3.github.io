/**
 * Student loan: how yours ends and what it costs until then, with a simulator
 * for any loan at all on a page of its own.
 *
 * A student loan is its own section because it is not repaid like a debt. It
 * is a share of pay above a threshold, it grows while you study, and whatever
 * is left is written off -- so the question worth asking first is how it ends,
 * not when it is cleared.
 *
 * Both views run the same engine, `simulateStudentLoan`, which is pure and
 * tested. Yours starts from the latest verified statement and your salary
 * today; the simulator starts from nothing but what you type. What the engine
 * cannot know -- RPI, the interest cap, inflation -- is shared by both, and
 * can be seen and changed, because a projection whose assumptions you cannot
 * see is a guess.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { Debt } from '@/features/finance/finance-types';
import { cn } from '@/lib/utils';
import { DebtFormDialog } from '../components/DebtFormDialog';
import { useFinanceData } from '../FinanceDataContext';
import { yearsFromDraws } from '../next/loan/loan-model';
import { MyLoan } from '../next/loan/MyLoan';
import { newSimulatedLoan, Simulator, type SimulatedLoan } from '../next/loan/Simulator';
import { useAssumptions } from '../next/loan/useAssumptions';
import { planOf } from '../next/loan/useMyLoan';
import { CARD } from '../next/ui';
import { pathForTab } from '../surfaces';
import { isStudentLoanDebt } from '../useDebtMutations';

export default function StudentLoanSurface() {
  const { debts, settings } = useFinanceData();
  const loans = useMemo(() => debts.filter(isStudentLoanDebt), [debts]);
  const [loanId, setLoanId] = useState<string | null>(null);
  const loan = loans.find(l => l.id === loanId) ?? loans[0] ?? null;

  const [params] = useSearchParams();
  const simulating = params.get('view') === 'simulator';
  const [real, setReal] = useState(false);
  const [form, setForm] = useState<{ open: boolean; debt: Debt | null }>({ open: false, debt: null });
  const guesses = useAssumptions();
  const [sim, setSim] = useState<SimulatedLoan>(newSimulatedLoan);

  // Back from the simulator lands on the row that led there.
  const simulatorRef = useRef<HTMLAnchorElement>(null);
  const wasSimulating = useRef(simulating);
  useEffect(() => {
    if (wasSimulating.current && !simulating) simulatorRef.current?.focus();
    wasSimulating.current = simulating;
  }, [simulating]);

  const fillFrom = (mine: Debt) => {
    const borrowed = yearsFromDraws(mine.draws ?? []);
    setSim(s => ({
      ...s,
      ...borrowed,
      plan: planOf(mine, settings.studentLoanPlan),
      salary: String(settings.grossSalary || ''),
    }));
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 [container-type:inline-size]">
      {simulating ? (
        <Simulator backTo={pathForTab('student-loan')} sim={sim} onSim={patch => setSim(s => ({ ...s, ...patch }))} onUseMine={loan ? () => fillFrom(loan) : undefined} guesses={guesses} real={real} onReal={setReal} />
      ) : loan ? (
        <>
          {loans.length > 1 && (
            <div role="group" aria-label="Loan" className="flex flex-wrap gap-2">
              {loans.map(l => (
                <Button key={l.id} variant={l.id === loan.id ? 'default' : 'secondary'} aria-pressed={l.id === loan.id} onClick={() => setLoanId(l.id)} className="max-w-full rounded-full">
                  <span className="truncate">{l.name}</span>
                </Button>
              ))}
            </div>
          )}
          <MyLoan key={loan.id} loan={loan} guesses={guesses} real={real} onReal={setReal} onEdit={() => setForm({ open: true, debt: loan })} simulatorRef={simulatorRef} />
        </>
      ) : (
        <section aria-label="Student loan" className={cn(CARD, 'flex max-w-xl flex-col gap-4 p-4 sm:p-6')}>
          <div>
            <p className="m-0 text-2xl font-medium tracking-tight">No student loan yet</p>
            <p className="m-0 text-sm text-muted-foreground">Add one to see when it ends.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="rounded-full" onClick={() => setForm({ open: true, debt: null })}>Add student loan</Button>
            <Button variant="secondary" className="rounded-full" asChild><Link ref={simulatorRef} to={{ search: '?view=simulator' }}>Simulator</Link></Button>
          </div>
        </section>
      )}
      <DebtFormDialog open={form.open} onOpenChange={open => setForm(f => ({ ...f, open }))} kind="student" debt={form.debt} onSaved={d => setLoanId(d.id)} />
    </div>
  );
}
