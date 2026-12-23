/**
 * What a category may spend in a month: its budget, plus what was left of the
 * months before or less what they overspent. The balance is never stored. It is
 * worked out from the payments each time, so a late or corrected payment moves it.
 */

/** A monthly budget from one month on, until the next entry. */
export interface BudgetAmount {
  /** YYYY-MM. The first entry is where carrying over starts. */
  from: string;
  amount: number;
}

export interface MonthBudget {
  /** The budget set for the month. */
  amount: number;
  /** Below nought when the months before overspent. */
  carried: number;
  /** Both together. */
  total: number;
}

export interface BudgetedCategory {
  id: string;
  name: string;
  group?: 'needs' | 'wants' | 'savings';
  items: readonly { name: string }[];
  history?: readonly BudgetAmount[];
}

export interface Budgets {
  /** The category a payment filed under this name belongs to. */
  ownerOf: (name: string) => string | undefined;
  /** The names whose payments a category counts, lower case. */
  namesOf: (id: string) => readonly string[];
  isSavings: (id: string) => boolean;
  spent: (id: string, month: string) => number;
  of: (id: string, month: string) => MonthBudget;
  /** Every needs and wants budget together, and what went on them. A category with no budget is in neither. */
  spending: (month: string) => MonthBudget & { spent: number };
}

const pence = (n: number): number => Math.round(n * 100);
export const categoryName = (name: string | null | undefined): string => (name ?? '').trim().toLowerCase();
/** What a payment counts under. One with no category is Other, as on Cash flow. */
export const countsUnder = (category: string | null | undefined): string => category?.trim() || 'Other';

const nextMonth = (month: string): string => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
};

/** The history with this month's budget in it. An amount already in force adds nothing. */
export const setBudget = (history: readonly BudgetAmount[], month: string, amount: number): BudgetAmount[] => {
  const earlier = history.filter(entry => entry.from < month);
  const last = earlier[earlier.length - 1];
  return last && pence(last.amount) === pence(amount) ? earlier : [...earlier, { from: month, amount }];
};

/** Stored history, with anything that is not a month and an amount left out. */
export const readHistory = (stored: unknown): BudgetAmount[] =>
  (Array.isArray(stored) ? stored : [])
    .filter((entry): entry is BudgetAmount =>
      typeof entry?.from === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(entry.from)
      && typeof entry.amount === 'number' && Number.isFinite(entry.amount) && entry.amount >= 0)
    .map(({ from, amount }) => ({ from, amount }))
    .sort((a, b) => a.from.localeCompare(b.from));

/** One month's budget. A month before the first entry is measured against that entry, and carries nothing. */
export function monthBudget(history: readonly BudgetAmount[], month: string, spentIn: (month: string) => number): MonthBudget {
  const first = history[0];
  if (!first) return { amount: 0, carried: 0, total: 0 };
  const amountIn = (m: string) => pence([...history].reverse().find(entry => entry.from <= m)?.amount ?? first.amount);
  let carried = 0;
  // With no budget there is nothing to be over or under.
  for (let m = first.from; m < month; m = nextMonth(m)) carried = amountIn(m) > 0 ? carried + amountIn(m) - pence(spentIn(m)) : 0;
  const amount = amountIn(month);
  if (amount === 0) carried = 0;
  return { amount: amount / 100, carried: carried / 100, total: (amount + carried) / 100 };
}

/** `amountOf` is the budget in force now. Payments dated after `today` have not been spent yet. */
export function buildBudgets<C extends BudgetedCategory>(
  categories: readonly C[],
  amountOf: (category: C) => number,
  ledger: readonly { date: string; amount: number; category?: string | null }[],
  today: string,
  /** Names whose savings a goal holds. What is paid in under one is not measured against the category's other lines. */
  held: ReadonlySet<string> = new Set(),
): Budgets {
  // Each name counts once: a category before a line of another, and spending before savings.
  const owner = new Map<string, string>();
  const claim = (name: string, id: string) => { const key = categoryName(name); if (key && !owner.has(key)) owner.set(key, id); };
  const spending = categories.filter(c => c.group !== 'savings');
  const savings = categories.filter(c => c.group === 'savings');
  for (const set of [spending, savings]) {
    for (const c of set) claim(c.name, c.id);
    for (const c of set) for (const item of c.items) claim(item.name, c.id);
  }
  const names = new Map<string, string[]>();
  for (const [name, id] of owner) names.set(id, [...(names.get(id) ?? []), name]);

  const sums = new Map<string, number>();
  for (const tx of ledger) {
    if (tx.amount <= 0 || tx.date.slice(0, 10) > today) continue;
    const name = categoryName(countsUnder(tx.category));
    const id = owner.get(name);
    if (id === undefined || (held.has(name) && savings.some(c => c.id === id))) continue;
    const key = `${tx.date.slice(0, 7)} ${id}`;
    sums.set(key, (sums.get(key) ?? 0) + pence(tx.amount));
  }
  const spent = (id: string, month: string) => (sums.get(`${month} ${id}`) ?? 0) / 100;

  const byId = new Map(categories.map(c => [c.id, c]));
  const histories = new Map(categories.map(c => [c.id, setBudget(c.history ?? [], today.slice(0, 7), amountOf(c))]));
  const of = (id: string, month: string): MonthBudget => {
    const category = byId.get(id);
    if (!category) return { amount: 0, carried: 0, total: 0 };
    // A savings target is met or missed in its own month.
    if (category.group === 'savings') { const amount = amountOf(category); return { amount, carried: 0, total: amount }; }
    const budget = monthBudget(histories.get(id)!, month, m => spent(id, m));
    // This month is not over, so what it will leave the next is not known.
    return month > today.slice(0, 7) ? { amount: budget.amount, carried: 0, total: budget.amount } : budget;
  };
  return {
    ownerOf: name => owner.get(categoryName(name)),
    namesOf: id => names.get(id) ?? [],
    isSavings: id => byId.get(id)?.group === 'savings',
    spent,
    of,
    spending: month => {
      let [amount, carried, gone] = [0, 0, 0];
      for (const { id } of spending) {
        const budget = of(id, month);
        if (budget.amount <= 0) continue;
        amount += pence(budget.amount);
        carried += pence(budget.carried);
        gone += pence(spent(id, month));
      }
      return { amount: amount / 100, carried: carried / 100, total: (amount + carried) / 100, spent: gone / 100 };
    },
  };
}

/**
 * The categories as they are to be saved, each with this month's budget in its
 * history. One whose earlier payments change hands (a new name, a line added or
 * taken out), or that turns from saving to spending, starts again this month:
 * what its months left was worked out from other payments.
 *
 * `ledger` is null when the payments did not load, and the names are compared.
 */
export function datedBudgets<C extends BudgetedCategory & { budgeted: number }>(
  before: readonly C[],
  after: readonly C[],
  ledger: Parameters<typeof buildBudgets>[2] | null,
  today: string,
): C[] {
  const month = today.slice(0, 7);
  const was = buildBudgets(before, () => 0, ledger ?? [], today);
  const now = buildBudgets(after, () => 0, ledger ?? [], today);
  const old = new Map(before.map(c => [c.id, c]));
  const changedHands = (id: string, from: string): boolean => {
    if (!ledger) return [...was.namesOf(id)].sort().join('\n') !== [...now.namesOf(id)].sort().join('\n');
    for (let m = from; m < month; m = nextMonth(m)) if (pence(was.spent(id, m)) !== pence(now.spent(id, m))) return true;
    return false;
  };
  return after.map(c => {
    const previous = old.get(c.id);
    const history = c.history ?? [];
    const again = previous !== undefined
      && (was.isSavings(c.id) !== now.isSavings(c.id) || (history[0] !== undefined && changedHands(c.id, history[0].from)));
    // One never dated is dated now, or its carry would start afresh every month.
    return c === previous && !again && history.length > 0 ? c : { ...c, history: setBudget(again ? [] : history, month, c.budgeted) };
  });
}

export interface PaymentMove {
  /** The categories by id. None is no budget at all. */
  from: string | undefined;
  to: string | undefined;
  /** A split payment counts once. */
  payments: number;
}

/** What a change to the budgets does to the payments already filed: which stop counting in one category, or start in another. */
export function paymentMoves(
  before: readonly BudgetedCategory[],
  after: readonly BudgetedCategory[],
  ledger: readonly { id: string; partOf?: string; amount: number; category?: string | null }[],
): PaymentMove[] {
  const [was, now] = [before, after].map(categories => buildBudgets(categories, () => 0, [], ''));
  const moves = new Map<string, Omit<PaymentMove, 'payments'> & { ids: Set<string> }>();
  for (const tx of ledger) {
    if (tx.amount <= 0) continue;
    const name = countsUnder(tx.category);
    const [from, to] = [was!.ownerOf(name), now!.ownerOf(name)];
    if (from === to) continue;
    const key = `${from ?? ''} ${to ?? ''}`;
    let move = moves.get(key);
    if (!move) moves.set(key, move = { from, to, ids: new Set() });
    move.ids.add(tx.partOf ?? tx.id);
  }
  return [...moves.values()].map(({ from, to, ids }) => ({ from, to, payments: ids.size }));
}
