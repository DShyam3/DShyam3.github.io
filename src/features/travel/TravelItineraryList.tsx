import { useId } from 'react';
import {
  BedDouble,
  Bus,
  Car,
  ChevronDown,
  ChevronRight,
  Plane,
  Ship,
  Ticket,
  TrainFront,
} from '@/components/ui/icons';
import { formatDayMonth } from '@/lib/format-date';
import { cn } from '@/lib/utils';
import { groupByYear } from './journal-flights';
import type { TravelItinerary } from './journal-types';

const kindIcon = { flight: Plane, train: TrainFront, ferry: Ship, bus: Bus, drive: Car, stay: BedDouble, activity: Ticket };

interface RowsProps {
  items: TravelItinerary[];
  selectedId: string | null;
  onSelect: (item: TravelItinerary) => void;
  withYear?: boolean;
}

export function ItineraryRows({ items, selectedId, onSelect, withYear = true }: RowsProps) {
  return <ul className="min-w-0 divide-y divide-border/50">{items.map(item => {
    const Icon = kindIcon[item.kind];
    const selected = item.id === selectedId;
    const route = item.origin && item.destination ? `${item.origin} → ${item.destination}` : '';
    // Imported titles already end in the route. Give it one place in the row.
    const label = route && item.title.endsWith(route) ? item.title.slice(0, -route.length).trim() : item.title;
    return <li key={item.id}>
      <button type="button" aria-current={selected ? 'true' : undefined} onClick={() => onSelect(item)}
        className={cn('journal-entry grid w-full min-h-11 grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-2 rounded-sm px-1 py-3 text-left text-sm sm:gap-4 sm:px-3', selected && 'bg-accent')}>
        <span className={cn('text-xs tabular-nums text-muted-foreground', withYear ? 'w-16 sm:w-24' : 'w-14')}>
          {formatDayMonth(item.start_date, { withYear }) || 'No date'}
        </span>
        <Icon className="h-4 w-4 text-[hsl(var(--sky))]" aria-hidden="true" />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
          <span className="sr-only">{item.kind}</span>
          <span className={cn('min-w-0 font-bold', item.status === 'cancelled' && 'text-muted-foreground line-through')}>{route || label}</span>
          {route && label && <span className="min-w-0 text-xs text-muted-foreground">{label}</span>}
          {item.start_time && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{item.start_time.slice(0, 5)}</span>}
          {item.status !== 'completed' && <span className="text-xs text-muted-foreground">{item.status === 'planned' ? 'Planned' : 'Cancelled'}</span>}
        </span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </button>
    </li>;
  })}</ul>;
}

interface LogProps extends Omit<RowsProps, 'withYear'> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ItineraryLog({ items, selectedId, onSelect, open, onOpenChange }: LogProps) {
  const id = useId();
  const groups = groupByYear(items);
  const years = groups.map(group => group.year).filter(year => year !== 'Undated');
  const span = years.length === 0 ? '' : years[0] === years[years.length - 1] ? ` · ${years[0]}` : ` · ${years[0]}–${years[years.length - 1]}`;
  groups.sort((a, b) => a.year === 'Undated' ? 1 : b.year === 'Undated' ? -1 : b.year.localeCompare(a.year));
  const noun = items.every(item => item.kind === 'flight') ? 'flight' : 'item';
  return <div>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => onOpenChange(!open)}
      className="journal-entry flex min-h-11 w-full items-center justify-between gap-2 rounded-sm bg-secondary/60 px-3 py-2 text-left text-sm">
      <span><strong>{items.length} {noun}{items.length === 1 ? '' : 's'}</strong>{span}</span>
      <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground', open && 'rotate-180')} aria-hidden="true" />
    </button>
    <div id={id} hidden={!open}>
      {open && groups.map(group => <div key={group.year} role="group" aria-labelledby={`${id}-${group.year}`}
        className="grid grid-cols-1 min-w-0 gap-x-4 border-b border-border py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <h4 id={`${id}-${group.year}`} className="flex flex-wrap items-baseline gap-x-2 px-1 py-2 text-lg font-bold tabular-nums sm:pl-3">
          {group.year}<span className="text-xs font-normal text-muted-foreground">({group.items.length})</span>
        </h4>
        <ItineraryRows items={group.items} selectedId={selectedId} onSelect={onSelect} withYear={false} />
      </div>)}
    </div>
  </div>;
}
