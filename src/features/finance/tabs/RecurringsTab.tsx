import React from 'react';
import { RecurringBill } from '@/features/finance/finance-types';
import { Check, Plus, Edit2, Trash2 } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip as RechartsTooltip } from 'recharts';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { toISODate } from '@/lib/finance/dates';
import { formatDayMonth } from '@/lib/format-date';
import { earlyPaymentTarget, tickIsForEarlierDate, type RecurringCandidate } from '@/lib/finance/recurring-detection';
import { settledBillIdsForCurrentMonth } from '@/lib/finance/bill-schedule';
import { BillsCalendar } from '@/features/finance/components/BillsCalendar';
import { SubscriptionRadarSection } from '@/features/finance/components/SubscriptionRadarSection';
import { SubscriptionAuditSection } from '@/features/finance/components/SubscriptionAuditSection';
import { billsThisMonth, isDueThisMonth } from '../finance-defaults';

interface RecurringsTabProps {
  recurrings: RecurringBill[];
  candidates: RecurringCandidate[];
  onReviewCandidate: (candidate: RecurringCandidate) => void;
  onDismissCandidate: (candidate: RecurringCandidate) => void;
  busy?: boolean;
  detectionUnavailable?: boolean;
  paymentEvidence?: ReadonlyMap<string, { date: string; amount: number }>;
  currentMonth: number;
  formatGBP: (num: number) => string;
  onOpenAddModal: () => void;
  onTogglePaid: (id: string) => void;
  onPayEarly?: (id: string) => void;
  onEditRecurring: (bill: RecurringBill) => void;
  onDeleteRecurring: (id: string) => void;
  onUndismissRecurring: (id: string) => void;
}

const getDueDateText = (bill: RecurringBill, currentMonth: number, displayMonth?: number): string => {
  const monthToUse = displayMonth || currentMonth;
  const monthStr = new Date(2026, monthToUse - 1, 1).toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
  const dayStr = String(bill.dueDate).padStart(2, '0');
  return `${dayStr} ${monthStr}`;
};

const EarlyPaymentButton: React.FC<{ target: string; disabled: boolean; onPay: () => void }> = ({ target, disabled, onPay }) => {
  const date = formatDayMonth(target);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPay}
      className="inline-flex h-6 items-center whitespace-nowrap px-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
      title={`Record today's payment as the ${date} payment, paid early`}
    >
      Paid {date} early
    </button>
  );
};

export const RecurringsTab: React.FC<RecurringsTabProps> = ({
  recurrings,
  candidates,
  onReviewCandidate,
  onDismissCandidate,
  busy = false,
  detectionUnavailable = false,
  paymentEvidence,
  currentMonth,
  formatGBP,
  onOpenAddModal,
  onTogglePaid,
  onPayEarly,
  onEditRecurring,
  onDeleteRecurring,
  onUndismissRecurring,
}) => {
  const activeBills = recurrings.filter(bill => !bill.status || bill.status === 'active');
  const inactiveBills = recurrings.filter(bill => bill.status === 'inactive' || bill.status === 'dismissed');
  const thisMonthBills = activeBills.filter(r => isDueThisMonth(r, currentMonth));
  const todayDay = new Date().getDate();
  const today = toISODate(new Date());
  const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;

  interface DisplayBill extends RecurringBill {
    displayMonth?: number;
  }

  const futureBills: DisplayBill[] = [];
  activeBills.forEach(r => {
    const isDueThis = isDueThisMonth(r, currentMonth);
    if (!isDueThis) {
      futureBills.push({
        ...r,
        displayMonth: r.dueMonth || nextMonth
      });
    } else {
      if (todayDay >= 25 && r.dueDate <= 7) {
        futureBills.push({
          ...r,
          displayMonth: nextMonth
        });
      }
    }
  });

  const thisMonthIds = new Set(thisMonthBills.map(r => r.id));

  const evidenceDates = new Map<string, string>();
  if (paymentEvidence) {
    for (const [billId, ev] of paymentEvidence) {
      evidenceDates.set(billId, ev.date);
    }
  }
  const settledBillIds = settledBillIdsForCurrentMonth(activeBills, today, evidenceDates);

  const { total: totalAmount, paid: paidAmount, left: leftAmount } = billsThisMonth(activeBills, currentMonth, settledBillIds);

  const recurringCategoryData = thisMonthBills.reduce((acc, bill) => {
    const cat = bill.category || 'Other';
    const existing = acc.find(item => item.name === cat);
    if (existing) {
      existing.value += bill.amount;
    } else {
      acc.push({ name: cat, value: bill.amount });
    }
    return acc;
  }, [] as { name: string; value: number }[])
  .map((item, idx) => ({
    ...item,
    color: [
      'hsl(var(--chart-3))',
      'hsl(var(--positive))',
      'hsl(var(--chart-4))',
      'hsl(var(--destructive))',
      'hsl(var(--chart-5))',
      'hsl(var(--chart-5))',
      'hsl(var(--chart-2))',
      'hsl(var(--chart-4))',
    ][idx % 8]
  }));

  const recurringPieData = recurringCategoryData.length > 0
    ? recurringCategoryData
    : [{ name: 'No bills', value: 1, color: 'hsl(var(--muted))' }];

  return (
    <div className="space-y-6">
      {/* Subscriptions Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold font-sans text-foreground">
            Subscriptions &amp; bills
          </h2>
          <p className="text-xs font-sans text-muted-foreground mt-1">
            Auto-tracked recurring payments, renewals, and scheduled bills
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onOpenAddModal} disabled={busy} className="rounded-xl text-xs font-sans h-9 px-4">
          <Plus className="h-3.5 w-3.5" /> Add bill
        </Button>
      </div>

      <SubscriptionRadarSection />
      <SubscriptionAuditSection />

      {(detectionUnavailable || candidates.length > 0) && (
      <section className="surface-card bg-card/70 border border-border/40 rounded-2xl p-5 space-y-3">
        <div className="flex min-w-0 items-center gap-2">
          <h4 className="text-sm font-semibold font-sans text-foreground">Suggested recurring payments ({candidates.length})</h4>
          <InfoTip title="Suggested recurring payments">
            <p>Detected from repeated payments in your imported bank records. Confirm each suggestion before it joins your schedule.</p>
            <p>A payment last seen in records does not prove the subscription is still active.</p>
          </InfoTip>
        </div>
        {detectionUnavailable && (
          <p className="text-xs font-sans text-muted-foreground">Suggestions wait for transactions to finish loading.</p>
        )}
        {!detectionUnavailable && candidates.map(candidate => (
          <div key={candidate.key} className="border-t border-border/40 pt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold break-words">{candidate.name}</p>
                <p className="text-xs text-muted-foreground font-mono">
                  {formatGBP(candidate.amount)} · {candidate.frequency} · Last seen: {candidate.lastPaidDate}
                </p>
                {candidate.stale && <p className="text-xs text-muted-foreground">May have stopped</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" className="text-xs" disabled={busy} onClick={() => onReviewCandidate(candidate)}>Review</Button>
                <Button size="sm" variant="outline" className="text-xs" disabled={busy} onClick={() => onDismissCandidate(candidate)}>Not recurring</Button>
              </div>
            </div>
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">Payment history ({candidate.payments.length})</summary>
              <ul className="mt-2 space-y-1">
                {candidate.payments.map(payment => (
                  <li key={payment.id} className="flex flex-wrap justify-between gap-2 font-mono">
                    <span>{payment.date} · {payment.name}</span><span>{formatGBP(Math.abs(payment.amount))}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        ))}
      </section>
      )}

      <div className="space-y-8">
        {/* Progress Card */}
        <div className="surface-card bg-card/70 border border-border/40 rounded-2xl p-6 md:p-8 flex flex-col sm:flex-row items-center justify-around gap-6">
          <div className="text-center sm:text-left space-y-1">
            <span className="text-3xl md:text-4xl font-bold font-mono tabular-nums text-foreground block">
              {formatGBP(leftAmount)}
            </span>
            <span className="text-xs text-muted-foreground block font-sans font-medium">
              Left to pay this month
            </span>
          </div>

          <div className="w-24 h-24 flex items-center justify-center relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={recurringPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={0}
                  outerRadius={38}
                  paddingAngle={0}
                  dataKey="value"
                  stroke="none"
                >
                  {recurringPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="text-center sm:text-right space-y-1">
            <span className="text-3xl md:text-4xl font-bold font-mono tabular-nums text-foreground block">
              {formatGBP(paidAmount)}
            </span>
            <span className="text-xs text-muted-foreground block font-sans font-medium">
              Paid so far
            </span>
          </div>
        </div>

        <section className="surface-card bg-card/70 rounded-2xl border border-border/40 p-5 space-y-3">
          <h4 className="text-sm font-semibold font-sans text-foreground">Bills calendar</h4>
          <BillsCalendar recurrings={recurrings} paymentEvidence={paymentEvidence} formatGBP={formatGBP} />
        </section>

        {inactiveBills.length > 0 && (
          <section className="surface-card bg-card/70 rounded-2xl border border-border/40 p-5 space-y-3">
            <div className="flex min-w-0 items-center gap-2">
              <h4 className="text-sm font-semibold font-sans text-foreground">Inactive &amp; dismissed ({inactiveBills.length})</h4>
              <InfoTip title="Inactive and dismissed payments">
                <p>Excluded from your recurring schedule. Edit an entry to make it active again.</p>
                <p>A payment marked not recurring stays out of suggestions until you show it again.</p>
              </InfoTip>
            </div>
            {inactiveBills.map(bill => (
              <div key={bill.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-3">
                <div className="text-xs space-y-1">
                  <p className="font-semibold">{bill.name} · {bill.status === 'dismissed' ? 'Not recurring' : 'Inactive'}</p>
                  {bill.lastPaidDate && <p className="text-muted-foreground">Last paid (confirmed): {bill.lastPaidDate}</p>}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="text-xs" disabled={busy} onClick={() => onEditRecurring(bill)}>Edit / restore</Button>
                  {bill.status === 'dismissed' ? (
                    <Button size="sm" variant="outline" className="text-xs" disabled={busy} onClick={() => onUndismissRecurring(bill.id)}>Show as suggestion again</Button>
                  ) : (
                    <Button size="sm" variant="outline" className="text-xs text-destructive" disabled={busy} onClick={() => onDeleteRecurring(bill.id)}>Delete</Button>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Grouped Lists */}
        <div className="space-y-8">
          {/* Section 1: Due This Month */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-foreground font-sans">
                Due this month ({thisMonthBills.length})
              </h4>
              <span className="text-xs font-mono font-medium text-muted-foreground">
                Total: {formatGBP(totalAmount)}
              </span>
            </div>

            <div className="surface-card bg-card/70 rounded-2xl border border-border/40 p-5 space-y-1">
              {thisMonthBills.map(bill => {
                const effectivelyPaid = settledBillIds.has(bill.id);
                const noTickYet = tickIsForEarlierDate(bill, today);
                const settledByBank = effectivelyPaid && (!bill.isPaid || noTickYet);
                const dueDateText = getDueDateText(bill, currentMonth);
                const earlyTarget = onPayEarly ? earlyPaymentTarget(bill, today) : undefined;
                const earlyButton = onPayEarly && earlyTarget
                  ? <EarlyPaymentButton target={earlyTarget} disabled={busy} onPay={() => onPayEarly(bill.id)} />
                  : null;
                return (
                  <div
                    key={bill.id}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0 py-2 border-b border-border/5 last:border-b-0"
                  >
                    <div className="flex items-center gap-6 min-w-0 flex-1">
                      <span className="shrink-0 w-16 text-muted-foreground font-mono text-xs">
                        {dueDateText}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          {bill.emoji && <span className="shrink-0 text-sm">{bill.emoji}</span>}
                          <span className="flex items-baseline gap-1 min-w-0">
                            <span className={cn("font-semibold text-xs truncate", effectivelyPaid ? "line-through text-muted-foreground" : "text-foreground")}>
                              {bill.name}
                            </span>
                            {bill.provider && (
                              <span className="text-xs text-muted-foreground font-normal truncate max-w-[50%]">· {bill.provider}</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground lowercase font-normal shrink-0">
                            {bill.frequency}
                          </span>
                          {settledByBank && (
                            <span className="text-xs font-mono text-positive shrink-0">· Paid via bank</span>
                          )}
                        </div>
                        {bill.lastPaidDate && <p className="text-xs text-muted-foreground">Last paid (confirmed): {bill.lastPaidDate}</p>}
                        {paymentEvidence?.has(bill.id) && (
                          <p className="text-xs text-muted-foreground">
                            Last seen in records: {paymentEvidence.get(bill.id)!.date} · {formatGBP(paymentEvidence.get(bill.id)!.amount)}
                          </p>
                        )}
                        {earlyButton && <div className="sm:hidden">{earlyButton}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0 justify-between sm:justify-end sm:ml-auto">
                      <div className="flex items-center gap-1 card-actions transition-opacity mr-2">
                        <button
                          disabled={busy}
                          onClick={() => onEditRecurring(bill)}
                          className="text-muted-foreground hover:text-foreground p-1 transition-colors"
                          title="Edit"
                        >
                          <Edit2 className="h-3 w-3" />
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => onDeleteRecurring(bill.id)}
                          className="text-destructive hover:text-destructive p-1 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      <span className={cn("min-w-0 px-2 rounded-sm text-xs leading-5 font-mono uppercase border border-border/30 bg-muted/20 text-muted-foreground flex items-center gap-1")}>
                        {bill.emoji && <span>{bill.emoji}</span>}
                        <span className="truncate">{bill.tag || bill.category || 'BILL'}</span>
                      </span>

                      <span className={cn("font-mono font-bold text-xs w-20 text-right", effectivelyPaid ? "text-muted-foreground line-through" : "text-foreground")}>
                        {formatGBP(bill.amount)}
                      </span>

                      {earlyButton && <div className="hidden sm:block">{earlyButton}</div>}

                      {!noTickYet && (
                        <button
                          disabled={busy}
                          onClick={() => onTogglePaid(bill.id)}
                          className={cn(
                            "w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0",
                            effectivelyPaid
                              ? "bg-positive border-positive text-positive-foreground"
                              : "border-border/40 hover:border-primary/50 bg-background/50"
                          )}
                          title={bill.isPaid ? "Mark as unpaid" : settledByBank ? "Settled by bank payment (click to also mark manually)" : "Mark as paid"}
                        >
                          {bill.isPaid && <Check className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {thisMonthBills.length === 0 && (
                <p className="text-xs text-muted-foreground italic py-6 text-center">No recurring bills due this month.</p>
              )}
            </div>
          </div>

          {/* Section 2: Future Bills */}
          <div>
            <h4 className="text-sm font-semibold text-foreground font-sans mb-3">
              Upcoming &amp; scheduled ({futureBills.length})
            </h4>

            <div className="surface-card bg-card/70 rounded-2xl border border-border/40 p-5 space-y-1">
              {futureBills.map(bill => {
                const dueDateText = getDueDateText(bill, currentMonth, bill.displayMonth);
                // A bill in both lists keeps its button in Due this month only.
                const earlyTarget = onPayEarly && !thisMonthIds.has(bill.id) ? earlyPaymentTarget(bill, today) : undefined;
                const earlyButton = onPayEarly && earlyTarget
                  ? <EarlyPaymentButton target={earlyTarget} disabled={busy} onPay={() => onPayEarly(bill.id)} />
                  : null;
                return (
                  <div
                    key={bill.id}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0 py-2 border-b border-border/5 last:border-b-0"
                  >
                    <div className="flex items-center gap-6 min-w-0 flex-1">
                      <span className="shrink-0 w-16 text-muted-foreground font-mono text-xs">
                        {dueDateText}
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 min-w-0">
                          {bill.emoji && <span className="shrink-0 text-sm">{bill.emoji}</span>}
                          <span className="flex items-baseline gap-1 min-w-0">
                            <span className="font-semibold text-xs text-foreground truncate">
                              {bill.name}
                            </span>
                            {bill.provider && (
                              <span className="text-xs text-muted-foreground font-normal truncate max-w-[50%]">· {bill.provider}</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground lowercase font-normal shrink-0">
                            {bill.frequency}
                          </span>
                        </div>
                        {bill.lastPaidDate && <p className="text-xs text-muted-foreground">Last paid (confirmed): {bill.lastPaidDate}</p>}
                        {paymentEvidence?.has(bill.id) && (
                          <p className="text-xs text-muted-foreground">
                            Last seen in records: {paymentEvidence.get(bill.id)!.date} · {formatGBP(paymentEvidence.get(bill.id)!.amount)}
                          </p>
                        )}
                        {earlyButton && <div className="sm:hidden">{earlyButton}</div>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0 justify-between sm:justify-end sm:ml-auto">
                      <div className="flex items-center gap-1 card-actions transition-opacity mr-2">
                        <button
                          disabled={busy}
                          onClick={() => onEditRecurring(bill)}
                          className="text-muted-foreground hover:text-foreground p-1 transition-colors"
                          title="Edit"
                        >
                          <Edit2 className="h-3 w-3" />
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => onDeleteRecurring(bill.id)}
                          className="text-destructive hover:text-destructive p-1 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>

                      <span className={cn("min-w-0 px-2 rounded-sm text-xs leading-5 font-mono uppercase border border-border/30 bg-muted/20 text-muted-foreground flex items-center gap-1")}>
                        {bill.emoji && <span>{bill.emoji}</span>}
                        <span className="truncate">{bill.tag || bill.category || 'BILL'}</span>
                      </span>

                      <span className="font-mono font-bold text-xs text-foreground w-20 text-right">
                        {formatGBP(bill.amount)}
                      </span>

                      {earlyButton && <div className="hidden sm:block">{earlyButton}</div>}

                      <div className="w-5" />
                    </div>
                  </div>
                );
              })}

              {futureBills.length === 0 && (
                <p className="text-xs text-muted-foreground italic py-6 text-center">No future bills scheduled.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
