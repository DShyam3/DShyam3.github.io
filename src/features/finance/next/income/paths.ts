/**
 * Where the Income page and its sub pages live. `/finance/income/<anything>`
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
export type IncomeSubPage = (typeof INCOME_SUBTABS)[number]['key'] | 'breakdown' | 'tax-years';

/** The line under the Income title, per sub page. */
export const INCOME_SUBTITLES: Record<IncomeSubPage, string> = {
  '': 'What you earn, what comes off, and when it lands',
  breakdown: 'Your pay, per period',
  'tax-years': 'Tax rates since 2020, and what they took',
  payslips: 'Every payslip, read on this device',
  calculator: 'Try any salary. Never changes your setup',
  leave: 'Your year of leave, booked and planned',
  people: 'Who paid you, and what for',
};

export const pathForIncome = (sub: IncomeSubPage): string =>
  sub ? `${INCOME_PATH}/${sub}` : INCOME_PATH;

/** An unknown segment, such as an old `/finance/income/tax-income` bookmark, opens the overview. */
export const incomeSubFromPath = (pathname: string): IncomeSubPage => {
  const seg = pathname.slice(INCOME_PATH.length).split('/')[1] ?? '';
  if (seg === 'breakdown' || seg === 'tax-years') return seg;
  // The old Tax Calculator's address opens the calculator that replaced it.
  if (seg === 'tax-calculator') return 'calculator';
  return INCOME_SUBTABS.find(t => t.key === seg)?.key ?? '';
};
