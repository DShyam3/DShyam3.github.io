import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/format-date';
import { checkPayslip, findDuplicatePayslip, totalDeductions, type Payslip } from '@/lib/finance/payslip';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { formatGBP } from '../../utils/calculations';
import { draftOf, parseMoney, payslipFromDraft, type PayslipDraft, type PayslipMoneyKey } from './payslips-model';
import { Group, Row, aria } from './SetupSheet';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BUTTON = cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm', FOCUS);
const TAKEN_OFF: { key: PayslipMoneyKey; label: string }[] = [
  { key: 'incomeTax', label: 'Income tax' },
  { key: 'nationalInsurance', label: 'National Insurance' },
  { key: 'pensionEmployee', label: 'Your pension' },
  { key: 'studentLoan', label: 'Student loan' },
  { key: 'otherDeductions', label: 'Other' },
];

/** What the sheet edits: a stored payslip, or a new one typed in. */
export type PayslipTarget = Payslip | 'new';

function PayslipBody({ target, onClose, onSwitch, onDelete }: {
  target: PayslipTarget;
  onClose: () => void;
  onSwitch: (p: Payslip) => void;
  onDelete: (p: Payslip) => void;
}) {
  const { payslips, savePayslip } = useFinanceData();
  const { toast } = useToast();
  const editing = target === 'new' ? null : target;
  const [draft, setDraft] = useState<PayslipDraft>(() => draftOf(editing, new Date().toLocaleDateString('en-CA')));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // A new id once, so a retried save after a failure updates the same row.
  const [newId] = useState(() => `payslip_${Date.now()}`);

  const result = useMemo(
    () => payslipFromDraft(draft, {
      id: editing?.id ?? newId,
      storagePath: editing?.storagePath,
      notes: editing?.notes,
      lines: editing?.lines,
    }),
    [draft, editing, newId],
  );
  const payslip = result.payslip;
  // Typed-in mistakes show at once; a field left blank only once Save is pressed.
  const errorFor = (key: keyof PayslipDraft) => (tried || draft[key] !== '' ? result.errors?.[key] : undefined);
  // From the draft, not the parsed payslip, so the warning shows before any figure is typed.
  const duplicate = useMemo(
    () => findDuplicatePayslip(payslips, {
      payDate: draft.payDate,
      employer: draft.employer.trim() || undefined,
      gross: parseMoney(draft.gross) ?? 0,
      net: parseMoney(draft.net) ?? 0,
      excludeId: editing?.id,
    }),
    [payslips, draft.payDate, draft.employer, draft.gross, draft.net, editing?.id],
  );
  const check = payslip ? checkPayslip(payslip) : null;
  const set = (key: keyof PayslipDraft) => (value: string) => setDraft(d => ({ ...d, [key]: value }));

  const save = async () => {
    setTried(true);
    if (!payslip || duplicate || saving) return;
    setSaving(true);
    try {
      // A failed save has its own toast; the sheet stays open to try again.
      if (await savePayslip(payslip) === 'saved') {
        toast({ title: editing ? 'Payslip saved' : 'Payslip added' });
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const money = (key: PayslipMoneyKey, label: string, msg?: string) => {
    const id = `payslip-${key}`;
    const error = errorFor(key);
    return (
      <Row key={key} label={label} htmlFor={id} msg={error ?? msg} error={!!error}>
        <span className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">£</span>
          <Input
            {...aria(id, msg, error)}
            inputMode="decimal"
            placeholder="0"
            value={draft[key]}
            onChange={e => set(key)(e.target.value)}
            className="min-h-11 w-36 pl-7 text-right tabular-nums"
          />
        </span>
      </Row>
    );
  };

  return (
    <>
      <SheetHeader className="pr-10 text-left">
        <SheetTitle>{editing ? 'Edit payslip' : 'Add a payslip'}</SheetTitle>
        <SheetDescription>
          {editing ? 'Correct any figure to match the payslip.' : 'Type the figures as the payslip shows them.'}
        </SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [container-type:inline-size]">
        <Group title="PAID">
          <Row label="Pay date" htmlFor="payslip-date" msg={errorFor('payDate')} error>
            <Input {...aria('payslip-date', undefined, errorFor('payDate'))} type="date" value={draft.payDate} onChange={e => set('payDate')(e.target.value)} className="min-h-11 w-auto" />
          </Row>
          <Row label="Employer" htmlFor="payslip-employer">
            <Input id="payslip-employer" value={draft.employer} onChange={e => set('employer')(e.target.value)} placeholder="Optional" className="min-h-11 min-w-0 flex-1" />
          </Row>
        </Group>
        {duplicate && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-chart-4/10 px-4 py-2 text-sm">
            <span className="min-w-0">
              Already added for {formatDate(duplicate.payDate)}{duplicate.employer ? ` (${duplicate.employer})` : ''}.
            </span>
            <button type="button" onClick={() => onSwitch(duplicate)} className={cn(BUTTON, 'px-2 font-bold text-primary')}>
              Edit that one
            </button>
          </div>
        )}
        <Group title="PAY">
          {money('gross', 'Gross pay')}
          {money('pensionEmployer', 'Employer pension', 'Paid in on top, not taken off your pay')}
        </Group>
        <Group title="TAKEN OFF">
          {TAKEN_OFF.map(f => money(f.key, f.label))}
        </Group>
        <Group title="TAKE-HOME">
          {money('net', 'Take-home')}
        </Group>
        {check && payslip && payslip.gross > 0 && (
          <p role="status" className={cn('text-sm', check.reconciles ? 'text-muted-foreground' : 'text-chart-4')}>
            {formatGBP(payslip.gross)} less {formatGBP(totalDeductions(payslip))} taken off is {formatGBP(check.expectedNet)}
            {check.reconciles
              ? ', which matches take-home.'
              : `, not the ${formatGBP(check.statedNet)} take-home: ${formatGBP(Math.abs(check.difference))} apart. You can still save it.`}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {editing && (
          <button type="button" disabled={saving} onClick={() => onDelete(editing)} className={cn(BUTTON, 'text-chart-5 hover:bg-muted')}>
            Delete
          </button>
        )}
        <button type="button" disabled={saving} onClick={onClose} className={cn(BUTTON, 'ml-auto text-muted-foreground')}>
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !!duplicate}
          className={cn(BUTTON, 'bg-primary px-5 font-bold text-primary-foreground disabled:opacity-50')}
        >
          {saving ? 'Saving' : 'Save'}
        </button>
      </div>
    </>
  );
}

/** Add a payslip by hand, or correct one: the figures, its date and employer. */
export function PayslipSheet({ target, onOpenChange, onSwitch, onDelete }: {
  target: PayslipTarget | null;
  onOpenChange: (open: boolean) => void;
  /** Opens another payslip in the sheet: the one this would duplicate. */
  onSwitch: (p: Payslip) => void;
  onDelete: (p: Payslip) => void;
}) {
  // A new key per opening or payslip remounts the body, so its draft starts from
  // what is stored. The last target stays on screen while the sheet slides out.
  const [seen, setSeen] = useState<{ target: PayslipTarget | null; last: PayslipTarget | null; key: number }>({ target: null, last: null, key: 0 });
  if (target !== seen.target) setSeen({ target, last: target ?? seen.last, key: seen.key + (target === null ? 0 : 1) });
  const shown = target ?? seen.last;

  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-4 sm:max-w-lg">
        {shown !== null && (
          <PayslipBody key={seen.key} target={shown} onClose={() => onOpenChange(false)} onSwitch={onSwitch} onDelete={onDelete} />
        )}
      </SheetContent>
    </Sheet>
  );
}
