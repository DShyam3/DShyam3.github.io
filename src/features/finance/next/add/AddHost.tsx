import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, CreditCard, FileUp, Palmtree, Receipt, Target, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PillCardContent } from '@/components/ui/pill-card';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import type { ImportedInvestmentActivity, ImportedInvestmentHolding, InvestmentImportProvider } from '@/lib/finance';
import { toISODate } from '@/lib/finance/dates';
import { parseQuickPayment } from '@/lib/finance/quick-entry';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import type { MockTransaction } from '../../finance-types';
import { pathForTab } from '../../surfaces';
import { formatGBP } from '../../utils/calculations';
import { pathForIncome } from '../income/paths';
import { useThings } from '../links/context';
import { PRESS } from '../links/pieces';
import { keyOf } from '../links/things';
import { AddPaymentSheet, PlainSelect } from '../spending/AddPaymentSheet';
import { CategorySelect, useCategoryOptions } from '../spending/CategorySelect';
import { dayLabel, signedGBP } from '../today/today-model';
import { isShop, lastAccountOf, lastCategoryOf, sortFile } from './add-model';
import { useFileDrop } from './useFileDrop';

// Only opened to import, and the payslip one carries the PDF reader.
const StatementImportDialog = lazy(() => import('../../components/StatementImportDialog').then(m => ({ default: m.StatementImportDialog })));
const InvestmentImportDialog = lazy(() => import('../../components/InvestmentImportDialog').then(m => ({ default: m.InvestmentImportDialog })));
const PayslipImport = lazy(() => import('./PayslipImport'));

export type ImportHoldings = (
  holdings: ImportedInvestmentHolding[], activities: ImportedInvestmentActivity[], accountId: string, provider: InvestmentImportProvider,
) => Promise<boolean>;

type Opened =
  | { what: 'menu' | 'payment' }
  | { what: 'statement'; file: File }
  | { what: 'payslip'; files: File[] }
  | { what: 'investment'; file: File; provider: InvestmentImportProvider };

const ACCEPT = '.pdf,.csv,.ofx,.qfx,application/pdf,text/csv,text/plain';

/** Every way of putting something into Finance, behind one button: a typed line, a form, or a file dropped anywhere. */
export function AddHost({ asked, onImportHoldings }: {
  /** A new one each time Add is pressed, with the day a payment was made if it was pressed on one. */
  asked: { day?: string } | null;
  onImportHoldings: ImportHoldings;
}) {
  const { mockTransactions, bankAccounts, goals, unloaded } = useFinanceData();
  const { updateTransactions, openThing } = useThings();
  const { toast } = useToast();
  const categories = useCategoryOptions();
  const [opened, setOpened] = useState<Opened | null>(null);
  // Kept while the card shrinks away, and new for each opening, so every form starts empty.
  const [run, setRun] = useState(0);
  const open = (next: Opened) => { setOpened(next); setRun(n => n + 1); };
  const [answered, setAnswered] = useState(asked);
  if (answered !== asked) {
    setAnswered(asked);
    if (asked) open({ what: 'menu' });
  }
  // The notice outlives this draw, and the page may have changed by the time it is pressed.
  const navigate = useNavigate();
  const openLatest = useRef(openThing);
  const goLatest = useRef(navigate);
  useEffect(() => { openLatest.current = openThing; goLatest.current = navigate; }, [openThing, navigate]);
  // An import can end after its card is gone, and must not close the one open by then.
  const close = (stay: boolean) => { if (!stay) setOpened(now => (now === opened ? null : now)); };
  /** With no list of payments, a new one could not be saved, nor a statement checked against what is already here. */
  const noPayments = () => {
    if (!unloaded.includes('transactions')) return false;
    toast({ title: 'Your payments did not load', description: 'Nothing was added. Reload the page and try again.', variant: 'destructive' });
    return true;
  };

  const takeFiles = async (files: readonly File[]) => {
    const pdfs = files.filter(file => /\.pdf$/i.test(file.name));
    const file = files[0];
    if (!file) return;
    // Payslips go in together, and tables one at a time.
    const left = pdfs.length > 0 ? files.length - pdfs.length : files.length - 1;
    if (left > 0) toast({ title: `${left} ${left === 1 ? 'file was' : 'files were'} not added`, description: pdfs.length > 0 ? 'Payslips are being added. Add the other files after.' : `Only ${file.name} was opened. Add statements and broker files one at a time.` });
    if (pdfs.length > 0) return open({ what: 'payslip', files: pdfs });
    // Enough to know it by; the import itself reads it all and says if it is too big.
    const kind = sortFile(file.name, await file.slice(0, 200_000).text().catch(() => ''));
    if (kind?.what === 'statement') { if (!noPayments()) open({ what: 'statement', file }); }
    else if (kind?.what === 'investment') open({ what: 'investment', file, provider: kind.provider });
    else toast({ title: `${file.name} was not added`, description: 'Finance reads bank statements (CSV or OFX), payslip PDFs and broker CSVs.', variant: 'destructive' });
  };
  // Not over another open form, which it would cover half filled in.
  const over = useFileDrop(files => { void takeFiles(files); }, () => opened?.what === 'menu' || !document.querySelector('[role="dialog"], [role="alertdialog"]'));

  const add = (payment: MockTransaction) => {
    if (noPayments()) return;
    setOpened(null);
    // A save that fails says so itself.
    void updateTransactions([payment, ...mockTransactions], { now: true }).then(saved => saved && toast({
      title: 'Payment added',
      description: `${payment.name}, ${signedGBP(-payment.amount, true)}, ${dayLabel(payment.date, toISODate(new Date()))}`,
      action: { label: 'Open', onClick: () => openLatest.current(keyOf('payment', payment.id)) },
    }));
  };

  const imported = (count: number) => toast({
    title: `${count.toLocaleString('en-GB')} ${count === 1 ? 'payment' : 'payments'} added`,
    action: { label: 'File them', onClick: () => goLatest.current(pathForTab('review')) },
  });

  return (
    <>
      <Sheet open={opened?.what === 'menu'} onOpenChange={close}>
        <PillCardContent>
          <SheetHeader>
            <SheetTitle>Add</SheetTitle>
            <SheetDescription className="sr-only">Type a payment, pick what to add, or choose a file.</SheetDescription>
          </SheetHeader>
          <AddMenu key={run} day={asked?.day} onAdd={add} onPayment={() => { if (!noPayments()) open({ what: 'payment' }); }} onFiles={files => { void takeFiles(files); }} onLeave={() => setOpened(null)} />
        </PillCardContent>
      </Sheet>
      <AddPaymentSheet key={`payment-${run}`} day={asked?.day} open={opened?.what === 'payment'} onOpenChange={close} onAdd={add} categories={categories} bankAccounts={bankAccounts} goals={goals} />
      <Suspense fallback={null}>
        {opened?.what === 'statement' && (
          <StatementImportDialog key={run} open onOpenChange={close} file={opened.file} transactions={mockTransactions} bankAccounts={bankAccounts} formatGBP={formatGBP} onImport={(list, count) => { void updateTransactions(list, { now: true }).then(saved => saved && imported(count)); }} />
        )}
        {opened?.what === 'investment' && (
          <InvestmentImportDialog key={run} open onOpenChange={close} file={opened.file} fileProvider={opened.provider} bankAccounts={bankAccounts} formatGBP={formatGBP} onImport={onImportHoldings} />
        )}
        {opened?.what === 'payslip' && <PayslipImport key={run} onOpenChange={close} files={opened.files} />}
      </Suspense>
      {over && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-3 z-[60] grid place-items-center rounded-3xl border-2 border-dashed border-primary bg-background/80">
          <span className="flex items-center gap-3 rounded-full bg-card px-6 py-4 font-medium shadow-raised"><FileUp className="size-5" />Drop to add</span>
        </div>
      )}
    </>
  );
}

function AddMenu({ day, onAdd, onPayment, onFiles, onLeave }: {
  /** Typed payments are for this day unless they name another. */
  day?: string;
  onAdd: (payment: MockTransaction) => void;
  onPayment: () => void;
  onFiles: (files: File[]) => void;
  onLeave: () => void;
}) {
  const { mockTransactions, bankAccounts } = useFinanceData();
  const { addBill } = useThings();
  const navigate = useNavigate();
  const categories = useCategoryOptions();
  const picker = useRef<HTMLInputElement>(null);
  const [line, setLine] = useState('');
  const [category, setCategory] = useState('');
  const [account, setAccount] = useState(() => lastAccountOf(mockTransactions, bankAccounts) ?? 'none');
  const today = toISODate(new Date());
  const read = useMemo(() => parseQuickPayment(line, today, name => isShop(name, mockTransactions), day), [line, day, today, mockTransactions]);
  const guess = useMemo(
    () => (read ? lastCategoryOf(read.name, read.moneyIn, mockTransactions) || (read.moneyIn ? 'Income' : 'Other') : ''),
    [read, mockTransactions],
  );
  const openAccounts = useMemo(() => bankAccounts.filter(a => !a.closedOn), [bankAccounts]);

  const add = () => {
    if (!read) return;
    onAdd({
      id: `manual-${Date.now()}`,
      name: read.name,
      amount: read.moneyIn ? -read.amount : read.amount,
      category: category || guess,
      date: read.date,
      isReviewed: true,
      isRecurring: false,
      bankAccountId: account === 'none' ? undefined : account,
    });
  };
  const goTo = (path: string) => { onLeave(); navigate(`${path}?add=1`); };
  const kinds: { label: string; icon: ComponentType<{ className?: string }>; go: () => void }[] = [
    { label: 'Payment', icon: Receipt, go: onPayment },
    { label: 'Bill', icon: CalendarDays, go: () => { onLeave(); addBill(); } },
    { label: 'Goal', icon: Target, go: () => goTo(pathForTab('goals')) },
    { label: 'Account', icon: Wallet, go: () => goTo(pathForTab('accounts')) },
    { label: 'Debt', icon: CreditCard, go: () => goTo(pathForTab('debts')) },
    { label: 'Day off', icon: Palmtree, go: () => goTo(pathForIncome('leave')) },
  ];

  return (
    <>
      <form className="flex flex-col gap-4" onSubmit={e => { e.preventDefault(); add(); }}>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {day && day !== today ? `Type a payment for ${dayLabel(day, today)}` : 'Type a payment'}
          <Input value={line} onChange={e => setLine(e.target.value)} placeholder={day && day !== today ? '12.50 coffee' : '12.50 coffee yesterday'} autoComplete="off" enterKeyHint="done" maxLength={200} className="min-h-12 text-base text-foreground" />
        </label>
        {/* Always there, or the first reading would not be spoken. */}
        <p aria-live="polite" className="sr-only">{read && `${read.name}, ${read.moneyIn ? 'money in ' : ''}${formatGBP(read.amount)}, ${dayLabel(read.date, today)}`}</p>
        {read && (
          <div className="flex flex-col gap-4 rounded-xl bg-well p-4">
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <b className="block truncate">{read.name}</b>
                <span className="text-sm text-muted-foreground">{dayLabel(read.date, today)}{read.moneyIn && ' · money in'}</span>
              </span>
              <span className={cn('shrink-0 text-xl font-medium tabular-nums', read.moneyIn && 'text-positive')}>{read.moneyIn ? signedGBP(read.amount, true) : formatGBP(read.amount)}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground"><span>Category</span><CategorySelect label="Category" value={category || guess} onChange={setCategory} options={categories} like={{ text: read.name, moneyIn: read.moneyIn }} /></div>
              <PlainSelect label="Account" value={account} onChange={setAccount} none="No account" options={openAccounts} />
            </div>
            <Button type="submit">Add payment</Button>
          </div>
        )}
      </form>
      <div className="grid grid-cols-3 gap-2">
        {kinds.map(({ label, icon: Icon, go }) => (
          <button key={label} type="button" onClick={go} className={cn('flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-xl bg-well text-sm font-medium', PRESS)}>
            <Icon className="size-5 text-muted-foreground" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => picker.current?.click()} className={cn('flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-input px-4 text-center', PRESS)}>
        <span className="flex items-center gap-2 text-sm font-medium"><FileUp className="size-4" aria-hidden="true" />Choose a file, or drop one anywhere</span>
        <span className="text-xs text-muted-foreground">Bank statement, payslip or broker export</span>
      </button>
      <input ref={picker} type="file" multiple accept={ACCEPT} aria-label="File to add" className="hidden" onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; onFiles(files); }} />
    </>
  );
}
