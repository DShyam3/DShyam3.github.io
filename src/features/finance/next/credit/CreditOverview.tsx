import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { bankOf } from '@/lib/finance/bank-groups';
import { addPounds } from '@/lib/finance/budget-plan';
import { ageWords, creditHealth, type SignTone } from '@/lib/finance/credit-health';
import { toISODate } from '@/lib/finance/dates';
import { cn } from '@/lib/utils';
import { BankLogo } from '../../components/BankLogo';
import type { BankAccount } from '../../finance-types';
import { useFinanceData } from '../../FinanceDataContext';
import { trueLayerConnectionQuery } from '../../useTrueLayer';
import { poundsOf } from '../../utils/calculations';
import { linksByBank, plural, pounds } from '../accounts/accounts-model';
import { FeedSign } from '../accounts/BankList';
import { useSaveAccounts } from '../accounts/useSaveAccounts';
import { useThings } from '../links/context';
import { ShareBar, ThingName } from '../links/pieces';
import { keyOf } from '../links/things';
import { CARD, FIGURE, ROW } from '../ui';

const SIGN: Record<SignTone, { icon: typeof CircleAlert; tone: string; said: string }> = {
  bad: { icon: CircleAlert, tone: 'text-destructive', said: 'Problem:' },
  watch: { icon: CircleAlert, tone: 'text-chart-4', said: 'Watch:' },
  good: { icon: CircleCheck, tone: 'text-positive', said: 'Good:' },
};

/** Limits in use, what counts for and against, and each card. */
export function CreditOverview() {
  const { bankAccounts, mockTransactions, creditScores, unloaded } = useFinanceData();
  const { isAdmin } = useAuth();
  // The query alone, not useTrueLayer: its listeners would re-read the connections a second time.
  const { data: status = null } = useQuery({ ...trueLayerConnectionQuery, enabled: isAdmin });
  const { openThing } = useThings();
  const { saveAccounts, savingAccount } = useSaveAccounts();
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  // A link from Today lands here, under the rest of the page.
  useEffect(() => { if (hash === '#your-credit') section.current?.scrollIntoView({ block: 'start' }); }, [hash]);

  const firstPayment = useMemo(() => {
    const first = new Map<string, string>();
    for (const tx of mockTransactions) {
      const id = tx.bankAccountId || tx.accountId;
      const date = tx.date.slice(0, 10);
      if (id && !(first.get(id)! <= date)) first.set(id, date);
    }
    return first;
  }, [mockTransactions]);
  const { use, missing, left, fullest, age, opened, estimate, signs } = creditHealth({
    accounts: bankAccounts, firstPayment, scores: creditScores, today: toISODate(new Date()),
  });

  const cards = bankAccounts.filter(a => !a.closedOn && a.type === 'credit');
  if (unloaded.includes('bank_accounts') || (cards.length === 0 && !estimate)) return null;

  const links = linksByBank(status?.connections ?? [], Date.now());
  const byId = new Map(cards.map(a => [a.id, a]));
  const rows = [...(use?.cards ?? []).map(c => ({ account: byId.get(c.id)!, use: c })), ...missing.map(account => ({ account, use: null }))];

  const said = new Set(signs.map(s => s.key));
  /** Name, value, and the account it is about. */
  const facts: [string, string | false | null, string?][] = [
    ['Average age', !said.has('age') && age && `${age.atLeast ? 'at least ' : ''}${ageWords(age.months)}`],
    ['Oldest', age && `${age.oldest.name}, ${ageWords(age.oldest.months)}`, age?.oldest.id],
    ['Opened in the last year', !said.has('new') && opened > 0 && String(opened)],
    ['Fullest card', fullest && !said.has(`card:${fullest.id}`) && `${fullest.name}, ${fullest.percent}%`, fullest?.id],
  ];

  const saveLimit = async (id: string, creditLimit: number) => {
    await saveAccounts(bankAccounts.map(a => (a.id === id ? { ...a, creditLimit } : a)));
    // The form goes once there is a limit, and focus would go with it.
    requestAnimationFrame(() => document.getElementById(`credit-card-${id}`)?.focus());
  };

  return (
    <section ref={section} aria-labelledby="your-credit" className={cn(CARD, 'min-w-0 p-4 [container-type:inline-size] sm:p-6')}>
      <div className="flex min-w-0 flex-col gap-4">
        <h3 id="your-credit" tabIndex={-1} className="text-base font-semibold outline-none">Your credit</h3>
        {estimate && (
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className={cn(FIGURE, 'text-2xl')}>{estimate.word}</span>
            <span className="text-xs text-muted-foreground">our estimate from {estimate.bureaus.length === 1 ? estimate.bureaus[0] : `${estimate.bureaus.length} scores`}</span>
          </p>
        )}

        {use && (
          <div className="flex flex-col gap-2">
            <p className="flex flex-wrap justify-between gap-x-3 text-sm tabular-nums">
              <span>Limit used: <span className="whitespace-nowrap">{pounds(use.owed)} of {pounds(use.limit)}</span></span>
              <b>{use.percent}%</b>
            </p>
            <ShareBar value={use.owed} of={use.limit} over={use.owed > use.limit} />
            <p className="text-xs tabular-nums text-muted-foreground">{use.owed > use.limit ? `${pounds(addPounds(use.owed, -use.limit))} over` : `${pounds(left)} left to use`}</p>
          </div>
        )}

        {signs.length > 0 && (
          <ul className="flex flex-col gap-2 text-sm">
            {signs.map(({ key, tone, text }) => {
              const { icon: Icon, tone: colour, said: word } = SIGN[tone];
              return (
                <li key={key} className="flex min-w-0 items-start gap-2">
                  <Icon aria-hidden="true" className={cn('h-5 w-4 shrink-0', colour)} />
                  <span className="min-w-0 [overflow-wrap:anywhere]"><span className="sr-only">{word} </span>{text}</span>
                </li>
              );
            })}
          </ul>
        )}

        {missing.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {plural(missing.length, 'card')} {missing.length === 1 ? 'has no limit yet, so it is not counted.' : 'have no limit yet, so they are not counted.'}
          </p>
        )}
        {rows.length > 0 && (
          <ul>
            {rows.map(({ account, use }) => {
              const face = (
                <>
                  <BankLogo name={account.issuer || account.name} className="size-10" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{account.name}</span>
                    <FeedSign account={account} link={links.get(bankOf(account.issuer || account.name).key)} known={status !== null} />
                  </span>
                </>
              );
              const open = () => openThing(keyOf('account', account.id));
              return (
                <li key={account.id} className="border-t border-border first:border-t-0">
                  {use ? (
                    <button type="button" id={`credit-card-${account.id}`} onClick={open} className={cn(ROW, 'flex-wrap gap-y-2')}>
                      {face}
                      <span className="flex shrink-0 flex-col items-end text-sm tabular-nums">
                        <b>{use.percent}%</b>
                        <span className="whitespace-nowrap text-xs text-muted-foreground">{pounds(use.owed)} of {pounds(use.limit)}</span>
                      </span>
                      <span className="basis-full"><ShareBar value={use.owed} of={use.limit} over={use.owed > use.limit} thin /></span>
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={open} className={ROW}>{face}</button>
                      <LimitForm account={account} busy={savingAccount} onSave={limit => { void saveLimit(account.id, limit); }} />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {facts.some(([, value]) => value) && (
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-x-4 gap-y-4 text-sm">
            {facts.map(([name, value, account]) => value && (
              <div key={name} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{name}</dt>
                <dd className="tabular-nums [overflow-wrap:anywhere]">{account ? <ThingName thing={keyOf('account', account)} className="underline decoration-border">{value}</ThingName> : value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-xs text-muted-foreground">Missed payments, searches and the electoral roll are only on your reports.</p>
      </div>
    </section>
  );
}

/** A card's limit, asked on its row. Nothing is focused by itself, which would open a phone's keyboard. */
function LimitForm({ account, busy, onSave }: { account: BankAccount; busy: boolean; onSave: (limit: number) => void }) {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const limit = poundsOf(text);
    if (limit === null || limit <= 0) return setWrong(true);
    onSave(limit);
  };
  const error = `limit-error-${account.id}`;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2 pb-3">
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-2 text-xs text-muted-foreground">
          <span>Limit (£)<span className="sr-only"> for {account.name}</span></span>
          <Input
            inputMode="decimal"
            value={text}
            aria-invalid={wrong}
            aria-describedby={wrong ? error : undefined}
            onChange={event => { setText(event.target.value); setWrong(false); }}
            className="text-foreground"
          />
        </label>
        <Button type="submit" variant="secondary" className="min-h-11 shrink-0 aria-disabled:opacity-50" aria-disabled={busy}>
          Save<span className="sr-only"> the limit for {account.name}</span>
        </Button>
      </div>
      {wrong && <p id={error} role="alert" className="text-xs text-destructive">Enter an amount above £0, such as 1,500.</p>}
    </form>
  );
}
