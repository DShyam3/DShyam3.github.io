import { cn } from '@/lib/utils';
import { UK_RULES_NOW, type UkTaxRules } from '@/lib/finance/uk-tax-years';
import { formatWholeGBP } from '../../utils/calculations';
import { getPlanName } from '../../finance-defaults';
import type { FinanceSettings } from '../../finance-types';
import { incomeTaxRows, loanRows, niRows, percentRate } from './tax-rates-model';
import { Label } from '../ui';

/** One tax year's rates, read from the engine. Nothing here is editable: the rules are the law's, not a setting. */
export function RateTables({ region, loan, rules = UK_RULES_NOW, className }: {
  region: FinanceSettings['ukRegion'];
  loan: FinanceSettings['studentLoanPlan'];
  rules?: UkTaxRules;
  className?: string;
}) {
  const upTo = (r: { upTo: number | null }) => (r.upTo === null ? 'above' : `to ${formatWholeGBP(r.upTo)}`);
  const sections: { title: string; rows: { key: string; label: string; note: string; rate: number }[] }[] = [
    { title: 'Income tax', rows: incomeTaxRows(region === 'scotland' ? 'scotland' : 'rUK', rules).map(r => ({ ...r, note: upTo(r) })) },
    { title: 'National Insurance', rows: niRows(rules).map(r => ({ ...r, note: upTo(r) })) },
    {
      title: 'Student loan',
      rows: loanRows(rules).map(r => ({
        key: r.plan,
        label: `${getPlanName(r.plan)}${r.plan === loan ? ' · yours' : ''}`,
        note: `over ${formatWholeGBP(r.over)}`,
        rate: r.rate,
      })),
    },
  ];
  return (
    // Published thresholds, not the owner's figures, so the hidden-figures mask leaves them clear.
    <div data-reveal-figures="true" className={cn('flex flex-col gap-4', className)}>
      {sections.map(s => (
        <section key={s.title} aria-label={s.title} className="flex min-w-0 flex-col">
          <Label>{s.title}</Label>
          <table className="mt-1 w-full text-sm tabular-nums">
            <tbody>
              {s.rows.map(r => (
                <tr key={r.key} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal">{r.label}</th>
                  <td className="py-2 pl-3 text-right text-muted-foreground">{r.note}</td>
                  <td className="w-16 py-2 pl-3 text-right font-bold">{percentRate(r.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
