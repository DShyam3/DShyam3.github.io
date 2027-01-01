import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { QuietLink } from '@/collections/components/NameLink';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { Check, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAskToDiscard } from '@/features/about/useAskToDiscard';
import { kitCandidates, kitItemsToSave, kitNameError, kitsOf, type Kit } from '@/features/inventory/kits';
import type { InventoryRow } from '@/features/inventory/types';
import { kitsQuery, useKits } from '@/features/inventory/useKits';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cn } from '@/lib/utils';
import { ItemPicker } from './EdcBuilderDialog';

/** The address of a kit, or of EDC itself, keeping the rest of the view. */
const kitSearch = (search: string, id?: string) => {
  const params = new URLSearchParams(search);
  params.delete('open');
  if (id) params.set('kit', id);
  else params.delete('kit');
  return params.toString();
};

const PILL = 'inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** EDC and each kit by name, in one row that scrolls sideways inside itself. */
export function KitRow({ allItems, isAdmin }: { allItems: InventoryRow[]; isAdmin: boolean }) {
  const { search } = useLocation();
  const { kits, kit } = useKits();
  const row = useRef<HTMLElement>(null);
  const current = kit?.id;
  useEffect(() => {
    row.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  if (!kits.length && !isAdmin) return null;

  const pill = (name: string, id?: string) => (
    <Link
      key={id ?? 'edc'}
      to={{ search: kitSearch(search, id) }}
      data-kit-home={id ? undefined : true}
      aria-current={current === id ? 'page' : undefined}
      className={cn(PILL, current === id ? 'bg-ribbon text-ribbon-foreground' : 'bg-card shadow-card')}
    >
      <span className="max-w-[15rem] truncate">{name}</span>
    </Link>
  );

  return (
    <nav ref={row} aria-label="Kits" className="scrollbar-hide -mx-1 flex min-w-0 gap-2 overflow-x-auto p-1">
      {pill('EDC')}
      {kits.map((one) => pill(one.name, one.id))}
      {isAdmin && <KitEditorButton allItems={allItems} />}
    </nav>
  );
}

/** "New kit", or "Edit kit" when given one, with the editor it opens. */
function KitEditorButton({ kit, allItems }: { kit?: Kit; allItems: InventoryRow[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={trigger} size="sm" variant={kit ? 'default' : 'ghost'} className="min-h-11 shrink-0" onClick={() => setOpen(true)}>
        {kit ? <Pencil className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
        {kit ? 'Edit kit' : 'New kit'}
      </Button>
      {open && (
        <KitDialog
          kit={kit}
          allItems={allItems}
          onClose={() => setOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}

export function KitActions({ kit, allItems }: { kit: Kit; allItems: InventoryRow[] }) {
  const { remove } = useKits();
  const navigate = useNavigate();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const confirmDelete = () =>
    askDelete({
      name: kit.name,
      returnFocusTo: () => document.querySelector<HTMLElement>('[data-kit-home]'),
      onConfirm: async () => {
        try {
          await remove(kit.id);
          navigate({ search: kitSearch(window.location.search) }, { replace: true });
        } catch {
          toast.error('Could not delete that kit', { description: 'Nothing was changed.' });
        }
      },
    });

  return (
    <>
      <KitEditorButton kit={kit} allItems={allItems} />
      <Button size="sm" variant="outline" className="min-h-11" onClick={confirmDelete}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        Delete kit
      </Button>
      {deleteDialog}
    </>
  );
}

const SAVE_ERRORS: Record<string, string> = {
  '23514': 'That name is not allowed. Use 1 to 80 characters.',
  '23503': 'An item is no longer there. Your ticks are kept, so save again.',
  '42501': 'Only the owner can save kits. Sign in again.',
};

function KitDialog({ kit, allItems, onClose, onCloseAutoFocus }: {
  kit?: Kit;
  allItems: InventoryRow[];
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const { save } = useKits();
  const client = useQueryClient();
  const navigate = useNavigate();
  // As it was when opened: a read arriving meanwhile moves nothing. A retry saves under the same id.
  const [before] = useState<Kit>(() => kit ?? { id: crypto.randomUUID(), name: '', items: [] });
  const [name, setName] = useState(before.name);
  const [ticked, setTicked] = useState(() => new Set(before.items));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const candidates = kitCandidates(allItems, before.items);
  const changed = name !== before.name || ticked.size !== before.items.length || before.items.some((id) => !ticked.has(id));
  const [requestClose, discardDialog] = useAskToDiscard(saving, changed, onClose);

  const toggle = (id: string) =>
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const invalid = kitNameError(name);
    if (invalid) return setError(invalid);
    setError('');
    setSaving(true);
    try {
      await save({ id: before.id, name: name.trim(), items: kitItemsToSave(candidates, ticked) });
      onClose();
      if (!kit) navigate({ search: kitSearch(window.location.search, before.id) });
    } catch (cause) {
      const code = (cause as { code?: string }).code ?? '';
      // The read that drops the missing item.
      if (code === '23503') void client.invalidateQueries({ queryKey: ['inventory_items'] });
      setError(SAVE_ERRORS[code] ?? 'Could not save the kit. Nothing was changed.');
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <DialogContent className="max-w-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{kit ? 'Edit kit' : 'New kit'}</DialogTitle>
          <DialogDescription className="sr-only">Name the kit and choose what goes in it.</DialogDescription>
        </DialogHeader>
        <form className="grid grid-cols-[minmax(0,1fr)] gap-4" onSubmit={(event) => void submit(event)} noValidate>
          <label className="min-w-0 space-y-2 text-sm">
            <span>Name</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Work bag" required />
          </label>
          <ItemPicker
            candidates={candidates}
            isOn={(item) => ticked.has(item.id)}
            marks={(item) => (
              <>
                {(item.gone_on || item.is_wishlist) && (
                  <p className="text-xs text-muted-foreground">{item.gone_on ? 'Gone' : 'Wishlist'} · not shown in the kit</p>
                )}
                {ticked.has(item.id) && <p className="text-xs text-primary">In this kit</p>}
              </>
            )}
            button={(item) => {
              const on = ticked.has(item.id);
              return (
                <Button type="button" size="sm" variant={on ? 'secondary' : 'outline'} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${item.name}`} onClick={() => toggle(item.id)}>
                  {on ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                  {on ? 'Remove' : 'Add'}
                </Button>
              );
            }}
          />
          <DialogFooter className="sticky bottom-0 flex-row flex-wrap justify-end rounded-xl bg-popover p-2">
            {error && <p role="alert" className="basis-full text-sm text-destructive sm:mr-auto sm:basis-auto sm:self-center">{error}</p>}
            <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={requestClose}>Cancel</Button>
            <Button type="submit" className="flex-1 sm:flex-none" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
        {discardDialog}
      </DialogContent>
    </Dialog>
  );
}

/** The kits an opened item is in, each a link to it. Nothing when it is in none. */
export function KitsOf({ item }: { item: InventoryRow }) {
  // Not useKits: an item's details are drawn without asking where the reader is.
  const { data = [] } = useQuery(kitsQuery);
  const held = kitsOf(data, item);
  if (!held.length) return null;
  return (
    <DetailSection label="In kits">
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {held.map((kit) => (
          <li key={kit.id} className="min-w-0 break-words">
            <QuietLink to={`/inventory?${new URLSearchParams({ kit: kit.id })}`} path="/inventory">
              {kit.name}
            </QuietLink>
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}
