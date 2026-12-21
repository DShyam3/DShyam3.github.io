import { InfoTip } from '@/components/ui/info-tip';
/**
 * Money that may never have left the household: proposed transfer pairs.
 *
 * `findTransferPairCandidates` only proposes -- an amount and a date agreeing
 * is evidence, not proof, and a person confirming each pair is what makes it
 * count against income and spending (transfer-detection.ts). This is that
 * confirmation surface: pending pairs to accept, and confirmed ones to undo.
 *
 * Below the pairs sit one-sided transfers: rows the bank or their name call a
 * transfer, with no matching leg in any tracked account. The other side may be
 * an account of the owner's not tracked here -- or another person. Only the
 * owner knows which, so each one waits for a verdict.
 */

import { useMemo, useState } from 'react';
import { useFinanceData } from '../FinanceDataContext';
import { describeTables, SPENDING_ANSWERS } from '../unloaded-tables';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatGBP } from '@/features/finance/utils/calculations';
import { formatDate } from '@/lib/format-date';
import {
  findCrossCurrencyTransferCandidates,
  findSingleLegTransferCandidates,
  findTransferCycles,
  findTransferPairCandidates,
  isHighConfidenceTransferPair,
  TRANSFER_MATCH_WINDOW_DAYS,
  transferPairKey,
  type SingleLegSignal,
  type TransferCandidateTransaction,
  type TransferSignal,
} from '@/lib/finance/transfer-detection';
import { refundFingerprint } from '@/lib/finance/tx-fixes';
import { findRefundCandidates } from '@/lib/finance/tx-netting';
import { RotateCcw, X } from 'lucide-react';

/** Rows of each list shown before "Show all". Every queue here can reach
 *  back years, and they sit above the transaction list, so drawing them all
 *  slows the whole tab. */
const PREVIEW = 5;

const SIGNAL_LABEL: Record<Exclude<TransferSignal, 'exact_amount'>, string> = {
  same_day: 'Same day',
  provider_says_transfer: 'Bank calls it a transfer',
  name_suggests_transfer: 'Name says transfer',
  savings_category: 'Savings category',
  card_repayment: 'Card repayment',
  account_name_match: 'Account name match',
};

export function TransferReviewSection() {
  const {
    mockTransactions, bankAccounts,
    transferLinks, unloaded, saveTransferLink, deleteTransferLink,
    transferDismissals, dismissTransferPair, restoreTransferPair,
    transferSingleLegs, decideTransferSingleLeg, undoTransferSingleLeg,
    autoTransferLinks, autoInternalSingleLegs,
    transactionNetting, transactionNettingAvailable,
    saveTransactionNetting, deleteTransactionNetting,
    dismissedSuggestions, hiddenSuggestionsFailed, restoreSuggestion,
  } = useFinanceData();
  const [showAutoLinked, setShowAutoLinked] = useState(false);
  const [showDismissed, setShowDismissed] = useState(false);
  const [showAllSingleLegs, setShowAllSingleLegs] = useState(false);
  const [showAllPending, setShowAllPending] = useState(false);
  const [showAllLinks, setShowAllLinks] = useState(false);
  const [showExternalLegs, setShowExternalLegs] = useState(false);
  const [showAllRefunds, setShowAllRefunds] = useState(false);
  const [showDismissedRefunds, setShowDismissedRefunds] = useState(false);

  const accountName = (id: string | null | undefined): string =>
    (id && bankAccounts.find(account => account.id === id)?.name) || 'Unknown account';

  const namesById = useMemo(
    () => new Map(mockTransactions.map(transaction => [transaction.id, transaction.name])),
    [mockTransactions],
  );
  const transactionName = (id: string): string => namesById.get(id) ?? 'Unknown transaction';

  const linkedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const link of transferLinks) {
      ids.add(link.outflowTransactionId);
      ids.add(link.inflowTransactionId);
    }
    return ids;
  }, [transferLinks]);

  const dismissedKeys = useMemo(
    () => new Set(transferDismissals.map(d => transferPairKey(d.outflowTransactionId, d.inflowTransactionId))),
    [transferDismissals],
  );

  /* Legs of a confirmed link are left out before pairing, not filtered out of
     the result afterwards: a row already spoken for must not claim the
     closest match for an unconfirmed one. */
  const candidateTransactions = useMemo((): TransferCandidateTransaction[] => {
    const accountsById = new Map(bankAccounts.map(a => [a.id, a]));
    return mockTransactions.map(tx => {
      const accountId = tx.bankAccountId || tx.accountId || null;
      const account = accountId ? accountsById.get(accountId) : undefined;
      return {
        id: tx.id,
        date: tx.date,
        name: tx.name,
        amount: tx.amount,
        accountId,
        accountType: account?.type,
        accountName: account?.name,
        accountIssuer: account?.issuer,
        category: tx.category,
        providerCategory: tx.providerCategory,
      };
    });
  }, [mockTransactions, bankAccounts]);

  const autoExcludedIds = useMemo(() => {
    const ids = new Set(linkedIds);
    for (const pair of autoTransferLinks) {
      ids.add(pair.outflowId);
      ids.add(pair.inflowId);
    }
    for (const leg of autoInternalSingleLegs) ids.add(leg.transactionId);
    return ids;
  }, [linkedIds, autoTransferLinks, autoInternalSingleLegs]);

  /* Only ambiguous pairs require human review; high-confidence pairs are
     auto-linked at read time and shown in the collapsible audit list below.
     A row already excluded by any route is not offered again. */
  const pending = useMemo(
    () => findTransferPairCandidates(
      candidateTransactions.filter(tx => !autoExcludedIds.has(tx.id)),
      TRANSFER_MATCH_WINDOW_DAYS,
      dismissedKeys,
    ).filter(pair => !isHighConfidenceTransferPair(pair)),
    [candidateTransactions, autoExcludedIds, dismissedKeys],
  );

  const fxPending = useMemo(() => {
    const busy = new Set(autoExcludedIds);
    for (const pair of pending) {
      busy.add(pair.outflowId);
      busy.add(pair.inflowId);
    }
    return findCrossCurrencyTransferCandidates(candidateTransactions, busy, dismissedKeys);
  }, [candidateTransactions, autoExcludedIds, pending, dismissedKeys]);

  const cycles = useMemo(() => findTransferCycles(pending), [pending]);

  /* A row already in a pair -- confirmed, auto-linked, or still proposed -- is
     answered there, and a row with a verdict or auto-internal rule is answered. */
  const singleLegs = useMemo(() => {
    const answered = new Set(autoExcludedIds);
    for (const pair of pending) {
      answered.add(pair.outflowId);
      answered.add(pair.inflowId);
    }
    for (const fx of fxPending) {
      answered.add(fx.outflowId);
      answered.add(fx.inflowId);
    }
    for (const decision of transferSingleLegs) answered.add(decision.transactionId);
    return findSingleLegTransferCandidates(candidateTransactions, answered);
  }, [candidateTransactions, autoExcludedIds, pending, fxPending, transferSingleLegs]);

  const [refundCandidates, dismissedRefunds] = useMemo(() => {
    // Without the hidden list, a refund already dismissed would be offered again.
    if (hiddenSuggestionsFailed) return [[], []];
    const skip = new Set(autoExcludedIds);
    for (const decision of transferSingleLegs) {
      if (decision.verdict === 'internal') skip.add(decision.transactionId);
    }
    for (const net of transactionNetting) {
      skip.add(net.inflowTransactionId);
    }
    const refunds = findRefundCandidates(mockTransactions, skip);
    const isDismissed = (refund: (typeof refunds)[number]) => dismissedSuggestions.has(refundFingerprint(refund));
    return [refunds.filter(refund => !isDismissed(refund)), refunds.filter(isDismissed)];
  }, [mockTransactions, autoExcludedIds, transferSingleLegs, transactionNetting, dismissedSuggestions, hiddenSuggestionsFailed]);

  const internalLegs = transferSingleLegs.filter(decision => decision.verdict === 'internal');
  const externalLegs = transferSingleLegs.filter(decision => decision.verdict === 'external');
  const visibleSingleLegs = showAllSingleLegs ? singleLegs : singleLegs.slice(0, PREVIEW);
  const autoCount = autoTransferLinks.length + autoInternalSingleLegs.length;

  const accountByTxId = useMemo(
    () => new Map(mockTransactions.map(tx => [tx.id, tx.bankAccountId || tx.accountId || null])),
    [mockTransactions],
  );
  const accountOf = (id: string): string | null => accountByTxId.get(id) ?? null;
  const missing = unloaded.filter(name => SPENDING_ANSWERS.has(name));

  if (
    pending.length === 0 && fxPending.length === 0 && autoCount === 0
    && transferLinks.length === 0 && transferDismissals.length === 0
    && singleLegs.length === 0 && transferSingleLegs.length === 0
    && refundCandidates.length === 0 && dismissedRefunds.length === 0 && transactionNetting.length === 0
    && missing.length === 0
  ) return null;

  return (
    <div className="surface-card rounded-lg border border-border/40 bg-card/50 p-5 hover:border-border/80 transition-colors space-y-4">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground font-mono">Possible transfers</h3>
          <InfoTip title="Possible transfers">
            <p>Same amount, close dates, different accounts: evidence, not proof.</p>
            <p>Confirm a pair and it stops counting as income or spending.</p>
          </InfoTip>
        </div>
        {missing.length > 0 && (
          <p role="alert" className="text-xs text-destructive font-mono mt-2">
            Not loaded: {describeTables(missing)}. Income and spending may be off. Close this window to try again.
          </p>
        )}
      </div>

      {cycles.map((cycle, index) => (
        <p key={index} className="text-xs text-muted-foreground font-mono">
          {cycle.accountPath.map(accountName).join(' → ')}, {formatGBP(cycle.totalMoved)} moved
        </p>
      ))}

      {pending.length > 0 && (
        <div className="space-y-2">
          {(showAllPending ? pending : pending.slice(0, PREVIEW)).map(pair => (
            <div
              key={`${pair.outflowId}_${pair.inflowId}`}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
            >
              {/* 15rem before the buttons share its line: at a phone's width
                  they wrap below instead of squeezing the text and its tags. */}
              <div className="min-w-0 grow basis-60 space-y-1">
                <div className="text-xs font-semibold text-foreground font-mono truncate">
                  {transactionName(pair.outflowId)} ({accountName(pair.fromAccountId)})
                  {' → '}
                  {transactionName(pair.inflowId)} ({accountName(pair.toAccountId)})
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  {formatGBP(pair.amount)} · {pair.daysApart === 0 ? 'same day' : `${pair.daysApart} day${pair.daysApart === 1 ? '' : 's'} apart`}
                </div>
                <div className="flex flex-wrap gap-1">
                  {pair.signals
                    .filter((signal): signal is Exclude<TransferSignal, 'exact_amount'> => signal !== 'exact_amount')
                    .map(signal => (
                      <Badge key={signal} variant="outline" className="text-xs font-mono border-border/40 text-muted-foreground">
                        {SIGNAL_LABEL[signal]}
                      </Badge>
                    ))}
                </div>
              </div>
              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void dismissTransferPair(pair.outflowId, pair.inflowId)}
                  className="h-7 rounded-lg text-xs font-mono text-muted-foreground"
                >
                  Not a transfer
                </Button>
                <Button
                  size="sm"
                  onClick={() => void saveTransferLink(pair.outflowId, pair.inflowId)}
                  className="h-7 rounded-lg bg-primary text-primary-foreground text-xs font-mono"
                >
                  Confirm
                </Button>
              </div>
            </div>
          ))}
          {pending.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAllPending(open => !open)}
              aria-expanded={showAllPending}
              className="text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              {showAllPending ? 'Show fewer' : `Show all ${pending.length}`}
            </button>
          )}
        </div>
      )}

      {fxPending.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-border/20">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground font-mono">
            Possible FX transfers ({fxPending.length})
          </h4>
          {fxPending.slice(0, PREVIEW).map(fx => (
            <div
              key={`${fx.outflowId}_${fx.inflowId}`}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
            >
              <div className="min-w-0 grow basis-60 space-y-1">
                <div className="text-xs font-semibold text-foreground font-mono truncate">
                  {transactionName(fx.outflowId)} ({accountName(fx.fromAccountId)})
                  {' → '}
                  {transactionName(fx.inflowId)} ({accountName(fx.toAccountId)})
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  {formatGBP(fx.outflowAmount)} → {formatGBP(fx.inflowAmount)} · {fx.daysApart === 0 ? 'same day' : `${fx.daysApart}d apart`} · ~{Math.round(fx.diffRatio * 100)}% FX diff
                </div>
              </div>
              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void dismissTransferPair(fx.outflowId, fx.inflowId)}
                  className="h-7 rounded-lg text-xs font-mono text-muted-foreground"
                >
                  Not a transfer
                </Button>
                <Button
                  size="sm"
                  onClick={() => void saveTransferLink(fx.outflowId, fx.inflowId)}
                  className="h-7 rounded-lg bg-primary text-primary-foreground text-xs font-mono"
                >
                  Confirm
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {autoCount > 0 && (
        <div className="space-y-2 pt-1 border-t border-border/20">
          <button
            type="button"
            onClick={() => setShowAutoLinked(open => !open)}
            aria-expanded={showAutoLinked}
            className="text-xs font-mono text-muted-foreground hover:text-foreground"
          >
            {autoCount} auto-linked {autoCount === 1 ? 'transfer' : 'transfers'} (excluded automatically)
            {showAutoLinked ? ' · hide' : ' · inspect / undo'}
          </button>
          {showAutoLinked && (
            <div className="space-y-2">
              {autoTransferLinks.map(pair => (
                <div
                  key={`auto_${pair.outflowId}_${pair.inflowId}`}
                  className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
                >
                  <div className="min-w-0 flex-1 text-xs font-mono truncate">
                    {transactionName(pair.outflowId)} ({accountName(pair.fromAccountId)}) {'→'} {transactionName(pair.inflowId)} ({accountName(pair.toAccountId)})
                    <span> · {formatGBP(pair.amount)} · auto</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void dismissTransferPair(pair.outflowId, pair.inflowId)}
                    className="text-muted-foreground hover:text-destructive shrink-0"
                    aria-label="Undo auto-linked transfer"
                    title="Not a transfer (undo)"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {autoInternalSingleLegs.map(leg => (
                <div
                  key={`auto_leg_${leg.transactionId}`}
                  className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
                >
                  <div className="min-w-0 flex-1 text-xs font-mono truncate">
                    {transactionName(leg.transactionId)} ({accountName(leg.accountId)})
                    <span> · {formatGBP(leg.amount)} · own money moving (auto)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void decideTransferSingleLeg(leg.transactionId, 'external')}
                    className="text-muted-foreground hover:text-destructive shrink-0"
                    aria-label="Count as real spending or income instead"
                    title="Count as real spending/income"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {transferLinks.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-border/20">
          {(showAllLinks ? transferLinks : transferLinks.slice(0, PREVIEW)).map(link => (
            <div
              key={link.id}
              className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
            >
              <div className="min-w-0 flex-1 text-xs font-mono truncate">
                {transactionName(link.outflowTransactionId)} {'→'} {transactionName(link.inflowTransactionId)}
                <span className="text-muted-foreground"> · confirmed as a transfer</span>
              </div>
              <button
                type="button"
                onClick={() => void deleteTransferLink(link.id)}
                className="text-muted-foreground hover:text-destructive shrink-0"
                aria-label="Undo this transfer link"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {transferLinks.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAllLinks(open => !open)}
              aria-expanded={showAllLinks}
              className="text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              {showAllLinks ? 'Show fewer' : `Show all ${transferLinks.length}`}
            </button>
          )}
        </div>
      )}

      {transferDismissals.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-border/20">
          <button
            type="button"
            onClick={() => setShowDismissed(open => !open)}
            aria-expanded={showDismissed}
            className="text-xs font-mono text-muted-foreground hover:text-foreground"
          >
            {transferDismissals.length} dismissed {transferDismissals.length === 1 ? 'pair' : 'pairs'}
            {showDismissed ? ' · hide' : ' · show'}
          </button>
          {showDismissed && transferDismissals.map(dismissal => (
            <div
              key={dismissal.id}
              className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
            >
              <div className="min-w-0 flex-1 text-xs font-mono truncate">
                {transactionName(dismissal.outflowTransactionId)} {'→'} {transactionName(dismissal.inflowTransactionId)}
                <span className="text-muted-foreground"> · not a transfer</span>
              </div>
              <button
                type="button"
                onClick={() => void restoreTransferPair(dismissal.id)}
                className="text-muted-foreground hover:text-foreground shrink-0"
                aria-label="Put this pair back up for review"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {(singleLegs.length > 0 || transferSingleLegs.length > 0) && (
        <div className="space-y-2 pt-3 border-t border-border/20">
          <div className="flex min-w-0 items-center gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground font-mono">One-sided transfers</h4>
            <InfoTip title="One-sided transfers">
              <p>Marked as a transfer, but nothing matching arrived in or left another tracked account.</p>
              <p>If the other side is an untracked account of yours, it is not spending or income.</p>
            </InfoTip>
          </div>

          {visibleSingleLegs.map(leg => (
            <div
              key={leg.transactionId}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
            >
              <div className="min-w-0 grow basis-60 space-y-1">
                <div className="text-xs font-semibold text-foreground font-mono truncate">
                  {transactionName(leg.transactionId)} ({accountName(leg.accountId)})
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  {leg.direction === 'out' ? '−' : '+'}{formatGBP(leg.amount)} · {formatDate(leg.date)}
                </div>
                <div className="flex flex-wrap gap-1">
                  {leg.signals.map((signal: SingleLegSignal) => (
                    <Badge key={signal} variant="outline" className="text-xs font-mono border-border/40 text-muted-foreground">
                      {SIGNAL_LABEL[signal]}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void decideTransferSingleLeg(leg.transactionId, 'external')}
                  className="h-7 rounded-lg text-xs font-mono text-muted-foreground"
                >
                  {leg.direction === 'out' ? 'Real spending' : 'Real income'}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void decideTransferSingleLeg(leg.transactionId, 'internal')}
                  className="h-7 rounded-lg bg-primary text-primary-foreground text-xs font-mono"
                >
                  My own account
                </Button>
              </div>
            </div>
          ))}

          {singleLegs.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAllSingleLegs(open => !open)}
              aria-expanded={showAllSingleLegs}
              className="text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              {showAllSingleLegs ? 'Show fewer' : `Show all ${singleLegs.length}`}
            </button>
          )}

          {internalLegs.map(decision => (
            <div
              key={decision.id}
              className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
            >
              <div className="min-w-0 flex-1 text-xs font-mono truncate">
                {transactionName(decision.transactionId)} ({accountName(accountOf(decision.transactionId))})
                <span className="text-muted-foreground"> · your own account, not counted</span>
              </div>
              <button
                type="button"
                onClick={() => void undoTransferSingleLeg(decision.id)}
                className="text-muted-foreground hover:text-destructive shrink-0"
                aria-label="Count this as spending or income again"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {externalLegs.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowExternalLegs(open => !open)}
                aria-expanded={showExternalLegs}
                className="text-xs font-mono text-muted-foreground hover:text-foreground"
              >
                {externalLegs.length} marked as real spending or income
                {showExternalLegs ? ' · hide' : ' · show'}
              </button>
              {showExternalLegs && externalLegs.map(decision => (
                <div
                  key={decision.id}
                  className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
                >
                  <div className="min-w-0 flex-1 text-xs font-mono truncate">
                    {transactionName(decision.transactionId)}
                    <span className="text-muted-foreground"> · real spending or income</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void undoTransferSingleLeg(decision.id)}
                    className="text-muted-foreground hover:text-foreground shrink-0"
                    aria-label="Put this back up for review"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {transactionNettingAvailable && (refundCandidates.length > 0 || dismissedRefunds.length > 0 || transactionNetting.length > 0) && (
        <div className="space-y-2 pt-3 border-t border-border/20">
          <div className="flex min-w-0 items-center gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground font-mono">
              Refunds & reimbursements
            </h4>
            <InfoTip title="Refunds & reimbursements">
              <p>Matching a refund to its original purchase nets out the spending without changing raw bank rows.</p>
            </InfoTip>
          </div>
          {(showAllRefunds ? refundCandidates : refundCandidates.slice(0, PREVIEW)).map(candidate => (
            <div
              key={`refund_${candidate.parentTransactionId}_${candidate.inflowTransactionId}`}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/40 bg-card/40 px-3 py-2"
            >
              <div className="min-w-0 grow basis-60 space-y-1">
                <div className="text-xs font-semibold text-foreground font-mono truncate">
                  {candidate.merchantName}
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  +{formatGBP(candidate.refundAmount)} refund of {formatGBP(candidate.parentAmount)} · {candidate.daysApart === 0 ? 'same day' : `${candidate.daysApart}d later`}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => void saveTransactionNetting(candidate.parentTransactionId, candidate.inflowTransactionId, 'refund')}
                  className="h-7 rounded-lg bg-primary text-primary-foreground text-xs font-mono"
                >
                  Match refund
                </Button>
              </div>
            </div>
          ))}
          {refundCandidates.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAllRefunds(open => !open)}
              aria-expanded={showAllRefunds}
              className="text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              {showAllRefunds ? 'Show fewer' : `Show all ${refundCandidates.length}`}
            </button>
          )}
          {transactionNetting.map(net => (
            <div
              key={net.id}
              className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
            >
              <div className="min-w-0 flex-1 text-xs font-mono truncate">
                {transactionName(net.inflowTransactionId)} {'→'} {transactionName(net.parentTransactionId)}
                <span> · netted as {net.kind}</span>
              </div>
              <button
                type="button"
                onClick={() => void deleteTransactionNetting(net.id)}
                className="text-muted-foreground hover:text-destructive shrink-0"
                aria-label="Remove refund netting"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {dismissedRefunds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDismissedRefunds(open => !open)}
              aria-expanded={showDismissedRefunds}
              className="block text-xs font-mono text-muted-foreground hover:text-foreground"
            >
              {dismissedRefunds.length} dismissed {dismissedRefunds.length === 1 ? 'refund' : 'refunds'}
              {showDismissedRefunds ? ' · hide' : ' · show'}
            </button>
          )}
          {showDismissedRefunds && dismissedRefunds.map(refund => (
            <div
              key={refundFingerprint(refund)}
              className="flex items-center gap-3 rounded-lg border border-border/20 bg-card/20 min-h-8 px-3 py-1 text-muted-foreground"
            >
              <div className="min-w-0 flex-1 text-xs font-mono">
                <div className="truncate">{refund.merchantName}</div>
                <div>+{formatGBP(refund.refundAmount)} refund of {formatGBP(refund.parentAmount)}</div>
              </div>
              <button
                type="button"
                onClick={() => void restoreSuggestion(refundFingerprint(refund))}
                className="text-muted-foreground hover:text-foreground shrink-0"
                aria-label={`Suggest the ${refund.merchantName} refund again`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
