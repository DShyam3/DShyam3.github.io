/**
 * Rules that stop a save overwriting rows it never read.
 *
 * Saving whole collections used to prune profile rows missing from the
 * page, even when the page was incomplete or out of date.
 *
 * - A collection whose load failed keeps whatever state it had -- the initial
 *   defaults, or an empty list -- and a save then pruned every stored row.
 * - Budget and bill ids are each table's whole primary key, shared by every
 *   profile and by the shared default rows. A profile shown a shared default
 *   (`h1`) or a code default another profile has already saved (`item_rent`)
 *   took that row over on its first save: moved to itself and overwritten.
 * - The bank sync also writes transactions and bank accounts, and another
 *   device can write anything, so a list on screen can predate rows the
 *   server gained or changed. Those tables are never saved whole: only edited
 *   rows, only their changed columns (`rowsToWrite`, `planRowWrites`), and a
 *   delete only for a row the list was built from (`planRowDeletes`) or asked
 *   for by id.
 */

import type { BudgetCategory, RecurringBill } from '@/features/finance/finance-types';
import { settlePrice } from '@/lib/finance/bill-plan';

/**
 * The save keys a failed table load makes unsafe: every key whose save
 * writes that table. A table missing here is written by
 * something other than `saveDataToSupabase` and needs no guard.
 */
const SAVE_KEYS_BY_TABLE: Readonly<Record<string, readonly string[]>> = {
  settings: ['settings'],
  user_holidays: ['settings'],
  goals: ['goals'],
  goal_contributions: ['goals'],
  bank_accounts: ['accounts'],
  memberships: ['accounts'],
  debts: ['accounts'],
  credit_scores: ['accounts'],
  investment_holdings: ['investments'],
  investment_activities: ['investment-activities'],
  budget_categories: ['budget'],
  budget_items: ['budget'],
  recurring_bills: ['recurrings'],
  transactions: ['transactions'],
  holiday_defaults: ['holiday_defaults'],
  budget_presets: ['budget_presets'],
};

/** Save keys to refuse until a load of their tables succeeds. */
export const saveKeysBlockedBy = (failedTables: readonly string[]): Set<string> =>
  new Set(failedTables.flatMap(table => SAVE_KEYS_BY_TABLE[table] ?? []));

/**
 * Every guarded key: refused before the first load lands and while a load for
 * a newly selected profile is in flight, when what is on screen is the
 * initial defaults or the previous profile's rows.
 */
export const ALL_GUARDED_SAVE_KEYS: ReadonlySet<string> = saveKeysBlockedBy(Object.keys(SAVE_KEYS_BY_TABLE));

/**
 * Whether the bills and transactions on screen are this profile's own rows, so
 * figures can be read from them. `rowsAreOwn`: the last load to finish was this
 * profile's, which is false from the first render after a switch. True through
 * a background refresh, whose keys stay unblocked; a save must also wait for
 * `loadingDb`.
 */
export const recurringRowsLoaded = (rowsAreOwn: boolean, blocked: ReadonlySet<string>): boolean =>
  rowsAreOwn && !blocked.has('recurrings') && !blocked.has('transactions');

const SCOPE_SEPARATOR = '__';

/** `sourceId` made unique to one profile. Idempotent. */
export const profileScopedId = (sourceId: string, profileId: string): string => {
  const suffix = `${SCOPE_SEPARATOR}${profileId}`;
  return sourceId.endsWith(suffix) ? sourceId : `${sourceId}${suffix}`;
};

/** The template id a scoped id was made from; any other id unchanged. */
export const unscopedId = (id: string): string => {
  const at = id.indexOf(SCOPE_SEPARATOR);
  return at === -1 ? id : id.slice(0, at);
};

/**
 * Rows a profile was shown from the shared defaults (it had none of its own),
 * given ids of its own: its first save then inserts copies rather than taking
 * the shared rows over. `owned` rows keep their ids.
 */
export const scopeToProfile = <T extends { id: string }>(rows: readonly T[], owned: boolean, profileId: string): T[] =>
  owned ? [...rows] : rows.map(row => ({ ...row, id: profileScopedId(row.id, profileId) }));

/**
 * Where a budget-item link written against template ids (a recurring
 * template's, or a bill saved before its item was scoped) points in
 * `categories`, which hold one profile's budget: the item itself when that id
 * is there, else its scoped copy, else nothing -- so adding a bill falls back
 * to matching the category by name rather than keeping a dead link.
 */
export const resolveBudgetItemLink = (
  link: string | undefined,
  categories: BudgetCategory[],
): string | undefined => {
  if (!link) return undefined;
  const itemIds = categories.flatMap(c => c.items.map(i => i.id));
  if (itemIds.includes(link)) return link;
  return itemIds.find(id => id.startsWith(`${link}${SCOPE_SEPARATOR}`));
};

/**
 * The same, for recurring bills: shared default bills get a scoped id, and
 * every bill's link follows its item to a scoped copy where there is one. A
 * link that resolves to nothing is kept as stored rather than dropped: it
 * counts toward no item either way, and dropping it would write NULL on the
 * next save, past undoing. `categories` is null when the budget did not load.
 */
export const materialiseRecurringsForProfile = (
  bills: RecurringBill[],
  ownBillIds: ReadonlySet<string>,
  profileId: string,
  categories: BudgetCategory[] | null,
): RecurringBill[] =>
  bills.map(bill => ({
    ...bill,
    id: ownBillIds.has(bill.id) ? bill.id : profileScopedId(bill.id, profileId),
    linkedBudgetItemId: categories
      ? resolveBudgetItemLink(bill.linkedBudgetItemId, categories) ?? bill.linkedBudgetItemId
      : bill.linkedBudgetItemId,
  }));

/**
 * The owner's rows of a shared reference list, from its latest save only.
 *
 * A save inserts the whole list in one statement, so its rows share one
 * `created_at`, then deletes the list before it. If that delete never lands,
 * both are stored: shown together they would be saved back doubled. The older
 * one is ignored here, and the next save deletes it.
 */
export const latestSavedList = <T extends { is_default: boolean; created_at: string }>(
  rows: readonly T[] | null | undefined,
): T[] => {
  const own = (rows ?? []).filter(row => !row.is_default);
  const newest = own.reduce((max, row) => (Date.parse(row.created_at) > Date.parse(max) ? row.created_at : max), own[0]?.created_at ?? '');
  return own.filter(row => row.created_at === newest);
};

/**
 * A profile's settings are one row, read and written by the same rule: the
 * most recently saved non-default row (ties broken on id, as the dedupe
 * migration does), or nothing, leaving the shared default. Picked rather than
 * taken first because rows arrive in no particular order, and duplicates
 * exist from before the save's lookup was scoped to a profile.
 */
export const latestOwnRow = <T extends { id: string; is_default: boolean; updated_at: string }>(
  rows: readonly T[],
): T | undefined => {
  const savedAt = (row: T) => Date.parse(row.updated_at) || 0;
  return rows
    .filter(row => !row.is_default)
    .reduce<T | undefined>((best, row) => {
      if (!best) return row;
      const diff = savedAt(row) - savedAt(best);
      return diff > 0 || (diff === 0 && row.id > best.id) ? row : best;
    }, undefined);
};

/**
 * The rows a save of a table saved row by row may send.
 *
 * The list on screen can predate the latest refresh: a coalesced save flushes
 * a list built before a sync landed, or an async handler saves a list it
 * captured before an await. So a save sends only rows an edit replaced --
 * edits copy the row they change, untouched rows keep the object read from
 * the database. A row the list never contained is never written; rows a
 * load changed are not written back from a stale copy. A delete is either
 * asked for by id or, for a whole list, limited to rows the list was built
 * from (planRowDeletes).
 */
export const rowsToWrite = <T extends object>(rows: readonly T[], isStored: (row: T) => boolean): T[] =>
  rows.filter(row => !isStored(row));

/** `items` in runs of `size`, so an id filter stays within a URL's length. */
export { inChunks } from '@/lib/in-chunks';

/** The row as this page knew it in one load generation. */
export interface SeenRow {
  generation: number;
  row: Record<string, unknown>;
}

/** A row as this page last read or wrote it, and the profile that owns it. */
export interface StoredRow {
  /** Null for a shared default row, which no profile's save may change. */
  profileId: string | null;
  row: Record<string, unknown>;
  /** The load generation the row was first recorded in. */
  firstSeen: number;
  /**
   * The row in each recent generation, oldest first: what that load read,
   * with this page's own writes in that generation applied. A list built in
   * generation g carries these values in rows it did not edit, so they are
   * not edits (see planRowWrites).
   */
  seen: readonly SeenRow[];
}

/** How many generations of a row are kept for lists built that long ago. */
export const SEEN_GENERATIONS_KEPT = 5;

/** `seen` with `row` as generation `generation`'s copy, oldest first, capped. */
export const recordSeen = (
  seen: readonly SeenRow[],
  generation: number,
  row: Record<string, unknown>,
): SeenRow[] =>
  [...seen.filter(entry => entry.generation !== generation), { generation, row }]
    .sort((a, b) => a.generation - b.generation)
    .slice(-SEEN_GENERATIONS_KEPT);

/** The row as a list built in `generation` saw it, when that is still kept. */
export const rowAsOf = (known: StoredRow, generation: number): Record<string, unknown> | undefined =>
  [...known.seen].reverse().find(entry => entry.generation <= generation)?.row;

/** Columns a write never changes: identity and ownership. */
const FIXED_COLUMNS = new Set(['id', 'profile_id', 'is_default', 'is_template']);

/** The columns of `next` whose values differ from `stored`. */
export const changedColumns = (
  stored: Record<string, unknown>,
  next: Record<string, unknown>,
): Record<string, unknown> => {
  const patch: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(next)) {
    if (FIXED_COLUMNS.has(column)) continue;
    if (JSON.stringify(value) !== JSON.stringify(stored[column])) patch[column] = value;
  }
  return patch;
};

/**
 * How to write edited rows of a table saved row by row.
 *
 * - A row this page has stored for this profile is updated with only the
 *   columns the edit changed, by id and profile: an update sent under
 *   another profile matches nothing. When the list was built in an earlier
 *   generation than the latest load (`listGeneration` < `latestGeneration`),
 *   a column still holding the value the row had when the list was built is
 *   left out too: it is the old copy, not an edit, and sending it would undo
 *   what a later load (a bank sync, another device) brought in -- however
 *   many loads ago the list was built. If that generation is no longer kept,
 *   a column matching any kept copy is left out, since an edit cannot be
 *   told from a copy. A list built from the latest load sends such a value,
 *   since then it is a deliberate edit back.
 * - A row stored for another profile, or shared, is not written at all.
 * - A row never stored is inserted; an insert cannot overwrite a row.
 *
 * Updates with identical patches are grouped, so marking 50 rows reviewed is
 * one request, not 50.
 */
export const planRowWrites = (
  edited: readonly { id: string; row: Record<string, unknown> }[],
  stored: ReadonlyMap<string, StoredRow>,
  profileId: string,
  listGeneration = 0,
  latestGeneration = listGeneration,
): {
  inserts: Record<string, unknown>[];
  updates: { patch: Record<string, unknown>; ids: string[] }[];
  notOwned: string[];
} => {
  const inserts: Record<string, unknown>[] = [];
  const notOwned: string[] = [];
  const byPatch = new Map<string, { patch: Record<string, unknown>; ids: string[] }>();
  const staleList = listGeneration < latestGeneration;
  for (const { id, row } of edited) {
    const known = stored.get(id);
    if (!known) {
      inserts.push(row);
    } else if (known.profileId !== profileId) {
      notOwned.push(id);
    } else {
      const patch = changedColumns(known.row, row);
      if (staleList) {
        const asBuilt = rowAsOf(known, listGeneration);
        for (const column of Object.keys(patch)) {
          const value = JSON.stringify(row[column]);
          const copied = asBuilt
            ? JSON.stringify(asBuilt[column]) === value
            : known.seen.some(entry => JSON.stringify(entry.row[column]) === value);
          if (copied) delete patch[column];
        }
      }
      if (Object.keys(patch).length === 0) continue;
      const key = JSON.stringify(patch);
      const group = byPatch.get(key) ?? { patch, ids: [] };
      group.ids.push(id);
      byPatch.set(key, group);
    }
  }
  return { inserts, updates: [...byPatch.values()], notOwned };
};

/**
 * Updates in the order they can be sent without tripping a unique index: a
 * patch that frees a slot (`releases`) before one that may take it -- a goal
 * giving up the emergency fund before the goal taking it on. Otherwise in
 * list order. The save runs deletes, then these updates, then inserts, for
 * the same reason: an insert never takes a slot a row still holds.
 */
export const orderUpdates = <U extends { patch: Record<string, unknown> }>(
  updates: readonly U[],
  releases: (patch: Record<string, unknown>) => boolean,
): U[] => [...updates.filter(u => releases(u.patch)), ...updates.filter(u => !releases(u.patch))];

/**
 * A bill's row with its price as stored, when all that differs is a noted price change the load applied
 * (`settlePrice`). Nobody edited it, so a save of another bill must not send it over a newer copy.
 */
export const asStoredPrice = <R extends Pick<RecurringBill, 'amount'> & { plan: unknown }>(row: R, known: StoredRow | undefined, monthStart: string): R => {
  const shown = JSON.stringify([row.amount, row.plan]);
  for (const stored of known ? [known.row, ...known.seen.map(one => one.row)] : []) {
    const before = { amount: stored.amount, plan: stored.plan ?? undefined } as RecurringBill;
    const settled = settlePrice(before, monthStart);
    if (settled !== before && JSON.stringify([settled.amount, settled.plan]) === shown) return { ...row, amount: before.amount, plan: stored.plan };
  }
  return row;
};

/**
 * The rows a save of a whole list removed: stored for this profile, recorded
 * no later than the list was built, and missing from it. A row that arrived
 * after the list was built -- a load from another device's save -- was never
 * in it, so its absence is not a delete. Shared rows are never deleted.
 */
export const planRowDeletes = (
  listIds: ReadonlySet<string>,
  stored: ReadonlyMap<string, StoredRow>,
  profileId: string,
  listGeneration: number,
): string[] =>
  [...stored.entries()]
    .filter(([id, known]) => known.profileId === profileId && known.firstSeen <= listGeneration && !listIds.has(id))
    .map(([id]) => id);

/**
 * The load generation a list was built in: the oldest load any row object it
 * still holds came from, or when the save was asked for, whichever is older.
 * `generationOf` gives the load an object came from -- a stored row, a nested
 * row a list carries inside a wrapper, a row shown from the shared defaults;
 * edited copies have none.
 */
export const listGenerationOf = <T extends object>(
  rows: readonly T[],
  generationOf: (row: T) => number | undefined,
  requestedAt: number,
): number => rows.reduce((oldest, row) => Math.min(oldest, generationOf(row) ?? oldest), requestedAt);

/**
 * The fields an edit dialog changed, compared with the copy it opened on. A
 * save applies only these to the row as it is now, so a field the user did
 * not touch cannot carry the dialog's old copy over a newer value.
 */
export const editedFields = <T extends object>(base: T, edited: T): Partial<T> => {
  const changed: Partial<T> = {};
  for (const key of Object.keys(edited) as (keyof T)[]) {
    if (JSON.stringify(edited[key]) !== JSON.stringify(base[key])) changed[key] = edited[key];
  }
  return changed;
};
