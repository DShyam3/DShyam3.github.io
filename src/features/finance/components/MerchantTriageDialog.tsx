import { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { calculateRuleImpact, spendingShareOf, unfiledMerchants, type CategoryRule, type UnfiledMerchant } from '@/lib/finance';
import { formatGBP } from '@/features/finance/utils/calculations';
import type { MockTransaction } from '@/features/finance/finance-types';

/** Enough to cover most of the pile; the long tail is filed one row at a time. */
const SHOWN = 40;

interface MerchantTriageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transactions: readonly MockTransaction[];
  transferIds: ReadonlySet<string>;
  /** The budget's groups, in budget order. */
  categories: readonly string[];
  onSaveRule: (rule: Omit<CategoryRule, 'id'>) => Promise<{ error: Error | null }>;
}

const keyOf = (group: UnfiledMerchant) => `${group.direction}:${group.pattern}`;

/**
 * Files uncategorised rows a merchant at a time. Each choice saves a rule, so
 * the merchant's past rows are filed now and its future ones on arrival.
 */
export function MerchantTriageDialog({
  open,
  onOpenChange,
  transactions,
  transferIds,
  categories,
  onSaveRule,
}: MerchantTriageDialogProps) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const groups = useMemo(
    () => (open ? unfiledMerchants(transactions, transferIds) : []),
    [open, transactions, transferIds],
  );
  const shown = useMemo(() => groups.slice(0, SHOWN), [groups]);
  const shownSpendCount = shown.filter(g => g.direction === 'spend').length;
  const share = spendingShareOf(groups, SHOWN);
  // A rule also re-files rows outside the group that already carry a
  // category nobody chose, so each line says how many File would change.
  const filesCount = useMemo(
    () => new Map(shown.map(g => [
      keyOf(g),
      calculateRuleImpact([...transactions], { merchant_pattern: g.pattern, category: '', direction: g.direction }).unmodifiedCount,
    ])),
    [shown, transactions],
  );

  const file = async (group: UnfiledMerchant) => {
    const key = keyOf(group);
    const category = choices[key];
    if (!category) return;
    setSavingKey(key);
    try {
      await onSaveRule({ merchant_pattern: group.pattern, category, direction: group.direction });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl gap-4 font-sans">
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-base font-semibold">Categorise by merchant</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {groups.length === 0
              ? 'Every merchant with a usable name is categorised.'
              : shownSpendCount === 0
                ? 'Money in without a category, by payer. Each choice saves a rule.'
                : `${shownSpendCount === 1 ? 'This merchant holds' : `These ${shownSpendCount} merchants hold`} ${share}% of uncategorised spending. Each choice saves a rule, so later payments file themselves.`}
          </DialogDescription>
        </DialogHeader>

        {shown.length > 0 && (
          <ul className="divide-y divide-border/30">
            {shown.map(group => {
              const key = keyOf(group);
              const choice = choices[key] ?? '';
              const options = group.direction === 'income' ? ['Income', ...categories.filter(c => c !== 'Income')] : categories;
              const files = filesCount.get(key) ?? group.count;
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="text-sm font-medium text-foreground truncate">
                      {group.label}
                      {group.direction === 'income' && (
                        <span className="ml-2 text-xs font-normal text-positive">money in</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground truncate" title={group.example}>
                      <span className="font-mono tabular-nums">{group.count}</span>
                      {group.count === 1 ? ' payment' : ' payments'} · <span className="font-mono tabular-nums">{formatGBP(group.total)}</span>
                      {files > group.count && <> · files <span className="font-mono tabular-nums">{files}</span> in all</>}
                      {' · '}{group.example}
                    </div>
                  </div>
                  <Select value={choice} onValueChange={value => setChoices(prev => ({ ...prev, [key]: value }))}>
                    <SelectTrigger className="h-9 w-44 text-xs" aria-label={`Category for ${group.label}`}>
                      <SelectValue placeholder="Choose category" />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      {options.map(name => (
                        <SelectItem key={name} value={name} className="text-xs">{name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!choice || savingKey !== null}
                    onClick={() => void file(group)}
                  >
                    {savingKey === key ? 'Saving…' : 'File'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
