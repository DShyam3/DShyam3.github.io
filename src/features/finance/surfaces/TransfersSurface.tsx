/**
 * Money moved between the people you track (docs/finance/HISTORY.md 7.13).
 *
 * Sending £300 to a profile you also track has not left the household, so
 * counting it as spending on one side and income on the other overstates both.
 * Recording it here says "these are the same movement", and the cash-flow
 * figures skip whichever ledger entries are linked to it.
 */

import { toISODate } from '@/lib/finance/dates';
import { useMemo, useState } from 'react';
import { ArrowRight, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { formatGBP } from '@/features/finance/utils/calculations';
import { transferBalance } from '@/lib/finance';
import { useFinanceData } from '../FinanceDataContext';
import { CARD, FIGURE } from '../next/ui';
import { cn } from '@/lib/utils';
import { ProfileAvatar } from '../components/ProfileAvatar';

export default function TransfersSurface() {
  const { profiles, profileId, transfers, saveTransfer, deleteTransfer } = useFinanceData();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const others = profiles.filter(p => p.id !== profileId);
  const today = toISODate(new Date());

  const [toProfile, setToProfile] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');

  const balance = useMemo(
    () => transferBalance(transfers, profileId ?? ''),
    [transfers, profileId],
  );

  const nameOf = (id: string) => profiles.find(p => p.id === id)?.name ?? 'Unknown';

  const canSubmit = toProfile !== '' && Number(amount) > 0 && date !== '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !profileId) return;
    await saveTransfer({
      fromProfileId: profileId,
      toProfileId: toProfile,
      amount: Number(amount),
      date,
      note: note.trim() || undefined,
    });
    setAmount('');
    setNote('');
  };

  // Only one profile exists, so there is nobody to move money to. Saying that
  // is more useful than an empty form that cannot be submitted.
  if (others.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a second profile to use transfers.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className={cn(CARD, 'flex flex-col gap-1 p-4 sm:p-6')}>
        <p className="text-sm text-muted-foreground">Net position</p>
        <p className={cn(FIGURE, 'text-3xl')}>
          {balance.net >= 0 ? '+' : ''}{formatGBP(balance.net)}
        </p>
        <p className="text-xs text-muted-foreground">
          {formatGBP(balance.sent)} sent · {formatGBP(balance.received)} received
        </p>
      </div>

      <form onSubmit={submit} className={cn(CARD, 'flex flex-wrap items-end gap-4 p-4 sm:p-6')}>
        <div className="space-y-1">
          <Label htmlFor="tr-to" className="text-xs text-muted-foreground">To</Label>
          <Select value={toProfile} onValueChange={setToProfile}>
            <SelectTrigger id="tr-to" className="!min-h-11 w-44">
              <SelectValue placeholder="Choose a profile" />
            </SelectTrigger>
            <SelectContent>
              {others.map(p => (
                <SelectItem key={p.id} value={p.id} className="text-sm">
                  <span className="flex items-center gap-2">
                    <ProfileAvatar profile={p} />
                    {p.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="tr-amount" className="text-xs text-muted-foreground">Amount</Label>
          <Input
            id="tr-amount"
            inputMode="decimal"
            placeholder="300"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className="h-11 w-28 tabular-nums"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="tr-date" className="text-xs text-muted-foreground">Date</Label>
          <Input
            id="tr-date"
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="h-11 w-40"
          />
        </div>
        <div className="space-y-1 min-w-40 flex-1">
          <Label htmlFor="tr-note" className="text-xs text-muted-foreground">Note</Label>
          <Input
            id="tr-note"
            placeholder="What it was for"
            value={note}
            onChange={e => setNote(e.target.value)}
            className="h-11"
          />
        </div>
        <Button type="submit" disabled={!canSubmit}>Record</Button>
      </form>

      {transfers.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">No transfers recorded.</p>
      ) : (
        <ul className={cn(CARD, 'divide-y divide-border px-4 py-2 sm:px-6')}>
          {transfers.map(t => {
            const outgoing = t.fromProfileId === profileId;
            return (
              <li key={t.id} className="flex items-center gap-4 py-3">
                <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-foreground">
                  {nameOf(t.fromProfileId)}
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
                  {nameOf(t.toProfileId)}
                  {t.note ? <span className="truncate text-muted-foreground">· {t.note}</span> : null}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{t.date}</span>
                <span className="shrink-0 text-sm font-bold tabular-nums">
                  {outgoing ? '−' : '+'}{formatGBP(t.amount)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                  aria-label={`Delete transfer to ${nameOf(t.toProfileId)}`}
                  onClick={() =>
                    askDelete({
                      title: 'Delete transfer',
                      description: 'Removes this transfer record; the transactions stay.',
                      onConfirm: () => deleteTransfer(t.id),
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {deleteDialog}
    </div>
  );
}
