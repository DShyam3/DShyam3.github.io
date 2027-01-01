import { FileText } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { AlreadySaved } from '@/collections/components/AlreadySaved';
import { parseLinkUrl } from '@/collections/link-icons';
import { uploadPhoto } from '@/lib/storage';
import { fetchArticle } from './article-metadata';
import { ArticleReading } from './ArticleReading';
import { SaveFromAnywhere } from './SaveFromAnywhere';
import { articleSubtitle, readingFormErrors, STATUSES } from './reading';
import { NameLink } from '@/collections/components/NameLink';
import type { CollectionConfig, CollectionRow } from '@/collections/types';

export interface ArticleRow extends CollectionRow {
  title: string;
  author: string | null;
  link: string | null;
  image_url: string | null;
  notes: string | null;
  category: string;
  status: 'unread' | 'reading' | 'finished';
  /** Null for one finished before days were kept. Means nothing unless finished. */
  finished_on: string | null;
  starred: boolean;
  created_at: string;
}

const CATEGORIES = [
  { key: 'articles', label: 'Articles' },
  { key: 'publications', label: 'Publications' },
];

const labelFor = (key: string) => CATEGORIES.find((c) => c.key === key)?.label ?? key;

const STATUS_ORDER = STATUSES.map((status) => status.key);

export const articlesCollection: CollectionConfig<ArticleRow> = {
  table: 'articles',
  columns: 'id, title, author, category, link, image_url, notes, status, finished_on, starred, created_at',
  path: '/articles',
  title: 'Articles',
  subtitle: 'My reads',
  noun: { singular: 'Article', plural: 'Articles' },

  searchFields: ['title', 'author', 'notes'],

  facets: [
    { key: 'category', field: 'category', options: CATEGORIES },
    {
      key: 'status',
      field: 'status',
      label: 'Reading',
      // Finished ones wait behind the filter; a search still finds them.
      options: [{ key: 'open', label: 'Not finished' }, ...STATUSES],
      defaultValue: 'open',
      heldBack: 'finished',
      ignoredWhileSearching: true,
      match: (article, option) => (option === 'open' ? article.status !== 'finished' : article.status === option),
    },
    { key: 'starred', field: 'starred', options: [{ key: 'true', label: 'Starred' }] },
  ],

  // One order, so no sort control: unread, reading, finished, each newest first.
  sortOptions: [
    { key: 'unread', label: 'Unread first', compare: (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) },
  ],

  card: {
    variant: 'media',
    // Article hero images are landscape.
    aspect: '16 / 9',
    fallbackIcon: FileText,
    title: (article) => article.title,
    subtitle: articleSubtitle,
    image: (article) => article.image_url ?? undefined,
    href: (article) => article.link ?? undefined,
    badge: (article) => labelFor(article.category),
  },

  // Image fields take a pasted URL or an upload; uploads go to the photos
  // bucket, which avoids depending on a third-party URL staying alive.
  uploadFile: uploadPhoto,

  // The status moves from the opened article, so editing in an old tab must not put an earlier one back.
  savesChangesOnly: true,

  // The link comes first: pasting it fills in the fields below.
  fields: [
    {
      name: 'link',
      label: 'Link',
      type: 'url',
      below: (values, item) => (
        <>
          <AlreadySaved config={articlesCollection} address={values.link ?? ''} editing={item?.id}
            describe={(article) => ({ url: article.link, name: article.title })} />
          {!item && !values.link && <SaveFromAnywhere />}
        </>
      ),
    },
    { name: 'title', label: 'Title', type: 'text', required: true },
    { name: 'author', label: 'Author', type: 'text' },
    { name: 'category', label: 'Type', type: 'select', defaultValue: 'articles' },
    { name: 'status', label: 'Reading', type: 'select', defaultValue: 'unread', options: STATUSES },
    { name: 'finished_on', label: 'Finished', type: 'date', shownWhen: ({ status }) => status === 'finished' },
    { name: 'image_url', label: 'Image URL', type: 'image' },
    { name: 'notes', label: 'What I liked about it', type: 'textarea' },
  ],

  fillFrom: {
    field: 'link',
    fill: (value) => {
      const parsed = parseLinkUrl(value);
      const readable = parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:');
      return readable ? fetchArticle(parsed.href) : Promise.resolve(null);
    },
    hint: 'Pasting a link fills in the empty fields.',
    pending: 'Reading the page…',
    filled: 'Filled in from the page.',
    nothing: 'The page gives no title.',
    failed: "Couldn't read that page. Fill it in yourself.",
  },

  validate: (values) => readingFormErrors(values),

  detailSubtitle: (article) => {
    const { id, status, author } = article;
    const state = status !== 'finished' && STATUSES.find((one) => one.key === status)?.label;
    return articleSubtitle(article) && (
      <>
        {state && <NameLink config={articlesCollection} id={id} from="status" value={status}>{state}</NameLink>}
        {state && author && ' · '}
        {author && <>by <NameLink config={articlesCollection} id={id} from="author" value={author} /></>}
      </>
    );
  },
  detailBadge: (article) => (
    <NameLink config={articlesCollection} id={article.id} from="category" value={article.category}>{labelFor(article.category)}</NameLink>
  ),

  renderDetail: (article, onUpdate) => (
    <>
      <ArticleReading article={article} onUpdate={onUpdate} />
      {article.notes && (
        <DetailSection label="Notes">
          <p className="whitespace-pre-wrap">{article.notes}</p>
        </DetailSection>
      )}
    </>
  ),
};
