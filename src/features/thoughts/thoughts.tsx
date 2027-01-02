import { MoneyHubCard } from './MoneyHubCard';
import { YearInHoursCard } from './YearInHoursCard';
import { PenLine } from '@/components/ui/icons';
import { uploadPhoto } from '@/lib/storage';
import type { CollectionConfig, CollectionRow } from '@/collections/types';
import { formatDayMonth } from '@/lib/format-date';
import { RESERVED, londonToday, pieceState, slugOf, thoughtAddress } from './piece';

export interface ThoughtRow extends CollectionRow {
  slug: string;
  title: string;
  excerpt: string | null;
  body: string | null;
  image_url: string | null;
  category: string;
  /** The day it opens to visitors; null for a draft. */
  published_on: string | null;
  created_at: string;
}

/**
 * Longer-form writing, sitting next to Beliefs. A belief is one line; a
 * thought is a piece with a body you open and read.
 */
const CATEGORIES = [
  { key: 'essay', label: 'Essays' },
  { key: 'note', label: 'Notes' },
  { key: 'reflection', label: 'Reflections' },
];

/** What its card and its page say of a piece visitors cannot read yet. */
export const stateLabel = (publishedOn: string | null): string | undefined => {
  const state = pieceState(publishedOn, londonToday());
  return state === 'draft' ? 'Draft' : state === 'scheduled' ? `Opens ${formatDayMonth(publishedOn, { withYear: true })}` : undefined;
};

const HINT = 'text-xs text-muted-foreground';
const slugFrom = (typed: string, title = '') => slugOf(typed || title);

export const thoughtsCollection: CollectionConfig<ThoughtRow> = {
  table: 'thoughts',
  columns: 'id, slug, title, category, excerpt, body, image_url, published_on, created_at',
  // Drafts have no day, and the database puts those first.
  sortColumn: 'published_on',
  path: '/thoughts',
  title: 'Thoughts',
  subtitle: 'Things on my mind',
  noun: { singular: 'Thought', plural: 'Thoughts' },

  searchFields: ['title', 'excerpt', 'body'],

  facets: [{ key: 'category', field: 'category', options: CATEGORIES }],

  page: thoughtAddress,

  card: {
    variant: 'media',
    // Wider than tall, like an article hero rather than a portrait.
    aspect: '16 / 9',
    fallbackIcon: PenLine,
    title: (thought) => thought.title,
    // The one line under the title; the category is what the filter above says.
    subtitle: (thought) => thought.excerpt ?? undefined,
    image: (thought) => thought.image_url ?? undefined,
    badge: (thought) => stateLabel(thought.published_on),
  },

  uploadFile: uploadPhoto,

  // Thoughts that are something to use rather than something to read.
  pinnedCards: () => (
    <>
      <YearInHoursCard key="year-in-hours" />
      <MoneyHubCard key="money-hub" />
    </>
  ),

  fields: [
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'category', label: 'Type', type: 'select', defaultValue: 'essay' },
    {
      name: 'excerpt',
      label: 'Excerpt',
      type: 'textarea',
      rows: 2,
      placeholder: 'The line that appears on the card',
    },
    {
      name: 'body',
      label: 'Body',
      type: 'textarea',
      rows: 12,
      below: () => <p className={HINT}>## Heading, **bold**, *italic*, [words](https://address), - list, 1. list, &gt; quote, `code`</p>,
    },
    {
      name: 'published_on',
      label: 'Published on',
      type: 'date',
      below: ({ published_on }) => (
        <p className={HINT}>
          {!published_on ? 'Empty keeps it a draft that only you can read.'
            : pieceState(published_on, londonToday()) ? 'Only you can read it until that day.' : 'Anyone can read it. Once taken back, its title and summary can still show in shared links until the next release.'}
        </p>
      ),
    },
    { name: 'image_url', label: 'Header image', type: 'image' },
    {
      name: 'slug',
      label: 'Address',
      type: 'text',
      advanced: true,
      placeholder: 'Made from the title',
      clean: (value, { title }) => slugFrom(value, title),
      below: ({ slug, title }, thought) => {
        const next = slugFrom(slug, title);
        return (
          <p className={HINT}>
            {next && <span className="break-all">{thoughtAddress({ slug: next })}. </span>}
            {thought && next !== thought.slug && !pieceState(thought.published_on, londonToday()) && 'Links to the old address will stop working.'}
          </p>
        );
      },
    },
  ],

  validate: ({ slug = '', title = '' }) => {
    const next = slugFrom(slug.trim(), title);
    if (!next) return { slug: 'Enter an address with letters or numbers' };
    return RESERVED.includes(next) ? { slug: 'That address is another page. Choose a different one' } : null;
  },
};
