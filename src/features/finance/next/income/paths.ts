/**
 * Where the Income & tax page and its sub pages live. The old Tax & Pay page
 * stays at OLD_INCOME_PATH until the new page does everything it did.
 * `/finance/income/<anything unknown>` already resolves to the Tax & Pay
 * section, so neither needs a change to the finance router.
 */
export const INCOME_PATH = '/finance/income';
export const OLD_INCOME_PATH = '/finance/income/old';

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

export const isOldIncomePath = (pathname: string): boolean =>
  pathname === OLD_INCOME_PATH || pathname.startsWith(`${OLD_INCOME_PATH}/`);

/** An unknown segment, such as an old `/finance/income/tax-income` bookmark, opens the overview. */
export const incomeSubFromPath = (pathname: string): IncomeSubPage => {
  const seg = pathname.slice(INCOME_PATH.length).split('/')[1] ?? '';
  if (seg === 'breakdown') return 'breakdown';
  return INCOME_SUBTABS.find(t => t.key === seg)?.key ?? '';
};
