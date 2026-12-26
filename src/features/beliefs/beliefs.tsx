import type { CollectionConfig } from '@/collections/types';
import { CERTAINTY, certaintyLabel, type BeliefRow } from './belief';
import { BeliefDetail } from './BeliefDetail';
import { LookAgain } from './LookAgain';

/**
 * No image and no categories: the quote is the whole card. Private, so its
 * search words stay out of the address (`useCollection`) and its rows out of
 * the site-wide search (`searchRecords`).
 */
export const beliefsCollection: CollectionConfig<BeliefRow> = {
  table: 'beliefs',
  columns: 'id, quote, author, why, certainty, created_at, worded_at, reviewed_at',
  path: '/beliefs',
  adminOnly: true,
  title: 'Beliefs',
  subtitle: 'My principles',
  noun: { singular: 'Belief', plural: 'Beliefs' },

  searchFields: ['quote', 'why', 'author'],
  facets: [],

  card: {
    variant: 'text',
    title: (belief) => belief.quote,
    subtitle: (belief) => belief.author ?? undefined,
    badge: (belief) => certaintyLabel(belief.certainty),
  },

  savesChangesOnly: true,
  fields: [
    { name: 'quote', label: 'Belief', type: 'textarea', required: true, rows: 3 },
    // Never read back: the database files it with the wording it replaced.
    { name: 'change_note', label: 'What changed it', type: 'textarea', rows: 2, editOnly: true, placeholder: 'If you reword it: what made you?' },
    { name: 'why', label: 'Why you believe it', type: 'textarea', rows: 3 },
    { name: 'certainty', label: 'How sure you are', type: 'select', defaultValue: 'unsaid', emptyOption: 'unsaid', options: [{ key: 'unsaid', label: 'Not said yet' }, ...CERTAINTY] },
    { name: 'author', label: 'Source / Author', type: 'text' },
  ],

  // Without a new wording there is no earlier one to file the note with.
  validate: (values, belief) =>
    belief && values.change_note?.trim() && values.quote.trim() === belief.quote.trim()
      ? { change_note: 'Reword the belief above as well, or leave this empty' }
      : null,

  summary: () => <LookAgain config={beliefsCollection} />,

  renderDetail: (belief) => <BeliefDetail belief={belief} />,
};
