import { useState } from 'react';
import { Sparkles, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MerchantAvatar } from './MerchantAvatar';
import { useMerchantLogos } from '../useMerchantLogos';
import { useFinanceData } from '../FinanceDataContext';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import { resolveMerchant } from '@/lib/finance/merchant';
import type { TransactionFix } from '@/lib/finance/tx-fixes';

const PREVIEW_LIMIT = 4;

/**
 * Copilot-style 1-click Transaction Fixes card.
 * Surfaces high-signal refund matches and ML/history category fixes with
 * single-row or batch Dismiss / Fix all actions. Renders nothing when empty.
 */
export function TransactionFixesCard() {
  const {
    transactionFixes,
    applyTransactionFix,
    applyAllTransactionFixes,
    dismissSuggestion,
    dismissSuggestions,
  } = useFinanceData();
  const merchantLogos = useMerchantLogos();
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);

  if (transactionFixes.length === 0) return null;

  const visible = expanded ? transactionFixes : transactionFixes.slice(0, PREVIEW_LIMIT);
  const count = transactionFixes.length;

  const handleFixOne = async (fix: TransactionFix) => {
    setBusy(true);
    try {
      await applyTransactionFix(fix);
    } finally {
      setBusy(false);
    }
  };

  const handleFixAll = async () => {
    setBusy(true);
    try {
      await applyAllTransactionFixes(visible);
    } finally {
      setBusy(false);
    }
  };

  const handleDismissAll = async () => {
    setBusy(true);
    try {
      await dismissSuggestions(visible.map(f => f.fingerprint));
    } finally {
      setBusy(false);
    }
  };

  const fixAllLabel = visible.length === 1
    ? 'Fix'
    : visible.length === 2
      ? 'Fix both'
      : `Fix all ${visible.length}`;

  return (
    <section
      aria-label="Transaction fixes"
      className="surface-card rounded-2xl border border-border/40 bg-card/70 p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold font-mono text-primary">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Transaction fixes</span>
          </div>
          <p className="text-xs text-muted-foreground font-sans">
            {count === 1 ? '1 transaction could use a quick fix.' : `${count} transactions could use a quick fix.`}
          </p>
        </div>
        {count > PREVIEW_LIMIT && (
          <button
            type="button"
            onClick={() => setExpanded(open => !open)}
            className="text-xs font-mono text-muted-foreground hover:text-foreground shrink-0"
          >
            {expanded ? 'Show fewer' : `Show all ${count}`}
          </button>
        )}
      </div>

      <div className="space-y-2">
        {visible.map(fix => (
          <div
            key={fix.fingerprint}
            className="flex items-center gap-3 rounded-lg border border-border/30 bg-background/40 px-3 py-2"
          >
            <MerchantAvatar
              merchant={fix.merchantName}
              fallbackName={fix.merchantName}
              isIncome={fix.kind === 'refund_match' || fix.amount < 0}
              cachedLogo={merchantLogos.get(resolveMerchant(fix.merchantName).slug)}
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-foreground truncate">
                {fix.merchantName}
              </div>
              <div className="text-xs text-muted-foreground truncate">
                {fix.kind === 'refund_match'
                  ? `Match as refund${fix.parentDate ? ` of ${formatDate(fix.parentDate)}` : ''}`
                  : `${fix.fromCategory} → ${fix.toCategory} · ${formatDate(fix.date)}`}
              </div>
            </div>
            <span
              className={
                fix.kind === 'refund_match'
                  ? 'text-xs font-mono font-semibold tabular-nums text-positive shrink-0'
                  : 'text-xs font-mono font-semibold tabular-nums text-foreground shrink-0'
              }
            >
              {fix.kind === 'refund_match'
                ? `+${formatGBP(fix.refundAmount)}`
                : formatGBP(Math.abs(fix.amount))}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFixOne(fix)}
                aria-label={`Apply fix for ${fix.merchantName}`}
                title="Apply fix"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/40 text-muted-foreground hover:text-positive hover:border-positive/40 transition-colors"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void dismissSuggestion(fix.fingerprint)}
                aria-label={`Dismiss fix for ${fix.merchantName}`}
                title="Dismiss"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/40 text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void handleDismissAll()}
          className="h-9 rounded-full text-xs font-mono text-muted-foreground"
        >
          Dismiss
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void handleFixAll()}
          className="h-9 rounded-full text-xs font-mono bg-primary/15 text-primary hover:bg-primary/25 border border-primary/20"
        >
          {fixAllLabel}
        </Button>
      </div>
    </section>
  );
}
