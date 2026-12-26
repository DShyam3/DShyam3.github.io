import type { CollectionConfig } from '@/collections/types';
import { CERTAINTY, type BeliefRow } from './belief';
import { BeliefBook } from './BeliefBook';
import { LookAgain } from './LookAgain';
import { OwnedBelief } from './OwnedBelief';
import { ViewSwitch } from './ViewSwitch';

const UNSAID = 'unsaid';

/**
 * The owner's page, drawn as a commonplace book. Visitors get `PublicBeliefs`,
 * so this stays `adminOnly`: its search words stay out of the address
 * (`useCollection`) and its rows out of the site-wide search (`searchRecords`).
 */
export const beliefsCollection: CollectionConfig<BeliefRow> = {
  table: 'beliefs',
  columns: 'id, quote, author, why, certainty, created_at, worded_at, reviewed_at, is_public, retired_at',
  path: '/beliefs',
  adminOnly: true,
  title: 'Beliefs',
  subtitle: 'My principles',
  noun: { singular: 'Belief', plural: 'Beliefs' },

  searchFields: ['quote', 'why', 'author'],
  facets: [
    {
      key: 'status',
      field: 'retired_at',
      label: 'Show',
      includeAll: false,
      defaultValue: 'held',
      options: [
        { key: 'held', label: 'Believed' },
        { key: 'public', label: 'Public' },
        { key: 'past', label: 'No longer' },
      ],
      match: (belief, option) => (option === 'public' ? belief.is_public : (option === 'past') === Boolean(belief.retired_at)),
    },
  ],

  card: {
    variant: 'text',
    title: (belief) => belief.quote,
  },

  savesChangesOnly: true,
  fields: [
    { name: 'quote', label: 'Belief', type: 'textarea', required: true, rows: 3 },
    // Never read back: the database files it with the version it replaced.
    { name: 'change_note', label: 'What changed it', type: 'textarea', rows: 2, editOnly: true, placeholder: 'What made you change your mind?' },
    { name: 'why', label: 'Why you believe it', type: 'textarea', rows: 3 },
    { name: 'certainty', label: 'How sure you are', type: 'select', defaultValue: UNSAID, emptyOption: UNSAID, options: [{ key: UNSAID, label: 'Not said yet' }, ...CERTAINTY] },
    { name: 'author', label: 'Source / Author', type: 'text' },
  ],

  // The database refuses a note with nothing to file it with.
  validate: (values, belief) =>
    belief && values.change_note?.trim() && values.quote.trim() === belief.quote.trim() &&
    values.why.trim() === (belief.why ?? '').trim() && values.certainty === (belief.certainty ?? UNSAID)
      ? { change_note: 'Change the belief, why or how sure as well' }
      : null,

  summary: () => (
    <>
      <LookAgain config={beliefsCollection} />
      <ViewSwitch />
    </>
  ),

  // Null leaves loading and an empty search to the shared ones.
  customView: ({ items, allItems, loading, updateItem, removeItem }) =>
    !loading && !allItems.length ? (
      <p className="py-20 text-center font-serif text-lg text-muted-foreground">Add your first belief</p>
    ) : loading || !items.length ? null : (
      <BeliefBook>
        {items.map((belief) => (
          <OwnedBelief key={belief.id} belief={belief} config={beliefsCollection} onUpdate={updateItem} onRemove={removeItem} />
        ))}
      </BeliefBook>
    ),
};
