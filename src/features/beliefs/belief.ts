import type { CollectionRow } from '@/collections/types';

export interface BeliefRow extends CollectionRow {
  quote: string;
  author: string | null;
  why: string | null;
  certainty: string | null;
  created_at: string;
  /** Null for one saved before earlier wordings were kept. */
  worded_at: string | null;
  reviewed_at: string | null;
  is_public: boolean;
  /** When the owner stopped believing it. */
  retired_at: string | null;
}

export const CERTAINTY = [
  { key: 'exploring', label: 'Exploring' },
  { key: 'working', label: 'Working' },
  { key: 'firm', label: 'Firm' },
];

export const certaintyLabel = (key: string | null) => CERTAINTY.find((option) => option.key === key)?.label;

/** Quote marks only for words that are somebody else's. */
export const asWritten = ({ quote, author }: { quote: string; author: string | null }) => (author ? `“${quote}”` : quote);

/** The one way a belief is given up: never left public. It counts as an answer to "Look again". */
export const givenUp = () => ({ retired_at: new Date().toISOString(), is_public: false, reviewed_at: new Date().toISOString() });
