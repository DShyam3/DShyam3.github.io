import { checkPayslip, findDuplicatePayslip, type Payslip, type PayslipLine } from './payslip';

/** The stored row with this payslip's employer and pay date, as the natural-key lookup returns it. */
export interface StoredPayslipMatch {
  id: string;
  storage_path: string | null;
  notes: string | null;
  lines: unknown;
}

export type PayslipWrite =
  | { kind: 'conflict' }
  | { kind: 'write'; id: string; storagePath: string | null; notes: string | null; lines: PayslipLine[] };

/**
 * Which row a payslip save writes, and what it keeps of that row.
 *
 * A save whose employer and pay date name a stored row lands on that row, so
 * an import's fresh ID never changes the key a bank match points at. A loaded
 * payslip edited onto another row's date and employer is refused instead: it
 * would overwrite a row not shown and leave itself unchanged. Landing on a
 * row keeps that row's document, notes and line items where the payslip
 * brings none, so an archived PDF is not orphaned; line items are kept only
 * with the document they were read from.
 */
export function resolvePayslipWrite(
  slip: Payslip,
  existing: StoredPayslipMatch | null,
  loadedIds: ReadonlySet<string>,
): PayslipWrite {
  if (existing && existing.id !== slip.id && loadedIds.has(slip.id)) return { kind: 'conflict' };
  const kept = existing && existing.id !== slip.id ? existing : null;
  const sameDocument = !slip.storagePath || slip.storagePath === kept?.storage_path;
  const keptLines = kept && sameDocument && Array.isArray(kept.lines) && kept.lines.length > 0
    ? (kept.lines as PayslipLine[])
    : [];
  return {
    kind: 'write',
    id: existing?.id ?? slip.id,
    storagePath: slip.storagePath ?? kept?.storage_path ?? null,
    notes: slip.notes ?? kept?.notes ?? null,
    lines: slip.lines?.length ? slip.lines : keptLines,
  };
}

const DEDUCTIONS = ['incomeTax', 'nationalInsurance', 'pensionEmployee', 'studentLoan', 'otherDeductions'] as const;
const FIGURES = ['gross', 'net', 'pensionEmployer', ...DEDUCTIONS] as const;

const noPay = (p: Payslip) => p.gross === 0 && p.net === 0;
export const samePay = (a: Payslip, b: Payslip): boolean =>
  !noPay(a) && Math.abs(a.gross - b.gross) < 0.01 && Math.abs(a.net - b.net) < 0.01;
const employerKey = (p: Payslip) => (p.employer ?? '').trim().toLowerCase();

/**
 * The saved payslip an imported file stands for, if any: the one an earlier
 * try saved it as, or the same date with the same employer or the same pay.
 *
 * `monthOnly` is for a date from a filename such as `2026-11_Acme.pdf`, with
 * a month and no day. Then it is the payslip of that month with the same pay, or with the
 * same employer where one side has no pay to compare. Weekly pay puts several
 * alike in a month, so it counts only when exactly one fits.
 */
export function payslipToReplace(saved: readonly Payslip[], slip: Payslip, monthOnly: boolean): Payslip | undefined {
  const own = saved.find(p => p.id === slip.id);
  if (own || !monthOnly) return own ?? findDuplicatePayslip(saved, slip);
  const fits = saved.filter(p =>
    p.payDate.slice(0, 7) === slip.payDate.slice(0, 7)
    && (samePay(p, slip) || ((noPay(p) || noPay(slip)) && employerKey(p) === employerKey(slip))));
  return fits.length === 1 ? fits[0] : undefined;
}

/** Another saved payslip with this one's date and employer, which saving this one would overwrite. */
export const payslipInTheWay = (saved: readonly Payslip[], slip: Payslip): Payslip | undefined =>
  findDuplicatePayslip(saved, { payDate: slip.payDate, employer: slip.employer, excludeId: slip.id });

/**
 * An imported payslip as it is saved. Over a saved one, only what the file
 * said is taken, so a figure typed in by hand is not zeroed by a file that
 * does not show it. Where the file's own figures add up, a deduction it does
 * not show is zero; the employer's pension is outside that sum, so it stays.
 * `path` is the new document, if it was stored.
 */
export function mergeImportedPayslip(slip: Payslip, read: ReadonlySet<string>, existing: Payslip | undefined, path?: string): Payslip {
  if (!existing) return { ...slip, storagePath: path };
  const whole = read.has('gross') && read.has('net') && checkPayslip(slip).reconciles;
  const taken = new Set<string>([...read, ...(whole ? DEDUCTIONS : [])]);
  const fromFile = Object.fromEntries(Object.entries(slip).filter(([key]) => taken.has(key)));
  // Line items belong to the document they were read from.
  const newLines = FIGURES.some(key => read.has(key)) && (path || slip.lines);
  return { ...existing, ...fromFile, id: existing.id, storagePath: path ?? existing.storagePath, lines: newLines ? slip.lines : existing.lines };
}
