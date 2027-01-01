import { MoneyHubCard } from './MoneyHubCard';
import { YearInHoursCard } from './YearInHoursCard';
import { PenLine } from '@/components/ui/icons';
import { NameLink } from '@/collections/components/NameLink';
import { Button } from '@/components/ui/button';
import { byPublication, publication } from '@/lib/published';
import { ThoughtArticle } from './ThoughtArticle';
import { uploadPhoto } from '@/lib/storage';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface ThoughtRow extends CollectionRow {
  title: string;
  excerpt: string | null;
  body: string | null;
  image_url: string | null;
  category: string;
  created_at: string;
  slug: string;
  /** Null is a draft. */
  published_at: string | null;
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

const STATE_BADGES = { draft: 'Draft', later: 'Scheduled', published: undefined };

export const thoughtsCollection: CollectionConfig<ThoughtRow> = {
  table: 'thoughts',
  columns: 'id, title, category, excerpt, body, image_url, created_at, slug, published_at',
  path: '/thoughts',
  title: 'Thoughts',
  subtitle: 'Things on my mind',
  noun: { singular: 'Thought', plural: 'Thoughts' },

  searchFields: ['title', 'excerpt', 'body'],

  facets: [{ key: 'category', field: 'category', options: CATEGORIES }],

  // One order, so no sort control.
  sortOptions: [{ key: 'published', label: 'Newest first', compare: byPublication }],

  card: {
    variant: 'media',
    // Wider than tall, like an article hero rather than a portrait.
    aspect: '16 / 9',
    fallbackIcon: PenLine,
    title: (thought) => thought.title,
    // The one line under the title; the category is what the filter above says.
    subtitle: (thought) => thought.excerpt ?? undefined,
    image: (thought) => thought.image_url ?? undefined,
    badge: (thought) => STATE_BADGES[publication(thought.published_at)],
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
    { name: 'body', label: 'Body', type: 'textarea', rows: 12 },
    { name: 'image_url', label: 'Header image', type: 'image' },
  ],

  page: {
    body: (thought, onUpdate) => (
      <ThoughtArticle
        thought={thought}
        onUpdate={onUpdate}
        category={
          <NameLink config={thoughtsCollection} id={thought.id} from="category" value={thought.category}>
            {CATEGORIES.find((category) => category.key === thought.category)?.label ?? thought.category}
          </NameLink>
        }
      />
    ),
    ownerActions: (thought, onUpdate) => thought.published_at && (
      <Button
        variant="ghost"
        size="sm"
        className="min-h-11 text-muted-foreground hover:text-foreground"
        // The save reports its own failure.
        onClick={() => void onUpdate({ published_at: null }).catch(() => {})}
      >
        Make it a draft again
      </Button>
    ),
  },
};
