import { useMemo } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import { useFinanceData } from '../../FinanceDataContext';
import { CASHBACK, FRIENDS, type CategoryOption } from './categories';
import { likeliestFirst, type FiledLike } from './category-order';

/** Each budget group, then its items: a group with no items is still somewhere to file a payment. */
export function useCategoryOptions(): CategoryOption[] {
  const { budgetCategories } = useFinanceData();
  return useMemo(() => {
    const options = new Map<string, CategoryOption>();
    const add = (name: string, group?: string) => {
      // A group named "Wants" reads back as no category, so nothing files there.
      if (!options.has(name) && !isUncategorisedTransaction({ category: name })) options.set(name, { name, group });
    };
    for (const category of budgetCategories) {
      add(category.name);
      for (const item of category.items) add(item.name, category.name);
    }
    for (const name of ['Income', CASHBACK, FRIENDS, 'Family Expense', 'Business Expense', 'Other']) add(name);
    return [...options.values()];
  }, [budgetCategories]);
}

export function CategorySelect({ label, value, onChange, options, like, placeholder = 'Pick a category', className }: {
  label: string;
  /** Empty shows the placeholder. */
  value: string;
  onChange: (name: string) => void;
  options: readonly CategoryOption[];
  /** What is being filed, to put the likeliest categories first. */
  like?: FiledLike;
  placeholder?: string;
  className?: string;
}) {
  const { mockTransactions } = useFinanceData();
  const { text, moneyIn, guess } = like ?? {};
  const ordered = useMemo(
    () => (moneyIn === undefined ? options : likeliestFirst(options, mockTransactions, { text: text ?? '', moneyIn, guess })),
    [options, mockTransactions, text, moneyIn, guess],
  );
  // A category a rule or the bank gave may not be in the budget.
  const shown: readonly CategoryOption[] = value && !ordered.some(option => option.name === value) ? [{ name: value }, ...ordered] : ordered;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={className ?? '!min-h-11 w-full rounded-lg text-sm'}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {shown.map(option => (
          <SelectItem key={option.name} value={option.name} className="text-sm">
            {option.label ?? option.name}
            {option.group && <span className="ml-2 text-xs text-muted-foreground">{option.group}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
