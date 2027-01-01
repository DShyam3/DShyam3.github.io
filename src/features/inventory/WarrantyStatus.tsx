import { Clock } from '@/components/ui/icons';
import { Link, useLocation } from 'react-router-dom';
import { recordAddress } from '@/collections/record-address';
import { Button } from '@/components/ui/button';
import { ResponsivePopover } from '@/components/ui/responsive-popover';
import type { InventoryRow } from './types';
import { daysLeft, endingWarranties } from './warranty';

/**
 * The owner's view of warranties about to run out. Nothing when none is.
 * Render it for the owner only, with the rows that carry their private details.
 */
export function WarrantyStatus({ items }: { items: InventoryRow[] }) {
  const { search } = useLocation();
  const ending = endingWarranties(items, new Date());
  if (ending.length === 0) return null;

  const title = `${ending.length} ${ending.length === 1 ? 'warranty' : 'warranties'} ending`;

  return (
    // Opening an item changes the address, and the new key closes the list.
    <ResponsivePopover
      key={search}
      title={title}
      trigger={
        <Button variant="outline" className="h-11 gap-2">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          {title}
        </Button>
      }
    >
      <ul className="-mx-2 space-y-1">
        {ending.map(({ item, days }) => (
          <li key={item.id} className="min-w-0">
            <Link
              to={recordAddress('/inventory', item.id)}
              className="block min-h-11 rounded-md px-2 py-1 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="block break-words font-medium">{item.name}</span>
              <span className="block text-sm text-muted-foreground first-letter:uppercase">{daysLeft(days)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </ResponsivePopover>
  );
}
