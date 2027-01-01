import { BankAccount, BudgetCategory } from '@/features/finance/finance-types';
import defaultPresets from '@/data/presets.json';

const { DEFAULT_CATEGORY_PRESETS } = defaultPresets;

export const DEFAULT_GROUPS: Record<string, 'needs' | 'wants' | 'savings'> = {
  home: 'needs',
  housing: 'needs',
  needs: 'needs',
  food_drink: 'needs',
  transportation: 'needs',
  insurance: 'needs',
  utilities: 'needs',
  rent: 'needs',
  subscriptions: 'wants',
  video_ent: 'wants',
  shopping: 'wants',
  entertainment: 'wants',
  pet: 'wants',
  self_care: 'wants',
  donations: 'wants',
  travel: 'wants',
  gifts: 'wants',
  other: 'wants',
  wants: 'wants',
  savings: 'savings'
};

export const calculateWeekends = (year: number): number => {
  let count = 0;
  const date = new Date(year, 0, 1);
  while (date.getFullYear() === year) {
    const day = date.getDay();
    if (day === 0 || day === 6) count++;
    date.setDate(date.getDate() + 1);
  }
  return count;
};

/** £1,234.50 as typed, or null for anything that is not an amount of nought or more. */
export const poundsOf = (text: string): number | null => {
  const clean = text.replace(/[£,\s]/g, '');
  return /^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(clean) ? Math.round(Number(clean) * 100) / 100 : null;
};

export { priceOf } from '@/lib/price';

export const formatGBP = (num: number) => {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(num);
};

/** The one money label for a chart axis: £0.60, £850, £1.05k, −£2k. Keeps two
    decimals when it needs them, so no gridline is labelled with a rounded value. */
export const axisGBP = (value: number) => {
  const abs = Math.abs(value);
  const text = abs >= 1000
    ? `${Number((abs / 1000).toFixed(2))}k`
    : Number.isInteger(abs) ? String(abs) : abs.toFixed(2).replace(/\.00$/, '');
  return `${value < 0 ? '−' : ''}£${text}`;
};

export const formatWholeGBP = (num: number) => {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  }).format(num);
};

export const stripNumberFormatting = (value: string) => value.replace(/,/g, '');

export const formatNumberInput = (value: string | number) => {
  const rawValue = String(value).replace(/,/g, '');
  if (rawValue === '') return '';

  const isNegative = rawValue.startsWith('-');
  const unsignedValue = rawValue.replace(/-/g, '');
  const [wholePart, ...decimalParts] = unsignedValue.split('.');
  const formattedWholePart = wholePart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimalPart = decimalParts.join('');

  return `${isNegative ? '-' : ''}${formattedWholePart}${unsignedValue.includes('.') ? `.${decimalPart}` : ''}`;
};

export const parseFormattedFloat = (value: string) => parseFloat(stripNumberFormatting(value));


export const formatReadableDate = (dateStr?: string) => {
  if (!dateStr) return 'N/A';
  const parts = dateStr.split('-');
  if (parts.length < 2) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parts[2] ? parseInt(parts[2], 10) : 1;
  const date = new Date(year, month, day);
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
};

export const getCategoryDefaultEmoji = (name: string): string => {
  const preset = DEFAULT_CATEGORY_PRESETS.find(
    p => p.name.toLowerCase() === name.toLowerCase()
  );
  if (preset) return preset.emoji;

  const lower = name.toLowerCase();
  if (lower.includes('housing') || lower.includes('rent') || lower.includes('mortgage') || lower.includes('home')) return '🏠';
  if (lower.includes('food') || lower.includes('grocery') || lower.includes('supermarket') || lower.includes('groceries')) return '🛒';
  if (lower.includes('dining') || lower.includes('restaurant') || lower.includes('eat') || lower.includes('cafe')) return '🍔';
  if (lower.includes('transport') || lower.includes('car') || lower.includes('uber') || lower.includes('taxi') || lower.includes('fuel') || lower.includes('gas')) return '🚗';
  if (lower.includes('utilities') || lower.includes('bills') || lower.includes('energy') || lower.includes('water') || lower.includes('electricity') || lower.includes('internet') || lower.includes('phone')) return '⚡';
  if (lower.includes('entertainment') || lower.includes('fun') || lower.includes('movie') || lower.includes('netflix') || lower.includes('game') || lower.includes('sub')) return '🎬';
  if (lower.includes('savings') || lower.includes('invest') || lower.includes('investing') || lower.includes('emergency')) return '💰';
  if (lower.includes('shopping') || lower.includes('clothes') || lower.includes('shop')) return '🛍';
  if (lower.includes('health') || lower.includes('medical') || lower.includes('gym') || lower.includes('fitness') || lower.includes('care')) return '❤';
  if (lower.includes('donation')) return '🤝';
  if (lower.includes('travel') || lower.includes('vacation')) return '✈';
  if (lower.includes('gift')) return '🎁';
  if (lower.includes('pet')) return '🐶';
  if (lower.includes('insurance')) return '☂';
  if (lower.includes('loan')) return '💰';
  return '📂';
};

const getAccountDefaultEmoji = (type: string, name: string): string => {
  const lower = name.toLowerCase();
  if (lower.includes('checking') || lower.includes('current')) return '💵';
  if (lower.includes('savings')) return '🐷';
  if (type === 'credit') return '💳';
  if (type === 'investment') return '📈';
  return '💰';
};

/**
 * Brand colours, deliberately left as hex rather than design tokens.
 *
 * Everything else in the finance feature moved onto --chart-1..5, --positive
 * and --destructive in 7.C. These are the exception: Monzo's coral and Amex's
 * blue are identity, the same kind of thing as a logo, and the whole point is
 * that you recognise an account by its colour. Tokenising them would make the
 * accounts list less informative, not more consistent.
 */
const BRAND_COLORS: readonly (readonly [string, string])[] = [
  ['chase', 'hsl(175 69% 22%)'], // teal
  ['monzo', 'hsl(19 100% 50%)'], // monzo hot coral
  ['revolut', 'hsl(217 91% 60%)'], // blue
  ['amex', 'hsl(224 64% 33%)'], // deep blue
  ['american express', 'hsl(224 64% 33%)'], // deep blue
  ['vanguard', 'hsl(0 83% 35%)'], // dark red
  ['barclaycard', 'hsl(196 100% 47%)'], // barclays blue
  ['barclays', 'hsl(196 100% 47%)'], // barclays blue
  ['hsbc', 'hsl(355 100% 43%)'], // hsbc red
  ['lloyds', 'hsl(164 100% 21%)'], // lloyds green
  ['natwest', 'hsl(275 52% 32%)'], // natwest purple
  ['santander', 'hsl(0 100% 46%)'], // santander red
  ['halifax', 'hsl(209 100% 36%)'], // halifax blue
];

const getAccountDefaultColor = (name: string): string => {
  const lower = name.toLowerCase();
  const match = BRAND_COLORS.find(([brand]) => lower.includes(brand));
  return match ? match[1] : 'hsl(215 16% 35%)'; // slate
};

/**
 * Fills in an emoji and colour where a stored row has none.
 *
 * The input is precisely "an account row that may predate those two columns" --
 * everything else is required, which is what makes returning a complete
 * BankAccount honest rather than an assertion.
 */
type StoredAccount = Omit<BankAccount, 'emoji' | 'color'> &
  Partial<Pick<BankAccount, 'emoji' | 'color'>>;

export const sanitizeBankAccounts = (accounts: StoredAccount[]): BankAccount[] => {
  if (!Array.isArray(accounts)) return [];
  return accounts.map(acc => ({
    ...acc,
    emoji: acc.emoji || getAccountDefaultEmoji(acc.type || '', acc.name || ''),
    color: acc.color || getAccountDefaultColor(acc.name || '')
  }));
};

/** Same, for categories: supplies the group and emoji rows may lack. */
type StoredCategory = Omit<BudgetCategory, 'group' | 'emoji'> &
  Partial<Pick<BudgetCategory, 'group' | 'emoji'>>;

export const sanitizeBudgetCategories = (categories: StoredCategory[]): BudgetCategory[] => {
  if (!Array.isArray(categories)) return [];
  return categories.map(cat => {
    let group = cat.group;
    if (!group) {
      const id = cat.id?.toLowerCase() || '';
      const name = cat.name?.toLowerCase() || '';
      if (id in DEFAULT_GROUPS) {
        group = DEFAULT_GROUPS[id];
      } else if (name in DEFAULT_GROUPS) {
        group = DEFAULT_GROUPS[name];
      } else if (id === 'housing' || id === 'needs' || id === 'insurance' || name === 'housing' || name === 'needs' || name === 'insurance') {
        group = 'needs';
      } else if (id === 'savings' || name === 'savings') {
        group = 'savings';
      } else {
        group = 'wants';
      }
    }
    return {
      ...cat,
      group,
      budgeted: cat.budgeted !== undefined ? cat.budgeted : 0,
      items: cat.items || [],
      emoji: cat.emoji || getCategoryDefaultEmoji(cat.name || '')
    };
  });
};
