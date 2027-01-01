import { useState, type Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatDayMonth } from '@/lib/format-date';
import { dayBefore, seasonChoiceLabel, type Rewatch } from '../rewatch';
import { isCalendarDate, isOnOrBefore, todayLocal } from '../watched-when';

const SHOWN = 3;

/** "Watched again": what (a series only), then when. */
export function WatchedAgainMenu({
  choices,
  disabled,
  buttonRef,
  onPick,
}: {
  /** For a series, what may be logged, the likeliest first. Omitted for a film. */
  choices?: (number | null)[];
  disabled?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onPick: (watchedOn: string, seasonNumber: number | null) => void;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const today = todayLocal();
  const season = picked !== undefined && choices?.includes(picked) ? picked : choices?.[0] ?? null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setPicking(false);
      setDate('');
      setPicked(undefined);
    }
  };

  const pick = (watchedOn: string) => {
    handleOpenChange(false);
    onPick(watchedOn, season);
  };

  const trigger = (
    <Button
      ref={buttonRef}
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      className="h-8 px-3 text-xs [@media(pointer:coarse)]:h-auto [@media(pointer:coarse)]:min-h-11"
    >
      Watched again
    </Button>
  );

  const body = (
    <div className="flex flex-col gap-2">
      {choices && (choices.length > 1 ? (
        <Select value={String(season)} onValueChange={(value) => setPicked(value === 'null' ? null : Number(value))}>
          <SelectTrigger aria-label="What was watched again" className="min-h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((choice) => (
              <SelectItem key={String(choice)} value={String(choice)} className="min-h-11">{seasonChoiceLabel(choice)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p className="text-sm text-muted-foreground">{seasonChoiceLabel(season)}</p>
      ))}
      <Button type="button" variant="outline" className="justify-start" onClick={() => pick(today)}>Today</Button>
      <Button type="button" variant="outline" className="justify-start" onClick={() => pick(dayBefore(today))}>Yesterday</Button>
      {picking ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (isCalendarDate(date) && isOnOrBefore(date, today)) pick(date);
          }}
        >
          <label className="block space-y-1 text-xs text-muted-foreground">
            <span>Date watched</span>
            <Input type="date" value={date} max={today} autoFocus onChange={(event) => setDate(event.target.value)} className="min-h-11" />
          </label>
          <Button type="submit" className="w-full" disabled={!isCalendarDate(date) || !isOnOrBefore(date, today)}>Save</Button>
        </form>
      ) : (
        <Button type="button" variant="outline" className="justify-start" onClick={() => setPicking(true)}>Pick a date…</Button>
      )}
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent aria-describedby={undefined}>
          <DrawerHeader className="text-left">
            <DrawerTitle>Watched again</DrawerTitle>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-6">{body}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-64 p-2" aria-label="Watched again">{body}</PopoverContent>
    </Popover>
  );
}

const LINK = 'inline-flex min-h-6 cursor-pointer items-center rounded-md underline decoration-border underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground';

/** The first watch, where there is one to say, then each rewatch, newest first. */
export function RewatchDates({
  first,
  rewatches,
  disabled,
  onRemove,
}: {
  first?: string;
  /** Newest first. */
  rewatches: Rewatch[];
  disabled?: boolean;
  onRemove: (rewatch: Rewatch) => void;
}) {
  const [all, setAll] = useState(false);
  if (!first && rewatches.length === 0) return null;
  const shown = all ? rewatches : rewatches.slice(0, SHOWN);

  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      {first && <span>{first}{shown.length > 0 && <span aria-hidden="true"> ·</span>}</span>}
      {shown.map((rewatch, index) => {
        const what = rewatch.kind === 'show' ? `${seasonChoiceLabel(rewatch.seasonNumber)} ` : '';
        return (
          <span key={rewatch.id} className="inline-flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger className={LINK} disabled={disabled}>
                {what}again {formatDayMonth(rewatch.watchedOn, { withYear: true })}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem className="min-h-11" onSelect={() => onRemove(rewatch)}>Remove</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {index < shown.length - 1 && <span aria-hidden="true">·</span>}
          </span>
        );
      })}
      {!all && rewatches.length > SHOWN && (
        <button type="button" className={LINK} onClick={() => setAll(true)}>+ {rewatches.length - SHOWN} more</button>
      )}
    </p>
  );
}
