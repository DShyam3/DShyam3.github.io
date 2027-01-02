import type { IconComponent } from '@/components/ui/icons';
import type { ReactNode } from 'react';

/**
 * A collection is a table of items the site lists, filters and edits: books,
 * links, recipes, and so on. Each one is described by a single config object
 * rather than its own hook, grid, card, nav and pair of dialogs.
 *
 * Adding a collection should mean writing one file in src/collections/ and one
 * migration. If it needs a new component, the config is missing something.
 */

/** A row as it comes back from Supabase: real column names, `id` guaranteed. */
export interface CollectionRow {
  id: string;
  [column: string]: unknown;
}

/**
 * One filter dimension. Books and links have a single facet (category);
 * watchlist has six (category, platform, genre, status, ...). The shape is the
 * same either way, so pages do not each reinvent the filtering.
 */
export interface FacetDef<T> {
  /** Stable key used in the filter state, e.g. 'category'. */
  key: string;
  /** Column this facet filters on. Compared as a string, so booleans work. */
  field: keyof T & string;
  /** Name shown on the control. Defaults to the key, capitalised. */
  label?: string;
  /**
   * Options in display order. `all` is prepended automatically and means "no
   * filter", unless `includeAll` is false.
   */
  options: { key: string; label: string }[];
  /**
   * Inventory always shows exactly one category -- there is no "everything"
   * view -- so it opts out of the All option and starts on a real one.
   */
  includeAll?: boolean;
  /**
   * Put All after the real options instead of before them. Facets with a
   * meaningful default -- inventory's Owned, books' Completed -- read better
   * with the escape hatch at the end rather than sitting first and unselected.
   */
  allLast?: boolean;
  /** Option selected on first render. Defaults to `all`. */
  defaultValue?: string;
  /**
   * Picking an option here returns every other facet to its default.
   *
   * Inventory's categories are separate collections of things rather than
   * views of one list, so a status carried over from the last category was
   * never a considered choice -- you'd click Homelab and land on whatever
   * Wishlist/All you happened to leave Tech + EDC on. Switching category
   * starts from Owned again.
   */
  resetsOthers?: boolean;
  /** Hide this facet and ignore its value while these filters are active. */
  hiddenWhen?: (filters: Record<string, string>) => boolean;
  /** A search covers every option of this facet. Picking one then opens it and clears the search. */
  ignoredWhileSearching?: boolean;
  /** The option the default leaves out: the list says how many it holds back, and shows them on a press. */
  heldBack?: string;
  /** Custom matcher for option values that don't directly match the field value */
  match?: (item: T, optionKey: string) => boolean;
}

/**
 * Section headings inside the grid. Wardrobe and homelab items are grouped by
 * subcategory; every other inventory category is a flat list.
 */
export interface GroupByDef<T> {
  field: keyof T & string;
  /**
   * Ordered groups for the current filter state, or undefined to not group.
   * Returning a list also fixes the display order of the sections.
   */
  groupsFor: (
    filters: Record<string, string>,
  ) => { key: string; label: string }[] | undefined;
  /** Heading for items no group claims. */
  ungroupedLabel?: string;
}

/** A user-selectable sort order, shown as a toggle button above the grid. */
export interface SortOptionDef<T> {
  key: string;
  label: string;
  icon?: IconComponent;
  compare: (a: T, b: T) => number;
  /** Hide the toggle while these filter values are active. */
  hiddenWhen?: (filters: Record<string, string>) => boolean;
  /** Whether an item has what this sorts by. The choice is offered only while one on the page does. */
  has?: (item: T) => boolean;
}

/** How a card's image sits in its box. See `card.imageFit`. */
export type ImageFit = 'cover' | 'contain' | 'logo';

/** Field types the generated add/edit form knows how to render. */
export type FieldType = 'text' | 'textarea' | 'url' | 'select' | 'image' | 'file' | 'date' | 'number';

/**
 * Card face shapes.
 *
 *   media  an image with text beneath. Everything with a picture.
 *   text   no image at all. Beliefs, where the quote is the content.
 *
 * The image's aspect ratio is per collection (`card.aspect`), because the
 * source images genuinely differ: book covers are 2:3, product shots and
 * photographs are square. Forcing one ratio on all of them cropped the covers.
 *
 * What is shared is the grid and the text block beneath the image, so every
 * card within a tab is exactly the same height and the columns line up
 * between tabs.
 */
export type CardVariant = 'media' | 'text';

export interface FieldDef<T> {
  name: keyof T & string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  /** Group optional metadata below the main fields. */
  advanced?: boolean;
  /** Asked only when changing a saved row, e.g. what made you change it. */
  editOnly?: boolean;
  /** Drawn only while this holds, e.g. a finish date once the status says finished. A hidden field keeps its value. */
  shownWhen?: (values: FormValues) => boolean;
  /** Drawn under the input, about what is in the form; `item` is the row being edited. */
  below?: (values: FormValues, item?: T) => ReactNode;
  /** Rows for `textarea`. */
  rows?: number;
  /** Options for `select`. Defaults to the matching facet's options. */
  options?: { key: string; label: string }[];
  /** Value used when the add form is opened. */
  defaultValue?: string;
  /** What to store for what was typed, given the rest of the form. '' stores nothing. Runs after `validate`. */
  clean?: (value: string, values: FormValues) => string;
  /** `select` only: the option that stands for an empty column. Shown for one, saved as one. */
  emptyOption?: string;
  /** `file` only: accepted MIME types, and the size cap in bytes. */
  accept?: string;
  maxBytes?: number;
  /** `file` only, on a form with one file field: several may be chosen when adding, one row each. */
  multiple?: boolean;
  /** About one file alone: hidden while several are chosen. */
  singleOnly?: boolean;
}

/** Saves the rows of a batch without a notice each; `done` once at the end puts them on the page. */
export interface SeveralAdds {
  add: (values: Record<string, unknown>) => Promise<void>;
  /** Whether a row already holds this address: a save whose answer was lost must not be repeated. */
  recorded: (field: string, url: string) => Promise<boolean>;
  done: () => Promise<unknown>;
}

/** Values the form holds while being edited -- every input is a string. */
export type FormValues = Record<string, string>;

export interface CollectionConfig<T extends CollectionRow> {
  /** Supabase table name. */
  table: string;
  /** Route path, e.g. '/links'. */
  path: string;
  /** Redirect non-admins to '/' instead of rendering. */
  adminOnly?: boolean;
  /** Page header. */
  title: string;
  subtitle: string;
  /** Used in counts and button labels: "3 links", "Add Link". */
  noun: { singular: string; plural: string };

  /** Column to order by. Defaults to 'created_at' descending. */
  sortColumn?: string;
  sortAscending?: boolean;

  /**
   * Columns to fetch, as a PostgREST select list. Defaults to `*`.
   *
   * Worth setting when a table has a column the list does not render -- a long
   * body or description that only the detail dialog shows. Every column named
   * here has to exist, because the sort column, the search fields, the facet
   * accessors and the edit form all read from the same rows.
   */
  columns?: string;

  /** Columns searched by the search box. Omit to hide the search box. */
  searchFields?: (keyof T & string)[];

  /** Filter dimensions. Usually one. */
  facets: FacetDef<T>[];

  /**
   * How a card looks. `tile` is a wide row with a small icon (links,
   * inventory); `poster` is a 2:3 cover with text beneath (books, photos).
   * Each variant owns its skeleton shape -- see CARD_LAYOUT in
   * EntityCard.tsx.
   */
  card: {
    variant: CardVariant;
    title: (item: T) => string;
    /** Small line under the title: a category label, or "by <author>". */
    subtitle?: (item: T) => string | undefined;
    /** Replaces `subtitle` while searching, to say where a result from any filter lives. */
    searchSubtitle?: (item: T) => string | undefined;
    /** Thumbnail, icon or cover. */
    image?: (item: T) => string | undefined;
    /**
     * Keep a cleaned copy of each card image in our own bucket -- studio
     * background removed, so the picture sits on the theme -- and show that
     * instead of the original (see `image-cache.ts`). For product shots and
     * logos; never for photographs or covers, whose background is the picture.
     */
    cleanImage?: {
      /** What the picture shows, which decides where a replacement is looked for. */
      want: 'product' | 'icon';
      /** The item's own page, asked for its current picture once the stored one stops loading. */
      page?: (item: T) => string | undefined;
      /** The column a replacement picture is written to. */
      field: keyof T & string;
      /** Pictures to try after the page's own, e.g. a favicon service. */
      fallbacks?: (item: T) => string[];
    };
    /** External link the detail dialog opens. */
    href?: (item: T) => string | undefined;
    /** Body text on the card face. */
    excerpt?: (item: T) => string | undefined;
    /** Corner label on the card face and in the detail dialog. */
    badge?: (item: T) => string | undefined;
    /**
     * Show the image large in the detail dialog rather than as a thumbnail
     * beside the text, and offer it as a download. For collections where the
     * picture is the content -- photographs -- rather than a cover for it.
     */
    imageIsContent?: boolean;
    /** Shown when an item has no image. Defaults per variant. */
    fallbackIcon?: IconComponent;
    /**
     * `cover` fills the box and crops; `contain` fits the whole image in, for
     * covers and product shots that would look wrong cropped. `logo` is
     * `contain` on a white plate with no outline: a mark drawn in black, or
     * exported on white, reads the same in both themes, and the hairline the
     * site draws round photographs does not box a transparent logo in.
     */
    imageFit?: ImageFit;
    /**
     * CSS aspect-ratio for the image box, e.g. '2 / 3' for book covers or
     * '1 / 1' for product shots. Match it to the source images and `cover`
     * will not crop anything. Defaults to '1 / 1'.
     */
    aspect?: string;
    /** Right-aligned on the card face, e.g. an inventory item's price. */
    meta?: (item: T) => string | undefined;
    /** Dims the whole card, e.g. inventory items that are only wished for. */
    dimmed?: (item: T) => boolean;
  };

  /** The address of a record with a page of its own. Its card, the site search and an older link open that, not the details. */
  page?: (item: T) => string;

  /** A look of the collection's own, as `data-presentation` on the grid's wrapper. */
  presentation?: 'catalogue';

  /** Drives both the add and the edit dialog. */
  fields: FieldDef<T>[];
  formLayout?: 'wide';
  /**
   * An edit saves only the fields that were changed, so a tab left open since
   * before another edit does not put its old values back over it.
   */
  savesChangesOnly?: boolean;
  /** Heading over the `advanced` fields. */
  advancedLabel?: string;
  formEnhancement?: (context: {
    values: FormValues;
    onChange: (values: FormValues) => void;
    mode: 'add' | 'edit';
  }) => ReactNode;

  /**
   * Required when any field has type 'file'. Uploads the chosen file and
   * returns the public URL to store in that column.
   */
  uploadFile?: (file: File) => Promise<string>;

  /** Group the grid into labelled sections. */
  groupBy?: GroupByDef<T>;

  /** Sort orders the reader can toggle between. */
  sortOptions?: SortOptionDef<T>[];

  /**
   * Extra content in the row above the grid, e.g. links that no longer load. `items`
   * is what the search and filters show; `all` is every row, for a figure
   * that should not change with them.
   */
  summary?: (items: T[], isAdmin: boolean, all: T[]) => ReactNode;

  /** A line under the grid, about every row whatever is on screen, e.g. a total valuation. */
  footer?: (all: T[], isAdmin: boolean) => ReactNode;

  /**
   * Cards that are not stored rows, drawn first in the grid: a thought that is
   * a page of its own, say. Not counted, searched or filtered, so the page
   * shows them only while no search or filter is narrowing it. Return null
   * for none.
   */
  pinnedCards?: () => ReactNode | null;

  /** Pictures of a record kept in a table of their own: `field` holds the address, `key` the record's id. */
  recordPictures?: { table: string; field: string; key: string };

  /** Drawn beside the text of the opened record, in place of its picture. */
  detailPicture?: (item: T, canEdit: boolean) => ReactNode;

  /**
   * Draws the opened record's picture over the whole screen. Only with `imageIsContent`: pressing the picture
   * opens it. `shown` is what the search and sort leave on the page, in order.
   */
  viewPicture?: (item: T, shown: T[], canEdit: boolean, onClose: () => void) => ReactNode;

  /** The card's subtitle and badge as the opened record draws them, where a word in one is a link (NameLink). */
  detailSubtitle?: (item: T) => ReactNode;
  detailBadge?: (item: T) => ReactNode;

  /** Contents of the detail dialog, below the shared chrome. `onUpdate` is there for whoever may edit. */
  renderDetail?: (item: T, onUpdate?: (updates: Partial<T>) => unknown) => ReactNode;

  /**
   * Optional hook for per-collection form behaviour, e.g. links auto-filling a
   * favicon once a URL is entered. Returns the values to merge in, or null.
   */
  onFieldBlur?: (
    field: keyof T & string,
    values: FormValues,
    /**
     * The field's value when this last ran for it, or when the form opened.
     * A 'url' field still changed from that on submit runs it once more.
     */
    previous: string,
    /** The row being edited; undefined when adding. */
    item?: T,
  ) => Partial<FormValues> | null;

  /**
   * A slower fill once the owner pastes into or leaves `field`: a link's name
   * and description read from its page, say. `field` must be a 'text' or
   * 'url' field; no other input runs it. Runs once per new value of `field`
   * -- in the edit dialog, not for the value the row already has -- and
   * merges what comes back only into fields that are empty or still hold an
   * earlier fill's value, so nothing typed is overwritten (`mergeFill`).
   * `fill` resolves null when the value is not one it can read, and throws
   * when the read fails.
   */
  fillFrom?: {
    field: keyof T & string;
    fill: (value: string) => Promise<Partial<FormValues> | null>;
    /** Shown under the field otherwise: what pasting into it does. */
    hint: string;
    /** Shown under the field while the fill runs. */
    pending: string;
    /** Shown when the fill wrote something. */
    filled: string;
    /** Shown when the read worked but had nothing to fill in. */
    nothing: string;
    /** Shown when the read failed. */
    failed: string;
  };

  /**
   * Validate on submit. Return a message keyed by field, or null if valid.
   * `item` is the row being edited, for rules that depend on a column the
   * form does not show; it is undefined when adding.
   */
  validate?: (values: FormValues, item?: T) => Record<string, string> | null;

  /** Custom view to replace the standard grid (e.g. EDC showcase) when active. Return null to render standard grid. */
  customView?: (context: CollectionViewContext<T>) => ReactNode | null;
  /** The custom view stands its items in the chosen order, so the choice stays above it. */
  customViewSorts?: boolean;

  /** Custom toolbar actions next to the summary/add button (e.g. EDC Curate button). Return null for standard add button. */
  customToolbarActions?: (context: CollectionToolbarContext<T>) => ReactNode | null;
}

/**
 * Details of each row that only the owner may read, kept in a second table
 * because an access rule cannot hide one column of a public one. The page's own
 * app reads and writes them; useCollection lays them over the public rows.
 */
export interface OwnerDetails<T extends CollectionRow> {
  /** False until they are read. Nothing is edited before then: the form would show blanks, and save them. */
  ready: boolean;
  failed: boolean;
  retry: () => void;
  /** Must keep its identity while its answer would not change. */
  attach: (rows: T[]) => T[];
  add: (values: Record<string, unknown>) => Promise<unknown>;
  update: (id: string, updates: Partial<T>, saveItem: (updates: Partial<T>) => Promise<T>) => Promise<T>;
}

export interface CollectionViewContext<T extends CollectionRow> {
  items: T[];
  allItems: T[];
  loading: boolean;
  filters: Record<string, string>;
  setFilter: (key: string, value: string) => void;
  isAdmin: boolean;
  updateItem: (id: string, updates: Partial<T>) => Promise<unknown>;
  removeItem: (id: string) => Promise<unknown>;
  addItem: (values: Record<string, unknown>) => Promise<unknown>;
  search: string;
}

export interface CollectionToolbarContext<T extends CollectionRow> {
  items: T[];
  allItems: T[];
  filters: Record<string, string>;
  isAdmin: boolean;
  updateItem: (id: string, updates: Partial<T>) => Promise<unknown>;
  addItem: (values: Record<string, unknown>) => Promise<unknown>;
}
