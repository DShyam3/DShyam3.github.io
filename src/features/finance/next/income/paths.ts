/**
 * Where the Income & tax page and its sub pages live. `/finance/income/<anything>`
 * resolves to the Income section, so the sub pages need no finance route of their own.
 */
export const INCOME_PATH = '/finance/income';

export const INCOME_SUBTABS = [
  { key: '', label: 'Overview' },
  { key: 'payslips', label: 'Payslips' },
  { key: 'calculator', label: 'Calculator' },
  { key: 'leave', label: 'Leave' },
  { key: 'people', label: 'People' },
] as const;

/** Pages reached from a sub tab rather than shown in the nav. */
export type IncomeSubPage = (typeof INCOME_SUBTABS)[number]['key'] | 'breakdown';

export const pathForIncome = (sub: IncomeSubPage): string =>
  sub ? `${INCOME_PATH}/${sub}` : INCOME_PATH;

/** An unknown segment, such as an old `/finance/income/tax-income` bookmark, opens the overview. */
export const incomeSubFromPath = (pathname: string): IncomeSubPage => {
  const seg = pathname.slice(INCOME_PATH.length).split('/')[1] ?? '';
  if (seg === 'breakdown') return 'breakdown';
  // The old Tax Calculator's address opens the calculator that replaced it.
  if (seg === 'tax-calculator') return 'calculator';
  return INCOME_SUBTABS.find(t => t.key === seg)?.key ?? '';
};
