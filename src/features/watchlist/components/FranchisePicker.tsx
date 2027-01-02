import { useId, useState } from 'react';
import { Check, ChevronDown, Plus } from '@/components/ui/icons';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';

const MAX_NAME = 80;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Picks a franchise from the library's names, or names a new one, in the
 * site's own menu: a `<datalist>` opens the browser's unthemed one.
 */
export function FranchisePicker({ label, placeholder, options, taken = [], current, note, searchPlaceholder, disabled, onPick, className, noun = 'franchise' }: {
  /** Accessible name of the trigger. */
  label: string;
  /** Shown on the trigger when nothing is picked. */
  placeholder: string;
  options: readonly string[];
  /** Names not offered and not to be added again, in any letter case. */
  taken?: readonly string[];
  /** The value shown on the trigger and ticked in the list. */
  current?: string | null;
  /** One line above the list, e.g. where `current` comes from. */
  note?: string;
  /** The search field's hint; by default it reads as a move once `current` is set. */
  searchPlaceholder?: string;
  disabled?: boolean;
  onPick: (name: string) => void;
  className?: string;
  /** What a name stands for. */
  noun?: 'franchise' | 'list';
}) {
  const [open, setOpen] = useState(false);
  const noteId = useId();
  // Kept when the list closes without a pick, so a stray tap loses nothing.
  const [search, setSearch] = useState('');
  const typed = search.trim();
  const isTaken = typed.length > 0 && taken.some((name) => same(name, typed));
  const canCreate = typed.length > 0 && !isTaken && !options.some((name) => same(name, typed));
  const pick = (name: string) => {
    setOpen(false);
    setSearch('');
    onPick(name);
  };
  return (
    // Modal: inside the phone's drawer, which locks scrolling to itself, a
    // non-modal list could not be scrolled.
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          disabled={disabled}
          className={cn(
            'flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
        >
          <span className={cn('min-w-0 truncate', !current && 'text-muted-foreground')}>{current || placeholder}</span>
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} className="w-[max(var(--radix-popover-trigger-width),16rem)] max-w-[calc(100vw-2rem)] p-0">
        <Command className="rounded-md">
          <CommandInput
            value={search}
            onValueChange={(value) => setSearch(value.slice(0, MAX_NAME))}
            placeholder={searchPlaceholder ?? (current ? `Move to another ${noun}…` : `Find or name a ${noun}…`)}
            aria-label={`${label}: find or name a ${noun}`}
            aria-describedby={note ? noteId : undefined}
            className="text-base sm:text-sm"
          />
          {note && <p id={noteId} className="border-b border-border/50 px-3 py-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{note}</p>}
          <CommandList className="max-h-64 space-y-0 p-1">
            {!canCreate && <CommandEmpty>{isTaken ? 'Already on this title.' : `No ${noun}s yet. Type a name to add one.`}</CommandEmpty>}
            {canCreate && (
              // Valued as typed, so it outranks longer names it prefixes:
              // Enter saves what was typed, as the old field did.
              <CommandItem forceMount value={typed} onSelect={() => pick(typed)} className={ITEM}>
                <span className="min-w-0 [overflow-wrap:anywhere]">Add “{typed}”</span>
                <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
              </CommandItem>
            )}
            {options.map((name) => (
              <CommandItem key={name} value={name} onSelect={() => pick(name)} className={ITEM}>
                <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                {name === current && <Check aria-hidden="true" className="h-4 w-4 shrink-0" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// The Select menu's item look, rather than the command dock's bordered cards.
const ITEM = 'min-h-8 gap-2 rounded-sm border-0 bg-transparent px-2 py-1 text-sm data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [@media(pointer:coarse)]:min-h-11';
