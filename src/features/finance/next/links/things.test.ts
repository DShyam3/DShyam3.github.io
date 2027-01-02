import { describe, expect, it } from 'vitest';
import { buildBudgets } from '@/lib/finance/budget-carry';
import { joinDetectionKeys, recurringPaymentKey } from '@/lib/finance/recurring-detection';
import { applyTransactionSplits } from '@/lib/finance/tx-splits';
import type { BankAccount, BudgetCategory, Debt, Goal, MockTransaction, RecurringBill } from '../../finance-types';
import type { Payslip } from '@/lib/finance/payslip';
import { buildLinks, categoryKey, dayKey, keyOf, shopKey, splitKey, THING_KINDS, type LinkData } from './things';

const tx = (id: string, date: string, name: string, amount: number, category = 'Groceries', more: Partial<MockTransaction> = {}): MockTransaction =>
  ({ id, date, name, amount, category, isReviewed: true, bankAccountId: 'card', ...more });
const account = (id: string, type: BankAccount['type'], balance: number, more: Partial<BankAccount> = {}): BankAccount =>
  ({ id, name: id, type, issuer: 'Bank', balance, annualFee: 0, ...more });
const bill = (id: string, name: string, amount: number, more: Partial<RecurringBill> = {}): RecurringBill =>
  ({ id, name, amount, dueDate: 24, isPaid: false, frequency: 'monthly', ...more });

const payments = [
  tx('t1', '2026-12-20', 'Corner Shop', 40),
  tx('t2', '2026-12-02', 'Corner Shop', 10.1),
  tx('t3', '2026-11-05', 'Corner Shop', 25),
  tx('t4', '2026-12-10', 'Big Store', 100, 'Shopping'),
  tx('t5', '2026-12-18', 'To savings', 300, 'Transfer', { bankAccountId: 'everyday' }),
  tx('t6', '2026-12-01', 'Northfield Ltd', -2000, 'Income', { bankAccountId: 'everyday' }),
  tx('t7', '2026-12-03', 'Fibre Co', 30, 'Broadband', { bankAccountId: 'everyday' }),
  tx('t8', '2026-12-29', 'Corner Shop', 999),
];
const ledger = payments.filter(p => p.id !== 't5');
const budgetCategories: BudgetCategory[] = [
  { id: 'food', name: 'Food', budgeted: 45, group: 'needs', items: [{ id: 'groceries', name: 'Groceries', budgeted: 45, spent: 0 }] },
  { id: 'home', name: 'Home', budgeted: 30, group: 'needs', items: [{ id: 'net', name: 'Broadband', budgeted: 30, spent: 0 }] },
];
const goal: Goal = { id: 'g1', name: 'Rainy day', targetAmount: 1000, currentAmount: 400, targetDate: '2027-12-01', monthlyContribution: 100, contributions: [{ id: 'c1', amount: 100, date: '2026-12-01', bankAccountId: 'saver' }] };
const debts: Debt[] = [
  { id: 'd1', name: 'Car loan', type: 'auto', lender: 'Motor Bank', originalAmount: 1000, balance: 600, interestRate: 5, minPayment: 50, repaymentType: 'amortising', draws: [] },
  { id: 'd2', name: 'Student loan', type: 'student', lender: '', originalAmount: 5000, balance: 5400, interestRate: 5, minPayment: 0, repaymentType: 'income_contingent', draws: [] },
];
const slip: Payslip = { id: 'p1', payDate: '2026-12-01', gross: 2600, incomeTax: 300, nationalInsurance: 150, pensionEmployee: 100, pensionEmployer: 100, studentLoan: 50, otherDeductions: 0, net: 2000 };

const split = applyTransactionSplits(ledger, new Map([['t4', [{ category: 'Gifts', amount: 60 }, { category: 'Groceries', amount: 40 }]]]));

const data = (more: Partial<LinkData> = {}): LinkData => ({
  today: '2026-12-22',
  payments, ledger, bankOf: () => undefined, cardPayments: new Map(), cardsBehind: new Set(), ownMoney: new Set(['t5']),
  categoryLedger: split,
  accounts: [account('everyday', 'checking', 900), account('card', 'credit', -150, { creditLimit: 1000 }), account('saver', 'savings', 400)],
  bills: [
    bill('b1', 'Fibre Co', 30, { dueDate: 3, linkedAccountId: 'everyday', category: 'Broadband' }),
    bill('b2', 'Card payment', 150, { paysAccountId: 'card' }),
    bill('b3', 'Car loan', 50, { dueDate: 20 }),
    bill('b4', 'Boiler cover', 60, { frequency: 'annually', dueMonth: 3 }),
    bill('b5', 'Old gym', 20, { status: 'inactive' }),
  ],
  billsReady: true,
  budgetCategories, budgets: buildBudgets(budgetCategories, b => b.budgeted, split, '2026-12-22'), goals: [goal], debts, payslips: [slip], loanPayments: id => (id === 'd2' ? [{ date: slip.payDate, amount: slip.studentLoan }] : []), payslipPayments: new Map([['p1', 't6']]), received: [],
  pay: { schedule: 'monthly_date', opts: { payDayOfMonth: 24 }, bankHolidays: [], annualNetPay: 24_000 },
  daysOff: [{ id: 'h', startDate: '2026-12-29', endDate: '2026-12-29', occasion: 'Christmas break', count: 1 }], bankHolidays: { '2026-12-25': 'Christmas Day' },
  ...more,
});
const links = buildLinks(data());

describe('keys', () => {
  it('reads back what it writes, and nothing else', () => {
    expect(splitKey(keyOf('category', 'Food: out'))).toEqual({ kind: 'category', id: 'Food: out' });
    for (const bad of [undefined, 7, '', 'shop', 'nonsense:1', '__proto__:x']) expect(splitKey(bad)).toBeNull();
  });
});

describe('views', () => {
  it('sums a shop for the month, and leaves out a payment dated ahead', () => {
    const shop = links.view(keyOf('shop', 'corner-shop'))!;
    expect([shop.figure, shop.note, shop.payments]).toEqual(['£50.10', 'in December, 2 payments', ['t1', 't2']]);
    expect(shop.bars!.months).toHaveLength(12);
    expect(shop.bars!.months.slice(-2).map(m => m.value)).toEqual([25, 50.1]);
  });
  it('moves the figure and the payments to a pressed month', () => {
    const shop = links.view(keyOf('shop', 'corner-shop'), '2026-11')!;
    expect([shop.figure, shop.note, shop.payments]).toEqual(['£25.00', 'in November, 1 payment', ['t3']]);
  });
  it('opens an old shop on its last month, not on twelve empty ones', () => {
    const old = [tx('o1', '2023-05-04', 'Old Cafe', 8)];
    const shop = buildLinks(data({ payments: old, ledger: old, categoryLedger: old })).view(keyOf('shop', 'old-cafe'))!;
    expect([shop.bars!.on, shop.figure, shop.note]).toEqual(['2023-05', '£8.00', 'in May 2023, 1 payment']);
  });
  it('counts a budget group with its lines, a split payment as its part, and says when it is over', () => {
    const food = links.view(categoryKey('food'))!;
    expect([food.name, food.figure, food.note, food.bad]).toEqual(['Food', '£90.10', 'in December, £45.10 over £45.00', true]);
    expect(food.payments).toEqual(['t1', 't4', 't2']);
    expect(food.links).toContain('category:Groceries');
    // Its line has its budget's colour, and a name with no budget has none.
    expect([categoryKey('food'), categoryKey('Groceries'), categoryKey('Gifts')].map(key => links.brief(key)!.place)).toEqual([0, 0, undefined]);
    expect(links.brief(categoryKey(budgetCategories[1]!.name))!.place).toBe(1);
    expect(links.view(categoryKey('Gifts'))!.figure).toBe('£60.00');
  });
  it('leads to Spending on the month it shows', () => {
    const to = (key: string, month?: string) => links.view(key, month)!.page!.to.split('?')[1];
    expect(to(categoryKey('Food'))).toBe('group=food&from=2026-12-01&to=2026-12-31');
    expect(to(categoryKey('Groceries'), '2026-11')).toBe('category=Groceries&from=2026-11-01&to=2026-11-30');
    expect(to(keyOf('payment', 't3'))).toBe('shop=corner-shop&from=2026-11-01&to=2026-11-30');
  });
  it('takes last month’s overspending off the budget, and says so', () => {
    const history = [{ from: '2026-11', amount: 20 }];
    const food = [{ ...budgetCategories[0]!, budgeted: 45, history }, budgetCategories[1]!];
    const view = buildLinks(data({ budgetCategories: food, budgets: buildBudgets(food, b => b.budgeted, split, '2026-12-22') })).view(categoryKey('Food'))!;
    expect([view.note, view.more]).toEqual(['in December, £50.10 over £40.00', '£45.00 a month, less £5.00 overspent before']);
    expect(view.bars!.months.slice(-2).map(m => m.limit)).toEqual([20, 40]);
  });
  it('draws the budget only on months that had one', () => {
    const lines = (from: { from: string; amount: number }[], budgeted: number) => {
      const food = [{ ...budgetCategories[0]!, budgeted, history: from }, budgetCategories[1]!];
      return buildLinks(data({ budgetCategories: food, budgets: buildBudgets(food, b => b.budgeted, split, '2026-12-22') })).view(categoryKey('Food'))!.bars!.months.slice(-2).map(m => m.limit);
    };
    expect(lines([{ from: '2026-11', amount: 0 }, { from: '2026-12', amount: 45 }], 45)).toEqual([undefined, 45]);
    expect(lines([{ from: '2026-11', amount: 20 }, { from: '2026-12', amount: 0 }], 0)).toEqual([20, undefined]);
  });
  it('gives a split payment every category it was filed under', () => {
    expect(links.view(keyOf('payment', 't4'))!.links).toEqual(expect.arrayContaining(['category:Gifts', 'category:Groceries', 'shop:big-store', 'account:card', 'month:2026-12']));
  });
  it('joins pay to its payslip, both ways', () => {
    expect(links.view(keyOf('payment', 't6'))!.links[0]).toBe('payslip:p1');
    const pay = links.view(keyOf('payslip', 'p1'))!;
    expect(pay.links).toEqual(expect.arrayContaining(['payment:t6', 'account:everyday', 'month:2026-12']));
    expect(pay.parts!.find(p => p.key === 'loan')!.to).toBe('debt:d2');
    expect(links.view(keyOf('account', 'everyday'))!.links).toContain('payslip:p1');
  });
  it('says where a bill stands and what it pays', () => {
    expect(links.view(keyOf('bill', 'b1'))).toMatchObject({
      note: 'a month, paid',
      bad: false,
      payments: ['t7'],
      stats: [
        { label: 'Paid so far', value: '£30.00', sub: '1 payment' },
        { label: 'Had for', value: '< 1 month', sub: 'Since Dec 2026' },
      ],
    });
    expect(links.view(keyOf('bill', 'b2'))).toMatchObject({ note: 'a month, due 24 Dec', more: 'No bank payments matched yet' });
    expect(links.view(keyOf('bill', 'b3'))).toMatchObject({ note: 'a month, late, was due 20 Dec', bad: true });
    expect(links.view(keyOf('bill', 'b3'))!.links).toContain('debt:d1');
    expect(links.view(keyOf('account', 'card'))!.links[0]).toBe('bill:b2');
    expect(links.view(keyOf('bill', 'b4'))).toMatchObject({ note: 'a year, due 24 Mar' });
    expect(links.view(keyOf('bill', 'b5'))).toMatchObject({ note: 'a month, used to pay', bad: false, more: 'No bank payments matched yet' });
    expect(links.view(keyOf('bills', 'all'))).toMatchObject({ figure: '£230.00', note: 'in December, £200.00 still to pay', share: { value: 30, of: 230 } });
  });
  it('opens stopped and not-recurring bills with duration in years/months, total paid, and brand fallback', () => {
    const history = [
      tx('h1', '2024-12-09', 'Old Gym', 20, 'Health', { bankAccountId: 'everyday' }),
      tx('h2', '2023-12-08', 'Old Gym', 18, 'Health', { bankAccountId: 'everyday' }),
      tx('h3', '2025-06-24', 'One Off Shop', 45, 'Shopping', { bankAccountId: 'card' }),
      tx('h4', '2025-09-10', 'APPLE.COM/BILL', 10.99, 'Subscriptions', { bankAccountId: 'everyday' }),
      tx('h5', '2026-12-10', 'APPLE.COM/BILL', 10.99, 'Subscriptions', { bankAccountId: 'card' }),
      tx('h6', '2026-01-31', 'Short Trial', 5, 'Subscriptions', { bankAccountId: 'card' }),
      tx('h7', '2026-02-01', 'Short Trial', 5, 'Subscriptions', { bankAccountId: 'card' }),
    ];
    const withHistory = buildLinks(data({
      payments: [...payments, ...history],
      ledger: [...ledger, ...history],
      bills: [
        ...data().bills,
        bill('b6', 'One Off Shop', 0, { status: 'dismissed' }),
        bill('b7', 'Music Plan', 10.99, {
          linkedAccountId: 'everyday',
          detectionKey: joinDetectionKeys([recurringPaymentKey('APPLE.COM/BILL', 'everyday'), recurringPaymentKey('APPLE.COM/BILL', 'card')]),
        }),
        bill('b8', 'Short Trial', 5, { status: 'inactive' }),
      ],
    }));
    expect(withHistory.view(keyOf('bill', 'b5'))).toMatchObject({
      figure: '£20.00',
      note: 'a month, used to pay',
      bad: false,
      stats: [
        { label: 'Paid in all', value: '£38.00', sub: '2 payments' },
        { label: 'Paid for', value: '1 year', sub: 'Dec 2023–Dec 2024' },
      ],
      payments: ['h1', 'h2'],
    });
    expect(withHistory.view(keyOf('bill', 'b6'))).toMatchObject({
      figure: '£45.00',
      note: 'not recurring, paid in all',
      bad: false,
      stats: [
        { label: 'Paid in all', value: '£45.00', sub: '1 payment' },
        { label: 'Paid on', value: 'Jun 2025' },
      ],
      payments: ['h3'],
    });
    expect(withHistory.view(keyOf('bill', 'b6'))!.links).not.toContain(keyOf('bills', 'all'));
    expect(withHistory.view(keyOf('bill', 'b7'))).toMatchObject({
      stats: [
        { label: 'Paid so far', value: '£21.98', sub: '2 payments' },
        { label: 'Had for', value: '1 yr 3 mos', sub: 'Since Sept 2025' },
      ],
    });
    expect(withHistory.view(keyOf('bill', 'b7'))!.links.slice(0, 2)).toEqual([keyOf('account', 'card'), keyOf('account', 'everyday')]);
    expect(withHistory.mark(keyOf('bill', 'b7'))).toBe('APPLE.COM/BILL');
    expect(withHistory.view(keyOf('bill', 'b8'))!.stats).toEqual([
      { label: 'Paid in all', value: '£10.00', sub: '2 payments' },
      { label: 'Paid for', value: '< 1 month', sub: 'Jan 2026–Feb 2026' },
    ]);
    expect(withHistory.view(keyOf('bills', 'all'))!.figure).toBe('£240.99');
    const unready = buildLinks(data({ billsReady: false })).view(keyOf('bill', 'b1'))!;
    expect(unready.payments).toEqual([]);
    expect(unready.stats).toBeUndefined();
    expect(unready.more).toBeUndefined();
  });
  it('does not read a payment as a bill paid until everything has loaded', () => {
    expect(buildLinks(data({ billsReady: false })).view(keyOf('bill', 'b1'))!.note).toBe('a month, late, was due 3 Dec');
  });
  it('measures a card against its limit, a goal against its target, and a loan that grew against nothing', () => {
    expect(links.view(keyOf('account', 'card'))).toMatchObject({ figure: '−£150.00', note: '15% of a £1,000 limit' });
    expect(links.view(keyOf('goal', 'g1'))).toMatchObject({ note: 'of £1,000, there about June 2027', share: { value: 400, of: 1000 } });
    const goalNote = (more: Partial<Goal>) => buildLinks(data({ goals: [{ ...goal, ...more }] })).view(keyOf('goal', 'g1'))!.note;
    expect(goalNote({ status: 'archived' })).toBe('of £1,000, archived');
    expect(goalNote({ targetAmount: 9_000_000, monthlyContribution: 1 })).toMatch(/out of reach$/);
    expect(goalNote({ monthlyContribution: 0 })).toMatch(/nothing going in$/);
    expect(links.view(keyOf('debt', 'd1'))!.share).toEqual({ value: 400, of: 1000 });
    expect(links.view(keyOf('debt', 'd2'))!.share).toBeUndefined();
  });
  it('places a credit card with a known statement on the calendar and summarises it on the card', () => {
    const cardWithStmt = account('stmt-card', 'credit', -520, { creditLimit: 2000, statementBalance: 410, statementDueDate: '2027-01-14' });
    const withCard = buildLinks(data({ accounts: [...data().accounts, cardWithStmt] }));
    expect(withCard.view(keyOf('account', 'stmt-card'))?.more).toBe('Statement £410.00, due 14 Jan 2027');
    const jan14 = withCard.days('2027-01-14', '2027-01-14')[0]!;
    expect(jan14.expected).toMatchObject([{ cardId: 'stmt-card', amount: 410, cardBasis: 'statement' }]);
  });
  it('shows each student loan only its part of a payslip, and links the payslip to one it repaid', () => {
    const two = [{ ...debts[1]!, id: 'none', name: 'Old loan' }, ...debts];
    const both = buildLinks(data({ debts: two, loanPayments: id => [{ date: slip.payDate, amount: id === 'd2' ? 30 : 0 }] }));
    expect(both.view(keyOf('debt', 'd2'))!.bars!.months.map(m => m.value).filter(Boolean)).toEqual([30]);
    expect(both.view(keyOf('debt', 'none'))!.bars).toBeUndefined();
    expect(both.view(keyOf('debt', 'none'))!.links).not.toContain(keyOf('payslip', 'p1'));
    expect(both.view(keyOf('payslip', 'p1'))!.parts!.find(p => p.key === 'loan')!.to).toBe(keyOf('debt', 'd2'));
  });
  it('keeps a month as Cash flow counts it, without the transfer', () => {
    const december = links.view(keyOf('month', '2026-12'))!;
    // 2,000 in; 40 + 10.10 + 100 + 30 out, and the payment dated the 29th is this month's too on Cash flow.
    expect(december.links).toEqual(expect.arrayContaining(['payslip:p1', 'bills:all']));
    expect(december.payments).not.toContain('t5');
    expect(december.bars!.on).toBe('2026-12');
  });
  it('reviews a finished month beside a usual one, and only sums one still running', () => {
    const past = ['08', '09', '10'].map(m => tx(`p${m}`, `2026-${m}-05`, 'Corner Shop', 80));
    const from = (rows: MockTransaction[]) => buildLinks(data({ payments: [...payments, ...rows], ledger: [...ledger, ...rows], categoryLedger: [...split, ...rows] }));
    const november = from([...past, tx('n1', '2026-11-12', 'Big Store', 60, 'Shopping')]).view(keyOf('month', '2026-11'))!;
    expect(november.stats).toEqual([{ label: 'In', value: '£0.00', sub: 'as usual' }, { label: 'Out', value: '£85.00', sub: '£5 over usual' }]);
    expect(november.lists).toEqual([
      { title: 'What changed', rows: [
        { thing: 'category:Shopping', name: 'Shopping', amount: 60, usual: 0, note: '£60 over usual' },
        { thing: 'category:Food', name: 'Food', amount: 25, usual: 80, note: '£55 under usual' },
      ] },
      { title: 'Most went to', rows: [
        { thing: 'shop:big-store', name: 'Big Store', amount: 60, note: '1 payment' },
        { thing: 'shop:corner-shop', name: 'Corner Shop', amount: 25, note: '1 payment' },
      ] },
    ]);
    expect(november.links).toEqual([]);
    const running = from(past).view(keyOf('month', '2026-12'))!;
    expect(running.stats!.map(s => s.sub)).toEqual([undefined, undefined]);
    expect(running.lists!.map(l => l.title)).toEqual(['Most went to']);
  });
  it('keeps money put away out of a month’s lists, and says how much it was', () => {
    const pots: BudgetCategory[] = [...budgetCategories, { id: 'pot', name: 'Pot', budgeted: 0, group: 'savings', items: [] }];
    const rows = [tx('s1', '2026-11-20', 'Pot Provider', 300, 'Pot')];
    const all = { payments: [...payments, ...rows], ledger: [...ledger, ...rows], categoryLedger: [...split, ...rows], budgetCategories: pots };
    const view = buildLinks(data({ ...all, budgets: buildBudgets(pots, b => b.budgeted, all.categoryLedger, '2026-12-22') })).view(keyOf('month', '2026-11'))!;
    expect(view.more).toBe('£300.00 of what went out was put away');
    expect(view.lists!.map(l => [l.title, l.rows.map(r => r.name)])).toEqual([['Where it went', ['Food']], ['Most went to', ['Corner Shop']]]);
  });
  it('opens a thing on a month from long ago, with others either side', () => {
    const rows = [tx('o1', '2025-06-10', 'Corner Shop', 12)];
    const shop = buildLinks(data({ payments: [...rows, ...payments], ledger: [...rows, ...ledger] })).view(keyOf('shop', 'corner-shop'), '2025-06')!;
    expect([shop.figure, shop.bars!.on, shop.bars!.months[11]!.month]).toEqual(['£12.00', '2025-06', '2025-11']);
  });
});

describe('every link', () => {
  it('leads to a thing that opens', () => {
    const seen = new Set<string>();
    const walk = (key: string) => {
      if (seen.has(key)) return;
      seen.add(key);
      const view = links.view(key);
      expect(view, key).not.toBeNull();
      expect(view!.page.to).toMatch(/^\/finance/);
      for (const next of [...view!.links, ...view!.payments.map(id => keyOf('payment', id)), ...(view!.parts ?? []).flatMap(p => (p.to ? [p.to] : [])), ...(view!.lists ?? []).flatMap(l => l.rows.map(row => row.thing))]) walk(next);
    };
    walk('month:2026-12');
    const kinds = new Set([...seen].map(key => splitKey(key)!.kind));
    expect([...THING_KINDS].filter(kind => kind !== 'safe' && !kinds.has(kind))).toEqual([]);
  });
  it('is null for something deleted', () => {
    for (const key of ['shop:gone', 'bill:gone', 'account:', 'payment:t99', 'month:2026-13', 'month:2019-01', 'category:Nope']) expect(links.view(key), key).toBeNull();
  });
});

describe('find', () => {
  it('puts a name that starts with the words first', () => {
    expect(links.find('car')).toEqual(['bill:b2', 'bill:b3', 'account:card', 'debt:d1']);
    expect(links.find('loan')).toEqual(['bill:b3', 'debt:d1', 'debt:d2']);
  });
  it('finds a payment by its amount, a month, and nothing for nothing', () => {
    expect(links.find('£100')[0]).toBe('payment:t4');
    expect(links.find('dec')).toEqual(['month:2026-12', 'payslip:p1']);
    expect(links.find('  ')).toEqual([]);
  });
});

it('keeps a person apart from the shop that shares their name', () => {
  const rows = [tx('a', '2026-12-05', 'COSTA J', 40), tx('b', '2026-12-06', 'COSTA COFFEE LEEDS', 4)];
  const both = buildLinks(data({ payments: rows, ledger: rows, categoryLedger: rows }));
  expect(both.view(keyOf('shop', 'costa-j'))).toMatchObject({ name: 'Costa J', figure: '£40.00' });
  expect(both.view(keyOf('shop', 'costa'))).toMatchObject({ name: 'Costa Coffee', figure: '£4.00' });
});

it('goes by the next date for a weekly bill, whatever was paid earlier in the month', () => {
  const weekly = buildLinks(data({ bills: [bill('w', 'Window cleaner', 15, { frequency: 'weekly', isPaid: false, lastPaidDate: '2026-12-15' })] }));
  expect([weekly.brief(keyOf('bill', 'w'))!.figure, weekly.due('w')]).toEqual(['£15.00, due today', '2026-12-22']);
});

it('keeps shops apart when their names have no Latin letters', () => {
  const far = [tx('a', '2026-12-02', '滴滴', 10), tx('b', '2026-12-03', '寿司屋', 20)];
  const both = buildLinks(data({ payments: far, ledger: far, categoryLedger: far }));
  expect([both.view(shopKey('滴滴'))?.figure, both.view(shopKey('寿司屋'))?.figure]).toEqual(['£10.00', '£20.00']);
});

it('says what each payment counts for, so an export adds up to the card', () => {
  expect([...links.view(keyOf('category', 'Groceries'))!.counted!]).toEqual([['t1', 40], ['t4', 40], ['t2', 10.1]]);
});

describe('days', () => {
  it('says what went on a day that has been, with its payments and its month', () => {
    const view = links.view(dayKey('2026-12-10'))!;
    expect(view).toMatchObject({ name: 'Thu 10 Dec', figure: '£100.00', note: 'spent, 1 payment', payments: ['t4'], page: { label: 'See it in Spending' } });
    expect(view.links).toEqual([keyOf('month', '2026-12')]);
  });

  it('leads to a bill through its payment, not twice', () => {
    const view = links.view(dayKey('2026-12-03'))!;
    expect(view.payments).toEqual(['t7']);
    expect(view.links).not.toContain(keyOf('bill', 'b1'));
    expect(links.view(keyOf('payment', 't7'))!.links).toEqual(expect.arrayContaining([keyOf('bill', 'b1'), dayKey('2026-12-03')]));
  });

  it('counts a part refund at what the day came to, and lists every bill on a busy one', () => {
    const refunded = buildLinks(data({ ledger: ledger.map(p => (p.id === 't4' ? { ...p, amount: 60 } : p)) }));
    const day = refunded.view(dayKey(payments.find(p => p.id === 't4')!.date))!;
    expect(day.counted!.get('t4')).toBe(60);
    const busy = buildLinks(data({ bills: Array.from({ length: 10 }, (_, i) => bill(`x${i}`, `Bill ${i}`, 10, { dueDate: 28 })) }));
    expect(busy.view(dayKey('2026-12-28'))!.links).toHaveLength(11);
  });

  it('says what is due, expected or booked on a day ahead', () => {
    // Its square on the calendar says the pay too.
    expect(links.view(dayKey('2026-12-24'))).toMatchObject({ note: 'pay expected', more: expect.stringContaining('£150.00 due') });
    expect(links.view(dayKey('2026-12-25'))!.more).toContain('Christmas Day');
    expect(links.view(dayKey('2026-12-29'))!.more).toContain('Christmas break');
    expect(links.view(dayKey('2027-01-03'))).toMatchObject({ figure: '£30.00', note: 'due', links: [keyOf('bill', 'b1')], page: { label: 'Open Bills' } });
  });

  it('says what usually leaves on a day ahead, and leads to it', () => {
    const stream = ['2026-09-08', '2026-10-08', '2026-11-08', '2026-12-08'].map(date => ({ ...payments[0]!, id: `s${date}`, name: 'Example Stream', merchant: undefined, amount: 9, date }));
    const repeating = buildLinks(data({ payments: [...payments, ...stream], ledger: [...ledger, ...stream] }));
    expect(repeating.view(dayKey('2027-01-08'))).toMatchObject({ figure: '£9.00', note: 'expected', links: [keyOf('payment', 's2026-12-08')] });
    expect(repeating.brief(dayKey('2027-01-08'))!.figure).toBe('£9.00 expected');
  });

  it('knows nothing about a date that is not one', () => {
    expect(links.view(dayKey('2026-13-40'))).toBeNull();
    expect(links.brief(dayKey('soon'))).toBeNull();
  });
});
