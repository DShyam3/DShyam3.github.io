import { User } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { uploadPhoto } from '@/lib/storage';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface InspirationRow extends CollectionRow {
  name: string;
  image_url: string | null;
  link: string | null;
  description: string | null;
  category: string;
  why_i_like: string | null;
  created_at: string;
}

const CATEGORIES = [
  { key: 'entrepreneurs', label: 'Entrepreneurs' },
  { key: 'thinkers', label: 'Thinkers' },
  { key: 'creators', label: 'Creators' },
  { key: 'artists-painters', label: 'Artists / Painters' },
  { key: 'photographers', label: 'Photographers' },
];

const labelFor = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key;

export const inspirationsCollection: CollectionConfig<InspirationRow> = {
  table: 'inspirations',
  columns: 'id, name, category, image_url, link, why_i_like, description, created_at',
  path: '/inspiration',
  title: 'Inspiration',
  subtitle: 'My inspirations',
  noun: { singular: 'Person', plural: 'People' },

  searchFields: ['name', 'description'],

  facets: [{ key: 'category', field: 'category', options: CATEGORIES }],

  card: {
    variant: 'media',
    imageFit: 'contain',
    // Portraits, square.
    aspect: '1 / 1',
    fallbackIcon: User,
    title: (person) => person.name,
    subtitle: (person) => labelFor(person.category),
    image: (person) => person.image_url ?? undefined,
    href: (person) => person.link ?? undefined,
    excerpt: (person) => person.why_i_like ?? undefined,
    badge: (person) => labelFor(person.category),
  },

  // Image fields take a pasted URL or an upload; uploads go to the photos
  // bucket, which avoids depending on a third-party URL staying alive.
  uploadFile: uploadPhoto,

  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'category', label: 'Category', type: 'select', defaultValue: 'creators' },
    { name: 'image_url', label: 'Image URL', type: 'image' },
    { name: 'link', label: 'Link', type: 'url' },
    { name: 'why_i_like', label: 'Why I like them', type: 'textarea' },
    { name: 'description', label: 'Notes', type: 'textarea' },
  ],

  renderDetail: (person) => (
    <>
      {person.why_i_like && (
        <DetailSection label="What I Take From Them">
          <p className="whitespace-pre-wrap">{person.why_i_like}</p>
        </DetailSection>
      )}
      {person.description && (
        <DetailSection label="Notes">
          <p className="whitespace-pre-wrap">{person.description}</p>
        </DetailSection>
      )}
    </>
  ),
};
