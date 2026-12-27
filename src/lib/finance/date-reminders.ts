/**
 * Stored dates that are a week or less away: a rate ending, a membership renewing, a card's yearly fee.
 * Derived from rows and today's date, never stored. Card offers and savings rates have no stored end date.
 */

import { rateInForce } from './debt';
import { epochDay, isoOfEpochDay } from './dates';
import { membershipDate } from './membership-date';
import type { BankAccount, Debt, Membership } from './types';

/** Days of notice. The day itself counts; the day after does not. */
export const REMIND_DAYS = 7;

export type DateReminder = {
  /** Holds the date, so putting one off does not put off next year's. */
  key: string;
  id: string;
  name: string;
  /** YYYY-MM-DD: the renewal or fee day, or the last day of the old rate. */
  on: string;
  /** 0 is today. */
  days: number;
} & (
  | { kind: 'rate'; rate: number; then: number; owed: number }
  /** A fee of 0 is a free membership, which runs out rather than renews. */
  | { kind: 'renewal'; fee: number }
  | { kind: 'card_fee'; fee: number }
);

export interface DateReminderInput {
  memberships: readonly Pick<Membership, 'id' | 'name' | 'status' | 'annualFee' | 'renewsOn'>[];
  accounts: readonly Pick<BankAccount, 'id' | 'name' | 'type' | 'annualFee' | 'openedOn' | 'closedOn'>[];
  debts: readonly Pick<Debt, 'id' | 'name' | 'type' | 'repaymentType' | 'balance' | 'interestRate' | 'ratePeriods' | 'startDate'>[];
}

/** A membership's status is free text; these words say it is over. */
const OVER = /^(cancelled|canceled|closed|archived|expired)$/i;

/** Soonest first; on one day, rates before fees and renewals, then by name. `today` is the local `YYYY-MM-DD`. */
export const dateReminders = ({ memberships, accounts, debts }: DateReminderInput, today: string): DateReminder[] => {
  const now = epochDay(today);
  if (now === undefined) return [];
  const found: DateReminder[] = [];
  const near = (on: string) => {
    const days = epochDay(on)! - now;
    return days >= 0 && days <= REMIND_DAYS ? { on, days } : null;
  };

  for (const debt of debts) {
    // A student loan's rate moves by rule, and no deal is ending.
    if (debt.type === 'student' || debt.repaymentType === 'income_contingent' || !(debt.balance > 0)) continue;
    const periods = debt.ratePeriods ?? [];
    for (const from of new Set(periods.map(p => p.effectiveFrom))) {
      const day = epochDay(from);
      if (day === undefined || (debt.startDate && from <= debt.startDate)) continue;
      const when = near(isoOfEpochDay(day - 1));
      if (!when) continue;
      const rate = rateInForce(periods, debt.interestRate, when.on);
      const then = rateInForce(periods, debt.interestRate, from);
      if (rate !== then) found.push({ kind: 'rate', key: `date:rate:${debt.id}:${when.on}`, id: debt.id, name: debt.name, ...when, rate, then, owed: debt.balance });
    }
  }

  for (const m of memberships) {
    if (OVER.test(m.status?.trim() ?? '')) continue;
    const fee = m.annualFee > 0 ? m.annualFee : 0;
    const date = membershipDate(m.renewsOn, fee > 0, today);
    const when = date && near(date.on);
    if (when) found.push({ kind: 'renewal', key: `date:renewal:${m.id}:${when.on}`, id: m.id, name: m.name, ...when, fee });
  }

  for (const card of accounts) {
    if (card.type !== 'credit' || card.closedOn || !(card.annualFee > 0) || !card.openedOn) continue;
    // No fee date is stored: it is taken to fall each year on the day the card was opened.
    const date = membershipDate(card.openedOn, true, today);
    const when = date && date.on > card.openedOn ? near(date.on) : null;
    if (when) found.push({ kind: 'card_fee', key: `date:card_fee:${card.id}:${when.on}`, id: card.id, name: card.name, ...when, fee: card.annualFee });
  }

  const rank = { rate: 0, card_fee: 1, renewal: 2 };
  return found.sort((a, b) => a.days - b.days || rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
};
