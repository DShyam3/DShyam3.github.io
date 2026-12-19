import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROFILE_COLLECTIONS,
  coversAllProfileData,
  describeTables,
  isSharedTable,
  SPENDING_ANSWERS,
  createReadOrder,
  unansweredAfter,
  planFailedLoad,
  type FailedLoadInput,
} from './unloaded-tables';

const plan = (overrides: Partial<FailedLoadInput>) => planFailedLoad({
  failed: [],
  rowsOnScreenFor: 'self',
  loadingFor: 'self',
  previous: [],
  sharedLoaded: new Set(['recurring_templates', 'credit_bureaus', 'holiday_defaults', 'budget_presets']),
  ...overrides,
});

describe('planFailedLoad after a switch', () => {
  it('empties and reports every failed profile table', () => {
    expect(plan({ failed: ['bank_accounts', 'transactions'], rowsOnScreenFor: 'self', loadingFor: 'partner' })).toEqual({
      clear: ['bank_accounts', 'transactions'],
      unloaded: ['bank_accounts', 'transactions'],
      kept: [],
    });
  });

  it('does the same on the first load and after a load that threw', () => {
    expect(plan({ failed: ['goals'], rowsOnScreenFor: null }).clear).toEqual(['goals']);
  });

  it('reports a pair once, under its collection', () => {
    const result = plan({ failed: ['budget_items', 'goal_contributions'], rowsOnScreenFor: 'self', loadingFor: 'partner' });
    expect(result.clear).toEqual(['budget_items', 'goal_contributions']);
    expect(result.unloaded).toEqual(['budget_categories', 'goals']);
  });

  it('keeps a shared table that has loaded, since every profile is shown the same', () => {
    expect(plan({ failed: ['credit_bureaus', 'debts'], rowsOnScreenFor: 'self', loadingFor: 'partner' })).toEqual({
      clear: ['debts'],
      unloaded: ['debts'],
      kept: ['credit_bureaus'],
    });
  });

  it('reports nothing after a clean switch, whatever the last profile lacked', () => {
    expect(plan({ previous: ['transactions'], rowsOnScreenFor: 'self', loadingFor: 'partner' }).unloaded).toEqual([]);
  });
});

describe('planFailedLoad on a refresh of the same profile', () => {
  it('empties nothing', () => {
    expect(plan({ failed: ['transactions', 'settings'] }).clear).toEqual([]);
  });

  it('keeps reporting a collection while its read still fails', () => {
    const result = plan({ failed: ['bank_accounts'], previous: ['bank_accounts', 'goals'] });
    expect(result.unloaded).toEqual(['bank_accounts']);
    expect(result.kept).toEqual([]);
  });

  it('keeps reporting a pair while either half still fails', () => {
    expect(plan({ failed: ['budget_items'], previous: ['budget_categories'] }).unloaded).toEqual(['budget_categories']);
    expect(plan({ failed: ['goal_contributions'], previous: ['goals'] }).unloaded).toEqual(['goals']);
  });

  it('counts a table an earlier load showed as kept, not unloaded', () => {
    expect(plan({ failed: ['debts'] })).toEqual({ clear: [], unloaded: [], kept: ['debts'] });
  });
});

describe('planFailedLoad for shared tables never loaded', () => {
  it('reports them, since the page holds empty fallbacks', () => {
    const result = plan({ failed: ['credit_bureaus'], rowsOnScreenFor: null, sharedLoaded: new Set() });
    expect(result).toEqual({ clear: [], unloaded: ['credit_bureaus'], kept: [] });
  });
});

describe('coversAllProfileData', () => {
  it('is true only when every profile collection is listed', () => {
    expect(coversAllProfileData(PROFILE_COLLECTIONS)).toBe(true);
    expect(coversAllProfileData(PROFILE_COLLECTIONS.slice(1))).toBe(false);
  });
});

describe('describeTables', () => {
  it('names each collection once, in order', () => {
    expect(describeTables(['budget_categories', 'budget_items', 'transactions', 'credit_bureaus'])).toBe('budget, transactions, credit bureau settings');
  });

  it('names the lists loaded on their own', () => {
    expect(describeTables(['payslips', 'net_worth_history'])).toBe('payslips, net worth history');
    expect(describeTables([...SPENDING_ANSWERS]))
      .toBe('confirmed transfers, dismissed transfer pairs, one-sided transfers, matched refunds');
  });

  it('falls back to the table name with spaces', () => {
    expect(describeTables(['some_new_table'])).toBe('some new table');
  });
});

describe('lists read beside the main load', () => {
  const source = readFileSync(new URL('./FinanceDataContext.tsx', import.meta.url), 'utf8');
  const waitedFor = source.match(/const readSideLists = [\s\S]*?SIDE_LIST_WAIT_MS\)/)?.[0] ?? '';
  const reads = [...source.matchAll(/\n {2}const (fetch\w+) = useCallback\(([\s\S]*?)\n {2}\}, \[/g)]
    .map(([, name, body]) => ({ name, body }));

  it('are all waited for before a section draws, so a late one never shows £0 or a default', () => {
    expect(reads.length).toBeGreaterThanOrEqual(11);
    expect(reads.map(r => r.name).filter(name => !waitedFor.includes(`${name}(`))).toEqual([]);
  });

  it('all report a failed read, so the notice names it', () => {
    expect(reads.filter(r => !r.body.includes('sideReadFailed(')).map(r => r.name)).toEqual([]);
  });

  it('are waited for under the name their own failure uses, so a late one clears', () => {
    const failsAs = new Map(reads.map(r => [r.name, r.body.match(/sideReadFailed\('(\w+)'/)?.[1]]));
    const waitsAs = new Map([...waitedFor.matchAll(/\n {4}(\w+): .*?(fetch\w+)\(/g)].map(([, list, name]) => [name, list]));
    expect(Object.fromEntries(waitsAs)).toEqual(Object.fromEntries(failsAs));
    for (const { name, body } of reads) {
      const used = [...body.matchAll(/(?:sideReadFailed|sideReadLoaded|isOld)\('(\w+)'/g)].map(([call, list]) => [call.split('(')[0], list]);
      expect(new Set(used.map(([, list]) => list)), name).toEqual(new Set([failsAs.get(name)]));
      expect(new Set(used.map(([call]) => call)), name).toEqual(new Set(['isOld', 'sideReadFailed', 'sideReadLoaded']));
    }
  });

  it('are named in plain words when they do not load', () => {
    expect(describeTables(['dismissed_suggestions', 'student_loan_rates'])).toBe('hidden suggestions, student loan rates');
    expect(isSharedTable('student_loan_rates')).toBe(true);
    expect(isSharedTable('dismissed_suggestions')).toBe(false);
  });
});

describe('createReadOrder', () => {
  it('drops a read that lands after a newer one', () => {
    const order = createReadOrder();
    const first = order.start(), second = order.start();
    order.landed('payslips', second);
    expect(order.isOld('payslips', first)).toBe(true);
    expect(order.isOld('payslips', second)).toBe(false);
    expect(order.isOld('transfers', first)).toBe(false);
  });

  it('keeps an older read while the newer one is still out, or failed', () => {
    const order = createReadOrder();
    const first = order.start();
    order.start();
    expect(order.isOld('payslips', first)).toBe(false);
  });

  it('drops a read that started before a save, even if the read after it fails', () => {
    const order = createReadOrder();
    const before = order.start();
    order.saved('transfer_links');
    const after = order.start();
    expect(order.isOld('transfer_links', before)).toBe(true);
    expect(order.isOld('transfer_links', after)).toBe(false);
  });
});

describe('unansweredAfter', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const after = (ms: number, fails = false) => new Promise<void>((resolve, reject) => {
    setTimeout(() => (fails ? reject(new Error('x')) : resolve()), ms);
  });

  it('answers as soon as every read has, failed ones included', async () => {
    const seen = vi.fn();
    void unansweredAfter({ a: after(100), b: after(300, true) }, 1000).then(seen);
    await vi.advanceTimersByTimeAsync(299);
    expect(seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toHaveBeenCalledWith([]);
  });

  it('names only the reads still out when the wait ends', async () => {
    const seen = vi.fn();
    void unansweredAfter({ a: after(100), slow: after(5000), slower: after(9000, true) }, 1000).then(seen);
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen).toHaveBeenCalledWith(['slow', 'slower']);
    await vi.advanceTimersByTimeAsync(9000);
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
