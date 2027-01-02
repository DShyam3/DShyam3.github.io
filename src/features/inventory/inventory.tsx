import { Fragment } from 'react';
import { ArrowDownAZ, Clock, Package } from '@/components/ui/icons';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { uploadPhoto } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { EdcActions, EdcShowcase } from '@/features/inventory/edc/EdcShowcase';
import { isInEdc } from '@/features/inventory/edc/categories';
import { priceOf } from '@/lib/price';
import { safeHref } from '@/lib/safe-url';
import { formatDate } from '@/lib/format-date';
import { costPerMonth } from './cost-per-month';
import { costPerUse } from './cost-per-use';
import { GONE_REASONS } from './gone';
import { GoneStatus, PrivateFacts } from './ItemHistory';
import { KitsOf } from './edc/Kits';
import { priceLeftIn, TRAILING_PRICE, withoutPrices } from './private-details';
import { fetchProduct } from './product-link';
import type { InventoryRow } from './types';
import { daysLeft, daysUntil, isEnding } from './warranty';
import { WarrantyStatus } from './WarrantyStatus';
import { NameLink } from '@/collections/components/NameLink';
import type { CollectionConfig } from '@/collections/types';

/**
 * Inventory shows one category at a time -- only a search covers them all --
 * so the facet opts out of the All option and starts on EDC.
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
 * printing raw: a markdown link around the part name, and a trailing "(£100.00)".
 *
 *   - GPU: [Example card](https://...) (£100.00)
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
  lines.some((line) => !line.price) ? 'Priced parts only' : 'Total';

const SpecTable = ({ lines }: { lines: SpecLine[] }) => {
  const total = specsTotal(lines);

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
        total ? 'grid-cols-[auto_1fr_auto]' : 'grid-cols-[auto_1fr]',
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
          </dd>
          {total && (
            <dd className="text-muted-foreground tabular-nums text-right whitespace-nowrap">
              {line.price ?? '\u00a0'}
            </dd>
          )}
        </Fragment>
      ))}
      {total && (
        <>
          <dt className="col-span-2 mt-2 pt-2 border-t border-border/60 text-muted-foreground">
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
  all.reduce((sum, item) => (item.is_wishlist || item.gone_on ? sum : sum + Number(item.price ?? 0)), 0);

const warrantyLine = (day: string | null | undefined): [string, string] => {
  if (!day) return ['Warranty ends', ''];
  const days = daysUntil(day, new Date());
  if (days < 0) return ['Warranty ended', formatDate(day)];
  return ['Warranty ends', [formatDate(day), isEnding(days) && daysLeft(days)].filter(Boolean).join(' · ')];
};

const costLine = (item: InventoryRow): [string, string] => {
  const owned = costPerMonth(item, new Date());
  return ['Cost so far', owned && owned.months > 1 ? `${formatPrice(owned.cost)} a month · ${owned.months} months` : ''];
};

const usesLine = (item: InventoryRow, uses = 0): [string, string] => {
  const each = costPerUse(item.price, uses);
  const times = uses ? `${uses} ${uses === 1 ? 'time' : 'times'}` : '';
  return ['Used', [times, each != null && `${formatPrice(each)} a use`].filter(Boolean).join(' · ')];
};

/** What the owner noted about an item, for its details. */
const privateLines = (item: InventoryRow, uses?: number): [string, string][] =>
  ([
    ['Price', item.price != null ? formatPrice(Number(item.price)) : ''],
    ['Bought', [item.purchased_on && formatDate(item.purchased_on), item.bought_from].filter(Boolean).join(' · ')],
    costLine(item),
    usesLine(item, uses),
    warrantyLine(item.warranty_ends_on),
    ['Notes', item.notes ?? ''],
  ] as [string, string][]).filter(([, value]) => value);

/** Where an item is filed, in words: "Wardrobe · Shoes". */
const filedUnder = (item: InventoryRow) => ({
  category: CATEGORIES.find((category) => category.key === item.category)?.label,
  subcategory: SUBCATEGORIES[item.category]?.find((option) => option.key === item.subcategory)?.label,
});

/** The form's word for no reason, as nothing has gone. */
const STILL_HERE = 'none';
const goneReason = (values: Record<string, string>) => Boolean(values.gone_reason) && values.gone_reason !== STILL_HERE;

export const inventoryCollection: CollectionConfig<InventoryRow> = {
  table: 'inventory_items',
  columns: 'id, name, brand, category, subcategory, image, link, is_new, is_wishlist, description, specs, created_at, is_edc, edc_slot, edc_order, gone_on, gone_reason',
  path: '/inventory',
  title: 'Inventory',
  subtitle: 'Things I own',
  noun: { singular: 'Item', plural: 'Items' },

  // Nothing private belongs here.
  searchFields: ['name', 'brand'],

  // Every item, not the filtered ones. Warranty dates are on the rows for the owner only.
  summary: (_shown, isAdmin, all) => (isAdmin ? <WarrantyStatus items={all} /> : null),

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
      ignoredWhileSearching: true,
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
      ignoredWhileSearching: true,
      hiddenWhen: (filters) => filters.category === 'edc',
      options: [
        { key: 'false', label: 'Owned' },
        { key: 'true', label: 'Wishlist' },
        { key: 'gone', label: 'Gone' },
      ],
      match: (item, value) =>
        value === 'gone' ? Boolean(item.gone_on) : !item.gone_on && Boolean(item.is_wishlist) === (value === 'true'),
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

  footer: (all, isAdmin) => {
    if (!isAdmin) return null;
    const total = ownedValue(all);
    return (
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border py-4 text-sm">
        <span className="text-muted-foreground">Everything owned</span>
        <span className="font-medium tabular-nums">{formatPrice(total)}</span>
      </p>
    );
  },

  presentation: 'catalogue',
  card: {
    variant: 'media',
    imageFit: 'contain',
    // Product shots, square.
    aspect: '1 / 1',
    fallbackIcon: Package,
    title: (item) => item.name,
    subtitle: (item) => item.brand ?? undefined,
    searchSubtitle: (item) =>
      [item.brand, CATEGORIES.find((category) => category.key === item.category)?.label].filter(Boolean).join(' · '),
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
    // Things not owned, yet or any longer, sit back until hovered.
    dimmed: (item) => Boolean(item.is_wishlist || item.gone_on),
    badge: (item) => {
      if (item.gone_reason) return GONE_REASONS[item.gone_reason];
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
    { name: 'link', label: 'Link', type: 'url' },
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
    // Not the facet's options: an item is marked gone with its day and reason, below.
    {
      name: 'is_wishlist',
      label: 'Ownership',
      type: 'select',
      options: [
        { key: 'false', label: 'Owned' },
        { key: 'true', label: 'Wishlist' },
      ],
      defaultValue: 'false',
    },
    { name: 'gone_on', label: 'Gone on', type: 'date', shownWhen: (values) => Boolean(values.gone_on || goneReason(values)) },
    {
      name: 'gone_reason',
      label: 'Why it went',
      type: 'select',
      emptyOption: STILL_HERE,
      options: [{ key: STILL_HERE, label: 'I still have it' }, ...Object.entries(GONE_REASONS).map(([key, label]) => ({ key, label }))],
      shownWhen: (values) => Boolean(values.gone_on || goneReason(values)),
    },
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

  fillFrom: {
    field: 'link',
    fill: fetchProduct,
    hint: "Pasting a product's link fills in the name and picture.",
    pending: 'Reading the page…',
    filled: 'Filled in from the page. Check it before saving.',
    nothing: 'The page gives no product details.',
    failed: "Couldn't read that page. Fill in the item yourself.",
  },

  validate: (values) => {
    const errors: Record<string, string> = {};
    // The table's check constraint holds the same line.
    if (values.is_edc === 'true' && values.is_wishlist === 'true') {
      errors.is_edc = 'Wishlist items cannot be in your EDC';
    }
    // The table's check constraints hold these two as well.
    if (Boolean(values.gone_on) !== goneReason(values)) {
      errors[values.gone_on ? 'gone_reason' : 'gone_on'] = 'Give both the day and the reason, or clear the day and choose "I still have it"';
    } else if (values.gone_on && values.is_wishlist === 'true') {
      errors.is_wishlist = 'Something you no longer have cannot be on the wishlist';
    }
    // A lone "£" reads as blank, and would clear the stored price.
    if (values.price?.trim() && priceOf(values.price) == null) {
      errors.price = 'Enter a price in pounds, such as 1,299.00';
    }
    if (priceLeftIn(values.name ?? '')) errors.name = 'Everyone can read the name. Put the price under Price';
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
        <EdcActions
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

  detailSubtitle: (item) => item.brand
    ? <NameLink config={inventoryCollection} id={item.id} from="brand" value={item.brand} />
    : undefined,
  // A reason for going is not a filter, so it stays plain.
  detailBadge: (item) => {
    if (item.gone_reason) return undefined;
    if (item.is_wishlist) return <NameLink config={inventoryCollection} id={item.id} from="owned" value="true">Wishlist</NameLink>;
    if (isInEdc(item)) return <NameLink config={inventoryCollection} id={item.id} from="category" value="edc">EDC</NameLink>;
    return undefined;
  },

  renderDetail: (item, onUpdate) => {
    // The public rows hold no line prices; taken out again here for a copy from before that.
    const shown = (text: string | null) => (item.forOwner ? text : text && withoutPrices(text)) ?? '';
    const specs = parseSpecs(shown(item.specs));
    const description = shown(item.description);
    const filed = filedUnder(item);
    return (
      <>
        {filed.category && (
          <p className="text-muted-foreground">
            <NameLink config={inventoryCollection} id={item.id} from="category" value={item.category}>{filed.category}</NameLink>
            {filed.subcategory && ` · ${filed.subcategory}`}
          </p>
        )}
        <KitsOf item={item} />
        {specs.length > 0 && (
          <DetailSection label="Specs">
            <SpecTable lines={specs} />
          </DetailSection>
        )}
        {description && (
          <DetailSection label="Notes">
            {looksLikeSpecs(description) ? (
              <SpecTable lines={parseSpecs(description)} />
            ) : (
              <p className="whitespace-pre-wrap">{description}</p>
            )}
          </DetailSection>
        )}
        <PrivateFacts item={item} lines={(uses) => privateLines(item, uses)} />
        <GoneStatus item={item} onUpdate={onUpdate} />
      </>
    );
  },
};
