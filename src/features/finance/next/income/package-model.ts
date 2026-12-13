import type { PackageBenefit, PackageBenefitKind } from '@/lib/finance/types';

/** A package item as typed. */
export interface PackageDraft {
  name: string;
  amount: string;
  type: PackageBenefit['type'];
  kind: PackageBenefitKind;
}
export type PackageDraftErrors = Partial<Record<'name' | 'amount', string>>;

export const packageDraftOf = (b: PackageBenefit | null): PackageDraft => ({
  name: b?.name ?? '',
  amount: b ? String(b.amount) : '',
  type: b?.type ?? 'monetary',
  // Rows saved before `kind` existed read as a benefit in kind.
  kind: b?.kind ?? 'benefit-in-kind',
});

/**
 * The item a draft describes, or what stops it saving. Fields the form does
 * not show (emoji, notes, the legacy typed tax) carry over from `base`.
 */
export const packageItemFromDraft = (
  d: PackageDraft,
  base: PackageBenefit | null,
  id: string,
): { item: PackageBenefit; errors?: undefined } | { item?: undefined; errors: PackageDraftErrors } => {
  const errors: PackageDraftErrors = {};
  const name = d.name.trim();
  if (!name) errors.name = 'Name it, like Annual bonus';
  const raw = d.amount.replace(/[£,%\s]/g, '');
  const amount = /^(\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN;
  if (!(amount > 0)) errors.amount = 'Type an amount above zero';
  else if (d.type === 'percentage' && amount > 100) errors.amount = 'At most 100% of salary';
  if (Object.keys(errors).length > 0) return { errors };
  return { item: { ...base, id, name, amount, type: d.type, kind: d.kind } };
};

/** The list with `item` replacing the one with its id, or added at the end. */
export const withPackageItem = (list: readonly PackageBenefit[], item: PackageBenefit): PackageBenefit[] =>
  list.some(b => b.id === item.id) ? list.map(b => (b.id === item.id ? item : b)) : [...list, item];

/** A benefit in kind a payslip says is taxed through payroll, per month. */
export interface PayrolledBenefit { label: string; monthlyAmount: number }

// Payslips and packages name these differently ("Private medical" vs "Medical cover"), so a shared word counts as the same item.
const SAME_ITEM_WORDS = ['medical', 'dental', 'travel'];

/** Payrolled benefits on a payslip that the package does not list yet, as package items. */
export const payrolledNotInPackage = (
  found: readonly PayrolledBenefit[],
  pack: readonly PackageBenefit[],
  idPrefix: string,
): PackageBenefit[] => {
  const names = pack.map(b => b.name.trim().toLowerCase());
  return found
    .filter(b => {
      const lower = b.label.trim().toLowerCase();
      return !names.includes(lower) && !SAME_ITEM_WORDS.some(w => lower.includes(w) && names.some(n => n.includes(w)));
    })
    .map((b, i) => ({
      id: `${idPrefix}_${i}`,
      name: b.label.trim(),
      amount: Math.round(b.monthlyAmount * 12 * 100) / 100,
      type: 'monetary',
      kind: 'benefit-in-kind',
      notes: 'From payslip',
    }));
};
