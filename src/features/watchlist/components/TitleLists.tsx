import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { WatchlistItem } from '../watchlist-types';
import { addEntry, createOrder, entryForItem, entriesHolding, listsQuery, removeEntry } from '../viewing-orders-query';
import { FranchisePicker } from './FranchisePicker';

/** The owner's lists this title is on, and a way onto another. Only for the owner: whoever shows this has checked. */
export function TitleLists({ item, disabled, save }: {
  item: WatchlistItem;
  disabled: boolean;
  save: (action: () => Promise<void>) => Promise<void>;
}) {
  const client = useQueryClient();
  const { data: lists } = useQuery(listsQuery);
  const entry = entryForItem(item);
  if (!lists || !entry) return null;

  const on = lists.flatMap((list) => {
    const held = entriesHolding(list, item);
    return held.length > 0 ? [{ list, held }] : [];
  });
  const names = on.map(({ list }) => list.name);
  const others = lists.filter((list) => !on.some((held) => held.list === list));

  const change = (action: () => Promise<unknown>) => void save(async () => {
    try {
      await action();
    } finally {
      // Also after a refusal: another tab may have changed the list.
      await client.invalidateQueries({ queryKey: listsQuery.queryKey });
    }
  });

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {on.map(({ list, held }) => (
        <button
          key={list.id}
          type="button"
          aria-label={`Take ${item.title} off ${list.name}`}
          disabled={disabled}
          onClick={() => change(() => removeEntry(...held.map((one) => one.entryId)))}
          className="inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1 rounded-md border border-border/70 px-2 text-left text-xs text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground disabled:opacity-50"
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{list.name}</span>
          <span aria-hidden="true">×</span>
        </button>
      ))}
      <FranchisePicker
        noun="list"
        label="Add to a list"
        placeholder="+ List"
        options={[...new Set(others.map((list) => list.name))].sort((a, b) => a.localeCompare(b))}
        taken={names}
        disabled={disabled}
        onPick={(name) => change(() => {
          const list = others.find((other) => other.name === name);
          return list ? addEntry(list.id, entry) : createOrder({ name, kind: 'list', entries: [entry] });
        })}
        className="h-7 w-auto min-w-20 px-2 text-xs"
      />
    </div>
  );
}
