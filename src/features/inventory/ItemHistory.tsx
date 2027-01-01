import { Fragment, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from '@/components/ui/icons';
import { toast } from 'sonner';
import { DetailSection } from '@/components/cards/CardDetailDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { selectAllPages } from '@/integrations/supabase/select-all-pages';
import { formatDayMonth } from '@/lib/format-date';
import { GONE_REASONS } from './gone';
import type { InventoryRow } from './types';

/** Today where the owner is, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString('en-CA');

/** The days an item was used, one row a day. Never saved to the device, like the other private details. */
function useUses(itemId: string, enabled: boolean) {
  const { ownerId } = useAuth();
  const client = useQueryClient();
  const key = ['inventory_uses', ownerId, itemId];
  const [saving, setSaving] = useState(false);
  const { data } = useQuery({
    queryKey: key,
    enabled,
    queryFn: async () => {
      const read = await selectAllPages<{ used_on: string }>(
        (from, to) => supabase.from('inventory_uses').select('used_on', { count: 'exact' }).eq('item_id', itemId).order('used_on').range(from, to),
        (row) => row.used_on,
      );
      if (read.error) throw read.error;
      return read.data.map((row) => row.used_on);
    },
  });

  const toggleToday = async () => {
    if (!data || saving) return;
    const day = today();
    const had = data.includes(day);
    setSaving(true);
    try {
      const { error } = had
        ? await supabase.from('inventory_uses').delete().eq('item_id', itemId).eq('used_on', day)
        // A day already there, from another tab, is left as it is.
        : await supabase.from('inventory_uses').upsert({ item_id: itemId, used_on: day }, { onConflict: 'item_id,used_on', ignoreDuplicates: true });
      if (error) throw error;
      await client.cancelQueries({ queryKey: key });
      client.setQueryData<string[]>(key, (days) => days && [...days.filter((other) => other !== day), ...(had ? [] : [day])]);
      void client.invalidateQueries({ queryKey: key });
    } catch {
      toast.error('Could not save that use', { description: 'Nothing was changed.' });
    } finally {
      setSaving(false);
    }
  };

  return { days: data, saving, toggleToday };
}

/** What only the owner sees of an item, and its "Used today" button while it is owned. */
export function PrivateFacts({ item, lines }: {
  item: InventoryRow;
  /** The label and value pairs, given how often it was used; undefined until that is known. */
  lines: (uses: number | undefined) => [string, string][];
}) {
  const tracked = Boolean(item.forOwner) && !item.is_wishlist;
  const { days, saving, toggleToday } = useUses(item.id, tracked);
  const own = lines(tracked ? days?.length : undefined);
  const usable = tracked && !item.gone_on && days !== undefined;
  if (!own.length && !usable) return null;
  const used = Boolean(days?.includes(today()));

  return (
    <DetailSection label="Only you see this">
      <div className="space-y-2">
        {own.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {own.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="text-muted-foreground whitespace-nowrap">{label}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
        {usable && (
          <Button variant={used ? 'secondary' : 'outline'} aria-pressed={used} aria-disabled={saving} className="aria-disabled:opacity-50" onClick={() => void toggleToday()}>
            {used && <Check aria-hidden="true" />}
            Used today
          </Button>
        )}
      </div>
    </DetailSection>
  );
}

/** When and why an item went. The owner can also say so, or take it back. */
export function GoneStatus({ item, onUpdate }: {
  item: InventoryRow;
  onUpdate?: (updates: Partial<InventoryRow>) => unknown;
}) {
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  // The pressed button leaves the page; the one that takes its place gets the focus.
  // Holds gone_on as it was at the press, until the new one is on screen.
  const pressedAt = useRef<string | null | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (saving || pressedAt.current === undefined || pressedAt.current === (item.gone_on ?? null)) return;
    pressedAt.current = undefined;
    button.current?.focus();
  }, [item.gone_on, saving]);

  const save = async (gone_on: string | null, gone_reason: string | null) => {
    setSaving(true);
    pressedAt.current = item.gone_on ?? null;
    try {
      await onUpdate?.({ gone_on, gone_reason });
      setChoosing(false);
    } catch {
      // The save has already said it failed.
      pressedAt.current = undefined;
    } finally {
      setSaving(false);
    }
  };

  if (item.gone_on && item.gone_reason) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p>{GONE_REASONS[item.gone_reason]} on {formatDayMonth(item.gone_on, { withYear: true })}</p>
        {onUpdate && (
          <Button ref={button} variant="ghost" disabled={saving} onClick={() => void save(null, null)}>
            I have it again
          </Button>
        )}
      </div>
    );
  }

  if (!onUpdate || item.is_wishlist) return null;

  return (
    <div className="space-y-2">
      <Button ref={button} variant="ghost" className="text-muted-foreground" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
        No longer have it
      </Button>
      {choosing && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(GONE_REASONS).map(([reason, label]) => (
            <Button key={reason} variant="outline" disabled={saving} onClick={() => void save(today(), reason)}>
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
