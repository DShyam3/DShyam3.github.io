import { useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Bar, BarChart, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from 'recharts';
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
      <DialogContent className="sm:rounded-xl border border-border/40 bg-card max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4">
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
                  <DialogTitle className="text-base font-semibold truncate">
                    {dossier.canonicalName}
                  </DialogTitle>
                  <DialogDescription className="text-xs font-mono text-muted-foreground">
                    {dossier.firstDate && dossier.lastDate
                      ? `${formatDate(dossier.firstDate)} – ${formatDate(dossier.lastDate)} · ${dossier.visitCount} ${dossier.visitCount === 1 ? 'visit' : 'visits'}`
                      : 'No spending visits recorded'}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-border/40 bg-background/40 p-3">
                <div className="text-xs text-muted-foreground font-mono">Net spend</div>
                <div className="text-sm font-bold font-mono tabular-nums text-foreground">
                  {formatGBP(dossier.netSpend)}
                </div>
              </div>
              <div className="rounded-lg border border-border/40 bg-background/40 p-3">
                <div className="text-xs text-muted-foreground font-mono">Visits</div>
                <div className="text-sm font-bold font-mono tabular-nums text-foreground">
                  {dossier.visitCount}
                </div>
              </div>
              <div className="rounded-lg border border-border/40 bg-background/40 p-3">
                <div className="text-xs text-muted-foreground font-mono">Avg basket</div>
                <div className="text-sm font-bold font-mono tabular-nums text-foreground">
                  {formatGBP(dossier.averageBasket)}
                </div>
              </div>
              <div className="rounded-lg border border-border/40 bg-background/40 p-3">
                <div className="text-xs text-muted-foreground font-mono">Refunds</div>
                <div className="text-sm font-bold font-mono tabular-nums text-positive">
                  {formatGBP(dossier.totalRefunds)}
                </div>
              </div>
            </div>

            {dossier.monthlySeries.length > 1 && (
              <div className="rounded-lg border border-border/40 bg-background/40 p-4 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider font-mono text-muted-foreground">
                  Monthly spend
                </h4>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dossier.monthlySeries.slice(-24)}>
                      <XAxis dataKey="month" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={48} tickFormatter={v => `£${v}`} />
                      <RechartsTooltip formatter={(v: number) => formatGBP(v)} />
                      <Bar dataKey="spend" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider font-mono text-muted-foreground">
                All transactions ({dossier.transactions.length})
              </h4>
              <div className="divide-y divide-border/20 rounded-lg border border-border/40 bg-background/40">
                {dossier.transactions.slice(0, 50).map(tx => {
                  const accountName = accountNameById.get(tx.bankAccountId || tx.accountId || '') ?? '';
                  return (
                    <div key={tx.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs font-mono">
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
      </DialogContent>
    </Dialog>
  );
}
