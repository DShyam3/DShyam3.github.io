import { createContext, useContext } from 'react';
import type { PaidFields, RecurringCandidate } from '@/lib/finance/recurring-detection';
import type { MockTransaction, RecurringBill } from '../../finance-types';
import type { Links, ThingKey } from './things';

/** Saves that live on the Finance page, because more than one section uses them. */
export interface LinkActions {
  /** The new list, or what to do to the one there now, for a save that waited for something first. Answers whether it was saved, sooner with `now`. */
  updateTransactions: (next: MockTransaction[] | ((now: MockTransaction[]) => MockTransaction[]), how?: { now: boolean }) => Promise<boolean>;
  toggleRecurringPaid: (id: string, before?: PaidFields) => void;
  editBill: (bill: RecurringBill) => void;
  /** Saves a found repeat as a bill, or as not one, which is never asked again. */
  answerRepeat: (candidate: RecurringCandidate, isBill: boolean) => Promise<void>;
  addBill: () => void;
  /** Opens Add for a payment made on that day. */
  addPayment: (day: string) => void;
  /** A bill is being saved, and a second save would be refused. */
  billsBusy: boolean;
}

export interface ThingsValue extends LinkActions {
  /** Opens a thing's card, over the page or over the card already open, or `instead` of that one. */
  openThing: (key: ThingKey, instead?: boolean) => void;
  /** Built on first use after the data changes: call it only while drawing something that needs it. */
  links: () => Links;
}

export const ThingsContext = createContext<ThingsValue | null>(null);

export function useThings(): ThingsValue {
  const value = useContext(ThingsContext);
  if (!value) throw new Error('useThings needs LinksProvider');
  return value;
}
