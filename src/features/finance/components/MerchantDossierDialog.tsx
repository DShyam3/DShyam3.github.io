import { useMemo } from 'react';
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PillCardContent } from '@/components/ui/pill-card';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
import { buildMerchantDossier } from '@/lib/finance/tx-fixes';
import { resolveMerchant } from '@/lib/finance/merchant';
import { MerchantAvatar } from './MerchantAvatar';
import { useMerchantLogos } from '../useMerchantLogos';
import { formatGBP } from '../utils/calculations';
import { formatDate } from '@/lib/format-date';
import type { BankAccount, MockTransaction } from '../finance-types';

interface MerchantDossierDialogProps {
  merchantName: string | null;
  onOpenChange: (open: boolean) => void;
  transactions: MockTransaction[];
  bankAccounts: BankAccount[];
}

export function MerchantDossierDialog({
  merchantName,
  onOpenChange,
  transactions,
  bankAccounts,
}: MerchantDossierDialogProps) {
  const merchantLogos = useMerchantLogos();

  const dossier = useMemo(
    () => (merchantName ? buildMerchantDossier(transactions, merchantName) : null),
    [merchantName, transactions],
  );

  const accountNameById = useMemo(
    () => new Map(bankAccounts.map(a => [a.id, a.name])),
    [bankAccounts],
  );

  return (
    <Dialog open={Boolean(merchantName)} onOpenChange={onOpenChange}>
      <PillCardContent className="sm:max-w-2xl">
        {dossier && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3">
                <MerchantAvatar
                  merchant={dossier.canonicalName}
                  fallbackName={dossier.canonicalName}
                  isIncome={false}
                  cachedLogo={merchantLogos.get(resolveMerchant(dossier.canonicalName).slug)}
                />
                <div className="min-w-0">
                  <DialogTitle className="truncate">
                    {dossier.canonicalName}
                  </DialogTitle>
                  <DialogDescription>
                    {dossier.firstDate && dossier.lastDate
                      ? `${formatDate(dossier.firstDate)} – ${formatDate(dossier.lastDate)} · ${dossier.visitCount} ${dossier.visitCount === 1 ? 'visit' : 'visits'}`
                      : 'No spending visits recorded'}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-well p-3">
                <div className="text-xs text-muted-foreground">Net spend</div>
                <div className="text-sm font-bold tabular-nums text-foreground">
                  {formatGBP(dossier.netSpend)}
                </div>
              </div>
              <div className="rounded-xl bg-well p-3">
                <div className="text-xs text-muted-foreground">Visits</div>
                <div className="text-sm font-bold tabular-nums text-foreground">
                  {dossier.visitCount}
                </div>
              </div>
              <div className="rounded-xl bg-well p-3">
                <div className="text-xs text-muted-foreground">Avg basket</div>
                <div className="text-sm font-bold tabular-nums text-foreground">
                  {formatGBP(dossier.averageBasket)}
                </div>
              </div>
              <div className="rounded-xl bg-well p-3">
                <div className="text-xs text-muted-foreground">Refunds</div>
                <div className="text-sm font-bold tabular-nums text-positive">
                  {formatGBP(dossier.totalRefunds)}
                </div>
              </div>
            </div>

            {dossier.monthlySeries.length > 1 && (
              <div className="rounded-xl bg-well p-4 space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground">
                  Monthly spend
                </h4>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dossier.monthlySeries.slice(-24)}>
                      <XAxis dataKey="month" tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} minTickGap={28} />
                      <YAxis tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} tickLine={false} axisLine={false} width={48} tickFormatter={v => `£${v}`} />
                      <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
                      <Bar dataKey="spend" radius={[4, 4, 0, 0]}>
                        {dossier.monthlySeries.slice(-24).map((m, i, all) => <Cell key={m.month} fill="hsl(var(--primary))" fillOpacity={i === all.length - 1 ? 1 : 0.3} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-muted-foreground">
                All transactions ({dossier.transactions.length})
              </h4>
              <div className="divide-y divide-border rounded-xl bg-well">
                {dossier.transactions.slice(0, 50).map(tx => {
                  const accountName = accountNameById.get(tx.bankAccountId || tx.accountId || '') ?? '';
                  return (
                    <div key={tx.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-foreground truncate">{tx.name}</div>
                        <div className="text-muted-foreground truncate">
                          {formatDate(tx.date)}
                          {accountName ? ` · ${accountName}` : ''}
                          {tx.category ? ` · ${tx.category}` : ''}
                        </div>
                      </div>
                      <span className={tx.amount < 0 ? 'text-positive tabular-nums shrink-0' : 'text-foreground tabular-nums shrink-0'}>
                        {tx.amount < 0 ? `+${formatGBP(Math.abs(tx.amount))}` : formatGBP(tx.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </PillCardContent>
    </Dialog>
  );
}
