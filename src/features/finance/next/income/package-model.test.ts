import { describe, expect, it } from 'vitest';
import type { PackageBenefit } from '@/lib/finance/types';
import { packageDraftOf, packageItemFromDraft, payrolledNotInPackage, withPackageItem } from './package-model';

const medical: PackageBenefit = { id: 'b1', name: 'Medical cover', amount: 1500, type: 'monetary', emoji: '🏥', notes: 'P11D' };

describe('package items', () => {
  it('opens a stored item, reading a missing kind as a benefit in kind', () => {
    expect(packageDraftOf(medical)).toEqual({ name: 'Medical cover', amount: '1500', type: 'monetary', kind: 'benefit-in-kind' });
    expect(packageDraftOf(null)).toEqual({ name: '', amount: '', type: 'monetary', kind: 'benefit-in-kind' });
  });

  it('keeps what the form does not show', () => {
    const out = packageItemFromDraft({ ...packageDraftOf(medical), amount: '£1,600' }, medical, 'b1');
    expect(out.item).toEqual({ ...medical, amount: 1600, kind: 'benefit-in-kind' });
  });

  it('takes a bonus as a share of salary', () => {
    const out = packageItemFromDraft({ name: ' Annual bonus ', amount: '10%', type: 'percentage', kind: 'cash' }, null, 'b2');
    expect(out.item).toEqual({ id: 'b2', name: 'Annual bonus', amount: 10, type: 'percentage', kind: 'cash' });
  });

  it('names what stops a save', () => {
    expect(packageItemFromDraft({ name: '', amount: '0', type: 'monetary', kind: 'cash' }, null, 'x').errors)
      .toEqual({ name: 'Name it, like Annual bonus', amount: 'Type an amount above zero' });
    expect(packageItemFromDraft({ name: 'Bonus', amount: '150', type: 'percentage', kind: 'cash' }, null, 'x').errors)
      .toEqual({ amount: 'At most 100% of salary' });
    expect(packageItemFromDraft({ name: 'Bonus', amount: '-5', type: 'monetary', kind: 'cash' }, null, 'x').errors)
      .toEqual({ amount: 'Type an amount above zero' });
  });

  it('replaces an item by id, or adds a new one at the end', () => {
    const other: PackageBenefit = { id: 'b9', name: 'Gym', amount: 600, type: 'monetary' };
    expect(withPackageItem([medical, other], { ...medical, amount: 1 })).toEqual([{ ...medical, amount: 1 }, other]);
    expect(withPackageItem([medical], other)).toEqual([medical, other]);
  });
});

describe('payrolledNotInPackage', () => {
  it('offers only what the package lacks, a year at a time', () => {
    const found = [{ label: 'Private medical', monthlyAmount: 40.5 }, { label: 'Cycle scheme', monthlyAmount: 10 }];
    const out = payrolledNotInPackage(found, [medical], 'benefit_1');
    expect(out).toEqual([{ id: 'benefit_1_0', name: 'Cycle scheme', amount: 120, type: 'monetary', kind: 'benefit-in-kind', notes: 'From payslip' }]);
  });

  it('offers nothing when every benefit is already listed', () => {
    expect(payrolledNotInPackage([{ label: 'medical cover', monthlyAmount: 1 }], [medical], 'x')).toEqual([]);
  });
});
