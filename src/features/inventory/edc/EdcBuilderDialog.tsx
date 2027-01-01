import { useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Package, Plus } from '@/components/ui/icons';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { reportImageError, useShownImage } from '@/lib/images/image-cache';
import { edcCategoryLabel, isInEdc } from './categories';
import type { InventoryRow } from '@/features/inventory/types';

interface EdcBuilderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  allItems: InventoryRow[];
  updateItem: (id: string, updates: Partial<InventoryRow>) => Promise<unknown>;
}

/** Search, a category and one row an item, for choosing from the inventory. The caller orders the candidates. */
export function ItemPicker({ candidates, isOn, marks, button }: {
  candidates: InventoryRow[];
  isOn: (item: InventoryRow) => boolean;
  marks: (item: InventoryRow) => ReactNode;
  button: (item: InventoryRow) => ReactNode;
}) {
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const categories = [...new Set(candidates.map(edcCategoryLabel))].sort();
  const query = search.trim().toLowerCase();
  const filteredItems = candidates.filter((item) =>
    (category === 'all' || edcCategoryLabel(item) === category)
    && (!query || [item.name, item.brand, edcCategoryLabel(item), item.subcategory]
      .some((value) => value?.toLowerCase().includes(query))),
  );

  return (
    <>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="min-w-0 space-y-2 text-sm">
            <span>Search inventory</span>
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or brand"
              // Inside a kit's form, Enter here would save it half chosen.
              onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
          </label>
          <label className="min-w-0 space-y-2 text-sm">
            <span>Category</span>
            <Select value={category} onValueChange={(value) => setCategory(value)}>
              <SelectTrigger className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All inventory</SelectItem>
                {categories.map((label) => <SelectItem key={label} value={label}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
        </div>
        {filteredItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {candidates.length === 0 ? 'Nothing owned yet. Add owned items first.' : 'No items match. Try another search or category.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {filteredItems.map((item) => (
              <li key={item.id} className={cn('flex items-center gap-3 rounded-lg border p-3', isOn(item) ? 'border-primary bg-primary/5' : 'border-border')}>
                <EdcThumb image={item.image ?? undefined} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{item.name}</p>
                  <p className="break-words text-xs text-muted-foreground">{[item.brand, edcCategoryLabel(item)].filter(Boolean).join(' · ')}</p>
                  {marks(item)}
                </div>
                {button(item)}
              </li>
            ))}
          </ul>
        )}
    </>
  );
}

export function EdcBuilderDialog({ open, onOpenChange, onCloseAutoFocus, allItems, updateItem }: EdcBuilderDialogProps) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const pending = useRef(false);
  // Wishlist items are not owned, so they cannot be chosen. One already
  // flagged as EDC stays listed, as Remove only, so it can be cleared.
  const candidates = allItems.filter((item) => !item.gone_on && (!item.is_wishlist || item.is_edc))
    .sort((a, b) => a.name.localeCompare(b.name));
  const toggleEdc = async (item: InventoryRow) => {
    if (pending.current) return;
    pending.current = true;
    setSavingId(item.id);
    try {
      await updateItem(item.id, { is_edc: !item.is_edc });
      toast.success(`${item.is_edc ? 'Removed' : 'Added'} ${item.name} ${item.is_edc ? 'from' : 'to'} EDC`);
    } catch {
      toast.error(`Could not update ${item.name}. Please try again.`);
    } finally {
      pending.current = false;
      setSavingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Edit EDC</DialogTitle>
          <DialogDescription>Choose your everyday carry from what you own. Changes save automatically.</DialogDescription>
        </DialogHeader>
        <ItemPicker
          candidates={candidates}
          isOn={isInEdc}
          marks={(item) => (
            <>
              {item.is_wishlist && <p className="text-xs text-muted-foreground">Wishlist · not shown in EDC</p>}
              {isInEdc(item) && <p className="text-xs text-primary">In EDC</p>}
            </>
          )}
          button={(item) => (
            <Button size="sm" variant={item.is_edc ? 'secondary' : 'outline'} disabled={savingId !== null} aria-pressed={Boolean(item.is_edc)} aria-label={`${item.is_edc ? 'Remove' : 'Add'} ${item.name} ${item.is_edc ? 'from' : 'to'} EDC`} onClick={() => void toggleEdc(item)}>
              {item.is_edc ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {savingId === item.id ? 'Saving…' : item.is_edc ? 'Remove' : 'Add'}
            </Button>
          )}
        />
        <DialogFooter><Button onClick={() => onOpenChange(false)}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A row's thumbnail: the item's cleaned copy where there is one, on the same muted tile either way. */
function EdcThumb({ image }: { image?: string }) {
  const shown = useShownImage(image, true);
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted p-1">
      {shown.image ? (
        <img src={shown.image.src} alt="" loading="lazy" className="no-outline h-full w-full object-contain" onError={() => reportImageError(shown.image?.src)} />
      ) : shown.pending ? null : (
        <Package className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      )}
    </div>
  );
}
