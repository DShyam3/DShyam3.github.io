import { useMemo } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isUncategorisedTransaction } from '@/lib/finance/review';
import { useFinanceData } from '../../FinanceDataContext';

export interface CategoryOption {
  name: string;
  /** The budget group an item belongs to. */
  group?: string;
}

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
    for (const name of ['Income', 'Business Expense', 'Other']) add(name);
    return [...options.values()];
  }, [budgetCategories]);
}

export function CategorySelect({ label, value, onChange, options, placeholder = 'Pick a category', className }: {
  label: string;
  /** Empty shows the placeholder. */
  value: string;
  onChange: (name: string) => void;
  options: readonly CategoryOption[];
  placeholder?: string;
  className?: string;
}) {
  // A category a rule or the bank gave may not be in the budget.
  const shown = value && !options.some(option => option.name === value) ? [{ name: value }, ...options] : options;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={className ?? '!min-h-11 w-full rounded-lg text-sm'}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {shown.map(option => (
          <SelectItem key={option.name} value={option.name} className="text-sm">
            {option.name}
            {option.group && <span className="ml-2 text-xs text-muted-foreground">{option.group}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
