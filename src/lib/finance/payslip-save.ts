import type { Payslip, PayslipLine } from './payslip';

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
