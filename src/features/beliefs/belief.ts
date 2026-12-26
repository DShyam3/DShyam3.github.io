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
}

export const CERTAINTY = [
  { key: 'exploring', label: 'Exploring' },
  { key: 'working', label: 'Working' },
  { key: 'firm', label: 'Firm' },
];

export const certaintyLabel = (key: string | null) => CERTAINTY.find((option) => option.key === key)?.label;
