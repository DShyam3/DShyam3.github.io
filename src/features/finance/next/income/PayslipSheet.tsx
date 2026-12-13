import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useToast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/format-date';
import { checkPayslip, findDuplicatePayslip, totalDeductions, type Payslip } from '@/lib/finance/payslip';
import { parsedFieldCount, parsePayslipFilename, type ParsedPayslip } from '@/lib/finance/payslip-parse';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { uploadFinanceDocument } from '../../finance-storage';
import { extractPayslipFromPdf } from '../../payslip-pdf';
import { formatGBP } from '../../utils/calculations';
import { useGlobalFiguresHidden } from '../../useHiddenFigures';
import {
  PAYSLIP_MONEY, canBeNegative, draftOf, fillDraftFromRead, parseMoney, payslipFromDraft, type PayslipDraft, type PayslipMoneyKey,
} from './payslips-model';
import { Group, Row, aria } from './SetupSheet';
import { payrolledNotInPackage, type PayrolledBenefit } from './package-model';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BUTTON = cn('inline-flex min-h-11 items-center rounded-lg px-4 text-sm', FOCUS);
const TAKEN_OFF: PayslipMoneyKey[] = ['incomeTax', 'nationalInsurance', 'pensionEmployee', 'studentLoan', 'otherDeductions'];
const LABEL = Object.fromEntries(PAYSLIP_MONEY.map(f => [f.key, f.label])) as Record<PayslipMoneyKey, string>;

/** What the sheet edits: a stored payslip, or a new one typed in. */
export type PayslipTarget = Payslip | 'new';

function PayslipBody({ target, reveal, onReveal, onClose, onSwitch, onDelete, onOpenPdf }: {
  target: PayslipTarget;
  /** Figures shown in this sheet while Finance hides them; kept across Edit that one, reset on close. */
  reveal: boolean;
  onReveal: (reveal: boolean) => void;
  onClose: () => void;
  onSwitch: (p: Payslip) => void;
  onDelete: (p: Payslip) => void;
  onOpenPdf: (path: string) => void;
}) {
  const {
    payslips, savePayslip, payslipReconciliations, deletePayslipReconciliation, removeUnusedDocument, profileId,
    settings, setSettings, saveDataToSupabase,
  } = useFinanceData();
  const { toast } = useToast();
  const figuresHidden = useGlobalFiguresHidden();
  const editing = target === 'new' ? null : target;
  const [blank] = useState(() => draftOf(null, new Date().toLocaleDateString('en-CA')));
  const [draft, setDraft] = useState<PayslipDraft>(() => (editing ? draftOf(editing, blank.payDate) : blank));
  // The draft as last rendered, for a PDF read that finishes after the person typed.
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; }, [draft]);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // A new id once, so a retried save after a failure updates the same row.
  const [newId] = useState(() => `payslip_${Date.now()}`);
  // A save that returns after this body was replaced (closed, then another payslip opened) must not close that one.
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  // The chosen file, uploaded only on save so a cancelled sheet leaves nothing in the bucket.
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [readLines, setReadLines] = useState<ParsedPayslip['lines']>();
  // Kept values the PDF gives differently, offered rather than overwritten.
  const [differ, setDiffer] = useState<Partial<PayslipDraft>>({});
  // Benefits in kind the PDF says are taxed through pay, offered to the package if it lacks them.
  const [payrolled, setPayrolled] = useState<PayrolledBenefit[]>([]);
  const [adding, setAdding] = useState(false);
  const readingFile = useRef<File | null>(null);
  // Fields the person typed, which a PDF read never overwrites.
  const typed = useRef(new Set<keyof PayslipDraft>());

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
      // newId too: the list reloads before a save returns, while the sheet is still sliding out.
      excludeId: editing?.id ?? newId,
    }),
    [payslips, draft.payDate, draft.employer, draft.gross, draft.net, editing?.id, newId],
  );
  const check = payslip ? checkPayslip(payslip) : null;
  const set = (key: keyof PayslipDraft) => (value: string) => {
    typed.current.add(key);
    setDraft(d => ({ ...d, [key]: value }));
  };

  const choose = async (next: File | null) => {
    readingFile.current = next;
    setFile(next);
    setReadLines(undefined);
    setDiffer({});
    setPayrolled([]);
    setReadNote(null);
    setReading(false);
    if (!next) return;
    if (next.type !== 'application/pdf') {
      setReadNote('Images are kept, not read. Type the figures in.');
      return;
    }
    setReading(true);
    try {
      const parsed = await extractPayslipFromPdf(next);
      if (readingFile.current !== next) return;
      // The document outranks the filename wherever it found something.
      const fromName = parsePayslipFilename(next.name);
      const read = { ...parsed, payDate: parsed.payDate ?? fromName.payDate, employer: parsed.employer ?? fromName.employer };
      const fill = fillDraftFromRead(latest.current, read, typed.current, editing ? null : blank);
      setDraft(fill.draft);
      setDiffer(fill.differ);
      setReadLines(parsed.lines);
      setPayrolled(parsed.payrolledBenefits ?? []);
      setReadNote(parsedFieldCount(parsed) === 0 && !read.payDate && !read.employer
        ? 'No figures found in this PDF. Type them in.'
        : `Filled ${fill.filled} field${fill.filled === 1 ? '' : 's'} from the PDF. Check them, then save.`);
    } catch {
      if (readingFile.current !== next) return;
      // An unreadable PDF still archives; the fields are there to type into.
      setReadNote('Could not read this PDF. Type the figures in; it is still kept.');
    } finally {
      if (readingFile.current === next) setReading(false);
    }
  };

  // Only the newest payslip speaks for the current package; an old employer's benefits do not belong in it.
  const newest = !payslips.some(p => p.id !== editing?.id && p.payDate > draft.payDate);
  const missing = newest ? payrolledNotInPackage(payrolled, settings.packageBenefits ?? [], 'benefit') : [];
  const differing = Object.keys(differ) as (keyof PayslipDraft)[];
  const addToPackage = async () => {
    if (adding) return;
    setAdding(true);
    const added = payrolledNotInPackage(payrolled, settings.packageBenefits ?? [], `benefit_${Date.now()}`);
    const updated = { ...settings, packageBenefits: [...(settings.packageBenefits ?? []), ...added] };
    const saved = await saveDataToSupabase('settings', updated);
    setAdding(false);
    if (!saved) return;
    setSettings(current => current === settings ? updated : current);
    toast({ title: 'Added to your package', description: added.map(a => `${a.name}, ${formatGBP(a.amount)} a year`).join('; ') });
  };

  const save = async () => {
    setTried(true);
    if (!payslip || duplicate || saving || reading) return;
    setSaving(true);
    let uploaded: string | undefined;
    try {
      if (file && profileId) uploaded = (await uploadFinanceDocument(file, profileId)).path;
      const outcome = await savePayslip({
        ...payslip,
        storagePath: uploaded ?? payslip.storagePath,
        // Line items describe the document they were read from, so a new document drops the old ones.
        lines: readLines ?? (uploaded ? undefined : payslip.lines),
      });
      // A failed save has its own toast; the sheet stays open to try again. A file nothing points at
      // is removed, but not after a timeout, which may still commit and would lose the document.
      if (outcome !== 'saved') {
        if (uploaded && outcome === 'failed') await removeUnusedDocument(uploaded);
        return;
      }
      // Only once the row points at the new file.
      if (uploaded && editing?.storagePath && editing.storagePath !== uploaded) await removeUnusedDocument(editing.storagePath);
      // A bank match vouches for this take-home on this date; a changed one is no longer what was matched.
      const unmatched = editing
        && (editing.net !== payslip.net || editing.payDate !== payslip.payDate)
        && payslipReconciliations.some(r => r.payslipId === editing.id)
        && await deletePayslipReconciliation(editing.id);
      toast({
        title: editing ? 'Payslip saved' : 'Payslip added',
        description: unmatched ? 'Its bank match was removed, because the take-home or date changed.' : undefined,
      });
      if (live.current) onClose();
    } catch (err) {
      toast({ title: 'Could not attach the file', description: err instanceof Error ? err.message : undefined, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const money = (key: PayslipMoneyKey, msg?: string) => {
    const id = `payslip-${key}`;
    const error = errorFor(key);
    return (
      <Row key={key} label={LABEL[key]} htmlFor={id} msg={error ?? msg} error={!!error}>
        <span className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">£</span>
          <Input
            {...aria(id, msg, error)}
            // A text keypad, since iOS's decimal one has no minus for a refund.
            inputMode={canBeNegative(key) ? 'text' : 'decimal'}
            data-figure=""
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
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <SheetTitle>{editing ? 'Edit payslip' : 'Add a payslip'}</SheetTitle>
          {figuresHidden && (
            // The sheet asks for the figures to be checked, so they can be shown here without leaving it.
            <button type="button" onClick={() => onReveal(!reveal)} className={cn(BUTTON, '-ml-3 shrink-0 gap-2 px-3 text-muted-foreground hover:text-foreground')}>
              {reveal ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              {reveal ? 'Hide figures' : 'Show figures'}
            </button>
          )}
        </div>
        <SheetDescription>
          {editing ? 'Correct any figure to match the payslip.' : 'Type the figures as the payslip shows them.'}
        </SheetDescription>
      </SheetHeader>

      <div data-reveal-figures={reveal ? 'true' : undefined} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [container-type:inline-size]">
        <Group title="DOCUMENT">
          <Row label="PDF" htmlFor="payslip-file" msg={reading ? 'Reading the figures' : readNote ?? (file ? `${file.name}, kept when you save` : 'Optional. A PDF fills the figures below; nothing leaves this device until you save.')}>
            <span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
              {editing?.storagePath && !file && (
                <button type="button" onClick={() => onOpenPdf(editing.storagePath!)} className={cn(BUTTON, 'border border-border px-2')}>
                  Open
                </button>
              )}
              <label className={cn(BUTTON, 'cursor-pointer border border-border px-2 focus-within:ring-2 focus-within:ring-ring')}>
                {file || editing?.storagePath ? 'Replace' : 'Choose file'}
                <input
                  id="payslip-file"
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  className="sr-only"
                  aria-describedby="payslip-file-msg"
                  onChange={e => { void choose(e.target.files?.[0] ?? null); e.target.value = ''; }}
                />
              </label>
              {file && (
                <button type="button" onClick={() => void choose(null)} className={cn(BUTTON, 'px-2 text-muted-foreground')}>
                  Clear
                </button>
              )}
            </span>
          </Row>
        </Group>
        {differing.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-4 py-2 text-sm">
            <span className="min-w-0">
              The PDF gives a different {differing.map(k => (k === 'payDate' ? 'pay date' : k === 'employer' ? 'employer' : LABEL[k].toLowerCase())).join(', ')}.
            </span>
            <button
              type="button"
              onClick={() => { setDraft(d => ({ ...d, ...differ })); setDiffer({}); }}
              className={cn(BUTTON, 'px-2 font-bold text-primary')}
            >
              Use the PDF&rsquo;s values
            </button>
          </div>
        )}
        {missing.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-4 py-2 text-sm">
            <span className="min-w-0">
              Taxed through pay but not in your package: {missing.map(b => `${b.name} (${formatGBP(b.amount)} a year)`).join(', ')}.
            </span>
            <button type="button" disabled={adding} onClick={() => void addToPackage()} className={cn(BUTTON, 'px-2 font-bold text-primary')}>
              Add to package
            </button>
          </div>
        )}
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
          {money('gross')}
          {money('pensionEmployer', 'Paid in on top, not taken off your pay')}
        </Group>
        <Group title="TAKEN OFF">
          {TAKEN_OFF.map(key => money(key))}
        </Group>
        <Group title="TAKE-HOME">
          {money('net')}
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
          disabled={saving || reading || !!duplicate}
          className={cn(BUTTON, 'bg-primary px-5 font-bold text-primary-foreground disabled:opacity-50')}
        >
          {saving ? 'Saving' : 'Save'}
        </button>
      </div>
    </>
  );
}

/** Add a payslip by hand, or correct one: the figures, its date and employer. */
export function PayslipSheet({ target, onOpenChange, onSwitch, onDelete, onOpenPdf, onCloseAutoFocus }: {
  target: PayslipTarget | null;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes on close, when what opened the sheet has gone (the detail panel's Edit button). */
  onCloseAutoFocus?: (event: Event) => void;
  /** Opens another payslip in the sheet: the one this would duplicate. */
  onSwitch: (p: Payslip) => void;
  onDelete: (p: Payslip) => void;
  onOpenPdf: (path: string) => void;
}) {
  // A new key per opening or payslip remounts the body, so its draft starts from
  // what is stored. The last target stays on screen while the sheet slides out.
  const [seen, setSeen] = useState<{ target: PayslipTarget | null; last: PayslipTarget | null; key: number }>({ target: null, last: null, key: 0 });
  // Shown figures stay shown when Edit that one switches payslip, and hide again once the sheet closes.
  const [reveal, setReveal] = useState(false);
  if (target !== seen.target) {
    setSeen({ target, last: target ?? seen.last, key: seen.key + (target === null ? 0 : 1) });
    if (target === null) setReveal(false);
  }
  const shown = target ?? seen.last;

  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-4 sm:max-w-lg">
        {shown !== null && (
          <PayslipBody key={seen.key} target={shown} reveal={reveal} onReveal={setReveal} onClose={() => onOpenChange(false)} onSwitch={onSwitch} onDelete={onDelete} onOpenPdf={onOpenPdf} />
        )}
      </SheetContent>
    </Sheet>
  );
}
