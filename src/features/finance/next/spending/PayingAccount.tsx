import { cn } from '@/lib/utils';
import { BankLogo } from '../../components/BankLogo';
import { NO_ACCOUNT, type AccountBucket, type PayingAccountInfo } from './paying-account';

/** Compact bank mark + account name showing which account pays a bill or subscription. */
export function PayingAccountBadge({ account, showMissing = false, className }: {
  account: PayingAccountInfo | null;
  showMissing?: boolean;
  className?: string;
}) {
  if (!account) {
    return showMissing
      ? <span className={cn('text-xs text-muted-foreground', className)}>Account not set</span>
      : null;
  }
  return (
    <span className={cn('inline-flex min-w-0 max-w-full items-center gap-1 text-xs text-muted-foreground', className)}>
      <BankLogo name={account.bank} className="size-6 shrink-0 text-xs" />
      <span className="truncate">{account.name}</span>
    </span>
  );
}

const PILL = 'inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Filter pills to inspect every direct debit, bill, or subscription leaving one account. */
export function AccountFilterBar({ buckets, total, value, onChange }: {
  buckets: readonly AccountBucket[];
  total: number;
  value: string;
  onChange: (next: string) => void;
}) {
  if (buckets.length < 2 || !buckets.some(b => b.id !== NO_ACCOUNT)) return null;
  const pillClass = (active: boolean) => cn(
    PILL,
    active
      ? 'border-ribbon bg-ribbon text-ribbon-foreground'
      : 'border-border bg-well text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted',
  );

  return (
    <div role="group" aria-label="Filter by paying account" className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')} className={pillClass(value === 'all')}>
        <span>All</span>
        <span className={cn('tabular-nums', value === 'all' ? 'text-ribbon-foreground' : 'text-muted-foreground')}>{total}</span>
      </button>
      {buckets.map(bucket => {
        const active = value === bucket.id;
        return (
          <button
            key={bucket.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? 'all' : bucket.id)}
            className={pillClass(active)}
          >
            {bucket.bank && <BankLogo name={bucket.bank} className="size-6 shrink-0 text-xs" />}
            <span className="truncate">{bucket.name}</span>
            <span className={cn('shrink-0 tabular-nums', active ? 'text-ribbon-foreground' : 'text-muted-foreground')}>{bucket.count}</span>
          </button>
        );
      })}
    </div>
  );
}
