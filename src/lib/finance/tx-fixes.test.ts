import { describe, expect, it } from 'vitest';
import { trainTransactionClassifier } from './tx-classifier';
import { buildMerchantDossier, buildTransactionFixes, refundFingerprint } from './tx-fixes';

describe('buildTransactionFixes', () => {
  it('names a refund the way dismissed ones are already stored', () => {
    expect(refundFingerprint({ parentTransactionId: 'buy', inflowTransactionId: 'back' })).toBe('refund:buy:back');
  });

  it('surfaces refund matches and bank-vs-history category disagreements, respecting dismissals', () => {
    const txs = [
      { id: 'u1', name: 'Uber Eats', category: 'Restaurants', amount: 25, date: '2026-09-01', userModified: true },
      { id: 'u2', name: 'Uber Eats', category: 'Restaurants', amount: 28, date: '2026-09-15', userModified: true },
      { id: 'u3', name: 'Uber Eats', category: 'Restaurants', amount: 30, date: '2026-10-01', userModified: true },
      { id: 'u4', name: 'Uber Eats', category: 'Restaurants', amount: 22, date: '2026-10-20', userModified: true },
      { id: 'bad', name: 'Uber Eats', category: 'Transport', amount: 34.91, date: '2026-11-28' },
      { id: 'buy', name: 'Target Online Shopping', category: 'Shopping', amount: 154.5, date: '2026-11-23' },
      { id: 'ref', name: 'Target Online Shopping Refund', category: 'Shopping', amount: -154.5, date: '2026-11-29' },
    ];
    const classifier = trainTransactionClassifier(txs);
    const fixes = buildTransactionFixes({ transactions: txs, classifier });

    expect(fixes.some(f => f.kind === 'refund_match' && f.inflowTransactionId === 'ref')).toBe(true);
    expect(fixes.some(f => f.kind === 'category_fix' && f.transactionId === 'bad' && f.toCategory === 'Restaurants')).toBe(true);

    // Dismissing one removes only that fix
    const dismissed = new Set([fixes[0]!.fingerprint]);
    const afterDismiss = buildTransactionFixes({ transactions: txs, classifier, dismissedFingerprints: dismissed });
    expect(afterDismiss).toHaveLength(fixes.length - 1);
  });

  it('offers a second refund only up to what has not come back yet', () => {
    const shop = (id: string, amount: number, date: string) => ({ id, name: 'Thread and Loom', category: 'Shopping', amount, date });
    const txs = [shop('buy', 100, '2026-10-01'), shop('first', -80, '2026-10-05'), shop('over', -50, '2026-10-08'), shop('fits', -20, '2026-10-20')];
    const netting = [{ parentTransactionId: 'buy', inflowTransactionId: 'first' }];
    expect(buildTransactionFixes({ transactions: txs, classifier: trainTransactionClassifier(txs), netting }).filter(f => f.kind === 'refund_match'))
      .toMatchObject([{ inflowTransactionId: 'fits', parentAmount: 100, refundAmount: 20 }]);
  });

  it('returns every fix, so what a page leaves out never hides the rest', () => {
    const shop = (id: string, category: string, rest = {}) => ({ id, name: 'Uber Eats', category, amount: 20, date: '2026-10-01', ...rest });
    const txs = [
      ...Array.from({ length: 200 }, (_, i) => shop(`ok${i}`, 'Restaurants', { userModified: true })),
      ...Array.from({ length: 30 }, (_, i) => shop(`bad${i}`, 'Transport')),
    ];
    expect(buildTransactionFixes({ transactions: txs, classifier: trainTransactionClassifier(txs) })).toHaveLength(30);
  });

  it('does not argue with a category the brand list or a rule chose', () => {
    const shop = (id: string) => ({ id, name: 'SAINSBURYS S/MKTS', category: 'Food & Drink', storedCategory: 'Wants', amount: 5, date: '2026-09-01' });
    const txs = [shop('s1'), shop('s2'), shop('s3'), shop('s4'),
      { id: 'fuel', name: 'SAINSBURYS PETROL', category: 'Transportation', storedCategory: 'Wants', amount: 60, date: '2026-11-01' }];
    const classifier = trainTransactionClassifier(txs);
    expect(buildTransactionFixes({ transactions: txs, classifier }).some(f => f.kind === 'category_fix' && f.transactionId === 'fuel')).toBe(false);
  });
});

describe('buildMerchantDossier', () => {
  it('aggregates lifetime spend, visits, refunds, and monthly series across variants', () => {
    const dossier = buildMerchantDossier(
      [
        { id: '1', name: 'TESCO EXPRESS 2841', amount: 20, date: '2025-11-05' },
        { id: '2', name: 'TESCO STORES 991', amount: 40, date: '2025-11-20' },
        { id: '3', name: 'Tesco', amount: -10, date: '2025-12-01' },
        { id: '4', name: 'Pret A Manger', amount: 5, date: '2025-12-02' },
      ],
      'TESCO EXPRESS 2841',
    );
    expect(dossier.canonicalName).toBe('Tesco');
    expect(dossier.visitCount).toBe(2);
    expect(dossier.totalSpend).toBe(60);
    expect(dossier.totalRefunds).toBe(10);
    expect(dossier.netSpend).toBe(50);
    expect(dossier.averageBasket).toBe(30);
    expect(dossier.monthlySeries).toEqual([{ month: '2025-11', spend: 60 }]);
  });

  it('opens a row by its own slug, so a person named Costa is not shown as the shop', () => {
    const rows = [
      { id: '1', name: 'COSTA J', amount: 40, date: '2026-11-05' },
      { id: '2', name: 'COSTA COFFEE LEEDS', amount: 4, date: '2026-11-06' },
    ];
    expect(buildMerchantDossier(rows, 'costa-j')).toMatchObject({ slug: 'costa-j', canonicalName: 'Costa J', totalSpend: 40 });
    expect(buildMerchantDossier(rows, 'costa')).toMatchObject({ canonicalName: 'Costa Coffee', totalSpend: 4 });
  });
});
