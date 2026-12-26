import { Fragment } from 'react';
import { ArrowDownAZ, Clock, Package } from 'lucide-react';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { uploadPhoto } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { EdcToolbarButton, EdcShowcase } from '@/features/inventory/edc/EdcShowcase';
import { isInEdc } from '@/features/inventory/edc/categories';
import { priceOf } from '@/lib/price';
import { safeHref } from '@/lib/safe-url';
import { formatDate } from '@/lib/format-date';
import { priceLeftIn, TRAILING_PRICE, withoutPrices } from './private-details';
import type { InventoryRow } from './types';
import type { CollectionConfig } from '@/collections/types';

/**
 * Inventory always shows exactly one category -- there is no "everything"
 * view -- so the facet opts out of the All option and starts on EDC. The one
 * exception: a palette pick of a row in a category not listed here sets the
 * facet to All, or the row could not be shown (collections/facets.ts).
 */
const CATEGORIES = [
  { key: 'edc', label: 'EDC' },
  { key: 'tech', label: 'Tech' },
  { key: 'homelab', label: 'HomeLab' },
  { key: 'wardrobe', label: 'Wardrobe' },
  { key: 'kitchen', label: 'Kitchen' },
  { key: 'home-decor', label: 'Home Decor' },
  { key: 'hygiene', label: 'Hygiene' },
  { key: 'sports-gear', label: 'Sports Gear' },
];

/** Display order for the subcategory sections shown under Wardrobe. */
const WARDROBE_SUBCATEGORIES = [
  { key: 'accessories', label: 'Accessories' },
  { key: 'bags', label: 'Bags & Luggage' },
  { key: 'sunglasses', label: 'Sunglasses' },
  { key: 'watches', label: 'Watches' },
  { key: 'perfumes-colognes', label: 'Perfumes / Colognes' },
  { key: 'shoes', label: 'Shoes' },
  { key: 'jewellery', label: 'Jewellery' },
  { key: 'cold-weather', label: 'Cold Weather' },
  { key: 'hoodies', label: 'Hoodies' },
  { key: 'sweaters', label: 'Sweaters' },
  { key: 'jackets', label: 'Jackets' },
  { key: 'shirts', label: 'Shirts' },
  { key: 't-shirts', label: 'T-Shirts' },
  { key: 'trousers', label: 'Trousers' },
  { key: 'jeans', label: 'Jeans' },
  { key: 'joggers', label: 'Joggers' },
  { key: 'shorts', label: 'Shorts' },
  { key: 'socks', label: 'Socks' },
  { key: 'vests', label: 'Vests' },
  { key: 'sports', label: 'Sports' },
  { key: 'suits', label: 'Suits' },
  { key: 'suit-accessories', label: 'Suit Accessories' },
];

const HOMELAB_SUBCATEGORIES = [
  { key: 'compute', label: 'Compute' },
  { key: 'networking', label: 'Networking' },
  { key: 'general-homelab', label: 'General HomeLab' },
];

const SUBCATEGORIES: Record<string, { key: string; label: string }[]> = {
  wardrobe: WARDROBE_SUBCATEGORIES,
  homelab: HOMELAB_SUBCATEGORIES,
};

/**
 * A spec line is written as "Label: value", one per line, and the values that
 * came out of a build list carry two extras worth pulling apart rather than
 * printing raw: a markdown link around the part name, and a trailing "(£372.00)".
 *
 *   - GPU: [MSI GeForce RTX 5080](https://...) (£1179.90)
 *
 * Left as text that reads as a wall of URLs. Split into label, linked value and
 * price, it reads as a parts table.
 */
interface SpecSegment {
  text: string;
  href?: string;
}

interface SpecLine {
  label: string | null;
  value: SpecSegment[];
  price: string | null;
}

/** Markdown link: [text](url). */
const MARKDOWN_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * Only treat text before a colon as a label when it looks like one: short, and
 * free of the brackets and slashes that mean the colon belongs to a URL.
 */
const splitLabel = (line: string): [string | null, string] => {
  const colon = line.indexOf(':');
  if (colon <= 0) return [null, line];
  const label = line.slice(0, colon);
  if (label.length > 28 || /[[\](/]/.test(label)) return [null, line];
  return [label.trim(), line.slice(colon + 1).trim()];
};

const linkify = (value: string): SpecSegment[] => {
  const segments: SpecSegment[] = [];
  let cursor = 0;
  for (const match of value.matchAll(MARKDOWN_LINK)) {
    const start = match.index ?? 0;
    if (start > cursor) segments.push({ text: value.slice(cursor, start) });
    segments.push({ text: match[1], href: safeHref(match[2]) });
    cursor = start + match[0].length;
  }
  if (cursor < value.length) segments.push({ text: value.slice(cursor) });
  return segments.length > 0 ? segments : [{ text: value }];
};

const parseSpecs = (specs: string): SpecLine[] =>
  specs
    .split('\n')
    .map((line) => line.trim().replace(/^[-*•]\s+/, ''))
    .filter(Boolean)
    .map((line) => {
      const priceMatch = line.match(TRAILING_PRICE);
      const price = priceMatch ? priceMatch[1].replace(/\s+/, '') : null;
      const rest = priceMatch ? line.slice(0, priceMatch.index) : line;
      const [label, value] = splitLabel(rest);
      return { label, value: linkify(value), price };
    });

/**
 * Descriptions predate the specs column, and some of them -- the build lists --
 * were already written in this shape. Render those as a table too rather than
 * as a paragraph of markdown source; a real paragraph stays a paragraph.
 */
const looksLikeSpecs = (text: string) => {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return false;
  return lines.every((line) => /^[-*•]\s+/.test(line) || splitLabel(line)[0] !== null);
};

const formatPrice = (value: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

/**
 * A build list is a list of receipts, so it is worth adding up. The item's own
 * price is what the whole thing cost; this is that same number arrived at from
 * the parts, which is the check you actually want when you edit one of them.
 */
const specsTotal = (lines: SpecLine[]) => {
  const priced = lines.filter((line) => line.price);
  if (priced.length < 1) return null;
  const symbol = priced[0].price!.slice(0, 1);
  const sum = priced.reduce(
    (total, line) => total + Number(line.price!.slice(1).replace(/,/g, '')),
    0,
  );
  if (!Number.isFinite(sum)) return null;
  return `${symbol}${sum.toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

/** What the sum under a parts table is: a total only when every line has a price. */
export const specsTotalLabel = (lines: Pick<SpecLine, 'price'>[]) =>
  lines.some((line) => line.price) && lines.some((line) => !line.price) ? 'Priced parts only' : 'Total';

const SpecTable = ({
  lines,
  fallbackPrice,
}: {
  lines: SpecLine[];
  fallbackPrice?: number | null;
}) => {
  const totalFromSpecs = specsTotal(lines);
  const hasFallbackPrice = fallbackPrice != null && Number(fallbackPrice) > 0;
  const total =
    totalFromSpecs ??
    (hasFallbackPrice ? formatPrice(Number(fallbackPrice)) : null);

  // A column of prices is shown whenever individual lines carry prices (a build list
  // or priced components). When the price comes solely from the item's overall price,
  // the table stays two columns with the Total anchored at the bottom.
  const priceColumn = totalFromSpecs !== null;

  const value = (line: SpecLine) =>
    line.value.map((segment, index) =>
      segment.href ? (
        <a
          key={index}
          href={segment.href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-dotted underline-offset-2 hover:text-primary transition-colors"
        >
          {segment.text}
        </a>
      ) : (
        <Fragment key={index}>{segment.text}</Fragment>
      ),
    );

  return (
    <dl
      className={cn(
        'grid gap-x-4 gap-y-2',
        priceColumn ? 'grid-cols-[auto_1fr_auto]' : 'grid-cols-[auto_1fr]',
      )}
    >
      {lines.map((line, index) => (
        <Fragment key={index}>
          <dt
            className={cn(
              'text-muted-foreground whitespace-nowrap',
              line.label === null && 'sr-only',
            )}
          >
            {line.label ?? `Line ${index + 1}`}
          </dt>
          <dd
            className={cn('min-w-0', line.label === null && 'col-start-1 col-span-2')}
          >
            {value(line)}
            {!priceColumn && line.price && (
              <span className="text-muted-foreground tabular-nums"> · {line.price}</span>
            )}
          </dd>
          {priceColumn && (
            <dd className="text-muted-foreground tabular-nums text-right whitespace-nowrap">
              {line.price ?? '\u00a0'}
            </dd>
          )}
        </Fragment>
      ))}
      {total && (
        <>
          <dt
            className={cn(
              'mt-2 pt-2 border-t border-border/60 text-muted-foreground',
              priceColumn ? 'col-span-2' : 'col-span-1',
            )}
          >
            {specsTotalLabel(lines)}
          </dt>
          <dd className="mt-2 pt-2 border-t border-border/60 tabular-nums text-right whitespace-nowrap font-medium">
            {total}
          </dd>
        </>
      )}
    </dl>
  );
};

/** Everything owned, whatever category, search or filter is on screen. */
export const ownedValue = (all: InventoryRow[]) =>
  all.reduce((sum, item) => (item.is_wishlist ? sum : sum + Number(item.price ?? 0)), 0);

/** What the owner noted about an item, for its details. Its price alone is on the card already. */
const privateLines = (item: InventoryRow): [string, string][] => {
  const noted = ([
    ['Bought', [item.purchased_on && formatDate(item.purchased_on), item.bought_from].filter(Boolean).join(' · ')],
    ['Warranty ends', item.warranty_ends_on ? formatDate(item.warranty_ends_on) : ''],
    ['Notes', item.notes ?? ''],
  ] as [string, string][]).filter(([, value]) => value);
  return noted.length && item.price != null ? [['Price', formatPrice(Number(item.price))], ...noted] : noted;
};

export const inventoryCollection: CollectionConfig<InventoryRow> = {
  table: 'inventory_items',
  columns: 'id, name, brand, category, subcategory, image, link, is_new, is_wishlist, description, specs, created_at, is_edc, edc_slot, edc_order',
  path: '/inventory',
  title: 'Inventory',
  subtitle: 'Things I own',
  noun: { singular: 'Item', plural: 'Items' },

  searchFields: ['name', 'brand'],

  facets: [
    {
      key: 'category',
      field: 'category',
      options: CATEGORIES,
      includeAll: false,
      defaultValue: 'edc',
      // Each category is its own set of things, so picking one starts from
      // Owned rather than inheriting whatever the last category was showing.
      resetsOthers: true,
      match: (item, value) => {
        if (value === 'edc') return isInEdc(item);
        return item.category === value;
      },
    },
    {
      // is_wishlist is a boolean column; facet values are compared as strings.
      // The old page split owned and wishlist into two stacked sections, which
      // meant scrolling past everything owned to reach the wishlist.
      key: 'owned',
      label: 'Ownership',
      field: 'is_wishlist',
      hiddenWhen: (filters) => filters.category === 'edc',
      options: [
        { key: 'false', label: 'Owned' },
        { key: 'true', label: 'Wishlist' },
      ],
      // The page is called "things I own", so it opens on what is owned and
      // keeps All as the last stop rather than the first.
      allLast: true,
      defaultValue: 'false',
    },
  ],

  groupBy: {
    field: 'subcategory',
    // Only wardrobe and homelab have subcategories worth sectioning.
    groupsFor: (filters) => SUBCATEGORIES[filters.category],
  },

  sortOptions: [
    {
      key: 'alphabetical',
      label: 'A-Z',
      icon: ArrowDownAZ,
      compare: (a, b) => a.name.localeCompare(b.name),
      // Wardrobe and homelab are grouped by subcategory, so a global sort
      // would fight the section order.
      hiddenWhen: (filters) => Boolean(SUBCATEGORIES[filters.category]),
    },
    {
      key: 'recent',
      label: 'Recent',
      icon: Clock,
      compare: (a, b) => b.created_at.localeCompare(a.created_at),
      hiddenWhen: (filters) => Boolean(SUBCATEGORIES[filters.category]),
    },
  ],

  summary: (_items, isAdmin, all) => {
    if (!isAdmin) return null;
    const total = ownedValue(all);
    return (
      // Dot matrix, like the item count beside the collection title, so the
      // figures the toolbar reports share one face.
      <div className="flex flex-col items-end leading-tight">
        <DotMatrixText
          text="Total Value"
          size="xs"
          wrap={false}
          className="text-muted-foreground"
        />
        <DotMatrixText text={formatPrice(total)} size="xs" wrap={false} />
      </div>
    );
  },

  card: {
    variant: 'media',
    imageFit: 'contain',
    // Product shots, square.
    aspect: '1 / 1',
    fallbackIcon: Package,
    // Most items need no dialog: a picture, a name, a brand and a price, with
    // the title linking straight to where you'd buy it. The exceptions are the
    // homelab boxes, where the specs and the notes are the whole point -- those
    // open, the rest stay flat.
    openable: (item) => Boolean(item.specs || item.description || privateLines(item).length),
    title: (item) => item.name,
    subtitle: (item) => {
      const origin =
        item.category === 'wardrobe' && item.subcategory
          ? `Wardrobe · ${item.subcategory}`
          : item.category.toUpperCase();
      if (item.brand) {
        return `${item.brand} (${origin})`;
      }
      return origin;
    },
    image: (item) => item.image ?? undefined,
    // Product shots come on white: the copy shown is cut out to sit on the
    // theme, and a shot the shop has taken down is replaced from the item's
    // own product page.
    cleanImage: {
      want: 'product',
      page: (item) => item.link ?? undefined,
      field: 'image',
    },
    href: (item) => item.link ?? undefined,
    meta: (item) =>
      item.price != null && Number(item.price) > 0
        ? formatPrice(Number(item.price))
        : undefined,
    // Wishlist items are things not owned yet, so they sit back until hovered.
    dimmed: (item) => Boolean(item.is_wishlist),
    badge: (item) => {
      if (item.is_wishlist) return 'Wishlist';
      if (isInEdc(item)) return 'EDC';
      return undefined;
    },
  },

  // Image fields take a pasted URL or an upload; uploads go to the photos
  // bucket, which avoids depending on a third-party URL staying alive.
  uploadFile: uploadPhoto,

  advancedLabel: 'Only you see these · optional',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    { name: 'brand', label: 'Brand', type: 'text' },
    {
      name: 'category',
      label: 'Category',
      type: 'select',
      // EDC is a view of flagged items, not a place to keep one: an item filed
      // under it with the flag off would show nowhere.
      options: CATEGORIES.filter((category) => category.key !== 'edc'),
      defaultValue: 'tech',
    },
    {
      name: 'subcategory',
      label: 'Subcategory (wardrobe and homelab only)',
      type: 'select',
      options: [...WARDROBE_SUBCATEGORIES, ...HOMELAB_SUBCATEGORIES],
      // One left over from another category is dropped when the item is saved.
      clean: (value, values) =>
        SUBCATEGORIES[values.category]?.some((option) => option.key === value) ? value : '',
    },
    // Options come from the Ownership facet: Owned, Wishlist.
    { name: 'is_wishlist', label: 'Ownership', type: 'select', defaultValue: 'false' },
    {
      name: 'is_edc',
      label: 'Include in Everyday Carry (EDC)',
      type: 'select',
      options: [
        { key: 'false', label: 'No' },
        { key: 'true', label: 'Yes (Included in EDC)' },
      ],
      defaultValue: 'false',
    },
    { name: 'image', label: 'Image URL', type: 'image' },
    { name: 'link', label: 'Link', type: 'url' },
    { name: 'description', label: 'Description', type: 'textarea' },
    {
      name: 'specs',
      label: 'Specs',
      type: 'textarea',
      rows: 6,
      placeholder: 'One per line, e.g.\nCPU: Ryzen 9 5950X\nRAM: 128GB DDR4 (£90)\nStorage: 2x 4TB NVMe',
    },
    {
      name: 'price',
      label: 'Price',
      type: 'number',
      advanced: true,
      placeholder: '0.00',
      clean: (value) => String(priceOf(value) ?? ''),
    },
    { name: 'purchased_on', label: 'Date bought', type: 'date', advanced: true },
    { name: 'bought_from', label: 'Where bought', type: 'text', advanced: true },
    { name: 'warranty_ends_on', label: 'Warranty ends', type: 'date', advanced: true },
    { name: 'notes', label: 'Private notes', type: 'textarea', advanced: true },
  ],

  validate: (values) => {
    const errors: Record<string, string> = {};
    // The table's check constraint holds the same line.
    if (values.is_edc === 'true' && values.is_wishlist === 'true') {
      errors.is_edc = 'Wishlist items cannot be in your EDC';
    }
    // A lone "£" reads as blank, and would clear the stored price.
    if (values.price?.trim() && priceOf(values.price) == null) {
      errors.price = 'Enter a price in pounds, such as 1,299.00';
    }
    // Everyone can read these two, so a price in one has to be where it can be taken out.
    for (const field of ['specs', 'description']) {
      const left = priceLeftIn(values[field] ?? '');
      if (left) errors[field] = `Everyone can read this. To keep ${left} private, put it in brackets at the end of its line, or in Private notes`;
    }
    return Object.keys(errors).length ? errors : null;
  },

  customToolbarActions: ({ allItems, filters, isAdmin, updateItem }) => {
    if (filters.category === 'edc') {
      if (!isAdmin) return null;
      return (
        <EdcToolbarButton
          allItems={allItems as InventoryRow[]}
          updateItem={updateItem as (id: string, updates: Partial<InventoryRow>) => Promise<void>}
        />
      );
    }
    return undefined;
  },

  customView: ({ items, allItems, filters, isAdmin, loading }) => {
    if (filters.category === 'edc') {
      return (
        <EdcShowcase
          items={items as InventoryRow[]}
          allItems={allItems as InventoryRow[]}
          config={inventoryCollection}
          isAdmin={isAdmin}
          loading={loading}
        />
      );
    }
    return null;
  },

  renderDetail: (item) => {
    // The public rows hold no line prices; taken out again here for a copy from before that.
    const shown = (text: string | null) => (item.forOwner ? text : text && withoutPrices(text)) ?? '';
    const specs = parseSpecs(shown(item.specs));
    const description = shown(item.description);
    const own = privateLines(item);
    return (
      <>
        {specs.length > 0 && (
          <DetailSection label="Specs">
            <SpecTable lines={specs} fallbackPrice={item.price} />
          </DetailSection>
        )}
        {description && (
          <DetailSection label="Notes">
            {looksLikeSpecs(description) ? (
              <SpecTable lines={parseSpecs(description)} fallbackPrice={item.price} />
            ) : (
              <p className="whitespace-pre-wrap">{description}</p>
            )}
          </DetailSection>
        )}
        {own.length > 0 && (
          <DetailSection label="Only you see this">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {own.map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-muted-foreground whitespace-nowrap">{label}</dt>
                  <dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
                </Fragment>
              ))}
            </dl>
          </DetailSection>
        )}
      </>
    );
  },
};
