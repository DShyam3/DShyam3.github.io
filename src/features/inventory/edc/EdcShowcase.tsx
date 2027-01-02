import { useMemo, useRef, useState } from 'react';
import { Package, SlidersHorizontal } from '@/components/ui/icons';
import { CardGrid } from '@/components/shared/CardGrid';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EntityCard } from '@/collections/components/EntityCard';
import { EdcBuilderDialog } from './EdcBuilderDialog';
import { KitActions, KitRow } from './Kits';
import { inKit } from '@/features/inventory/kits';
import { useKits } from '@/features/inventory/useKits';
import { edcCategoryLabel, isInEdc } from './categories';
import type { InventoryRow } from '@/features/inventory/types';
import type { CollectionConfig } from '@/collections/types';

interface EdcShowcaseProps {
  items: InventoryRow[];
  allItems: InventoryRow[];
  config: CollectionConfig<InventoryRow>;
  isAdmin: boolean;
  loading: boolean;
}

export function EdcShowcase({ items, allItems, config, isAdmin, loading }: EdcShowcaseProps) {
  const { kit, waiting } = useKits();
  // Every card here is EDC, so none says so. A kit's cards carry no price.
  const cards = useMemo(
    () => ({ ...config, card: { ...config.card, badge: undefined, meta: kit ? undefined : config.card.meta } }),
    [config, kit],
  );
  if (loading || waiting) {
    return (
      <CardGrid>
        {[...Array(8)].map((_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-lg" />)}
      </CardGrid>
    );
  }

  const belongs = kit ? (item: InventoryRow) => inKit(kit, item) : isInEdc;
  const selectedItems = allItems.filter(belongs);
  const groups = new Map<string, InventoryRow[]>();
  for (const item of items.filter(belongs)) {
    const label = edcCategoryLabel(item);
    const group = groups.get(label) ?? [];
    group.push(item);
    groups.set(label, group);
  }

  const empty = kit
    ? selectedItems.length ? 'No kit items match your filters.' : 'Nothing in this kit.'
    : selectedItems.length ? 'No EDC items match your filters.' : 'No everyday carry selected yet.';

  return (
    <div className="space-y-4 sm:space-y-6">
      <KitRow allItems={allItems} isAdmin={isAdmin} />
      {groups.size === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <Package className="mx-auto mb-4 h-8 w-8" aria-hidden="true" />
          <p className="text-sm">{empty}</p>
          {!kit && (
            <p className="mt-2 text-xs">
              {selectedItems.length ? 'Try another search or filter.' : isAdmin ? 'Use Edit EDC to choose items from your inventory.' : 'Selected everyday carry items will appear here.'}
            </p>
          )}
        </div>
      ) : (
        <div className="collection-cards space-y-8" data-presentation="catalogue">
          {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([label, items]) => (
            <section key={label} className="space-y-4" aria-label={label}>
              <h2 className="text-lg font-medium">{label}</h2>
              <CardGrid>
                {items.map((item, index) => (
                  <EntityCard key={item.id} item={item} config={cards} index={index} />
                ))}
              </CardGrid>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

/** The owner's buttons: for the kit on screen, or for EDC. */
export function EdcActions(props: Parameters<typeof EdcToolbarButton>[0]) {
  const { kit } = useKits();
  return kit ? <KitActions key={kit.id} kit={kit} allItems={props.allItems} /> : <EdcToolbarButton {...props} />;
}

function EdcToolbarButton({ allItems, updateItem }: {
  allItems: InventoryRow[];
  updateItem: (id: string, updates: Partial<InventoryRow>) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={triggerRef} size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        Edit EDC
      </Button>
      {open && (
        <EdcBuilderDialog
          open={open}
          onOpenChange={setOpen}
          allItems={allItems}
          updateItem={updateItem}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        />
      )}
    </>
  );
}
