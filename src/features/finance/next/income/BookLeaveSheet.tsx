import { useMemo, useState } from 'react';
import { beginSave } from '@/lib/load-metrics';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { suggestBetterNearbyDates, type UserHoliday } from '@/lib/finance';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { getNormalizedHolidays } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import {
  bookingPreview,
  buildBooking,
  contextWithout,
  daysLabel,
  describeRange,
  rebuildBooking,
  shortDate,
  type BookingContext,
  type BookingDraft,
  type BookingKind,
} from './leave-model';

const KINDS: { key: BookingKind; label: string }[] = [
  { key: 'holiday', label: 'Leave' },
  { key: 'half', label: 'Half day' },
  { key: 'sick', label: 'Sick' },
  { key: 'birthday', label: 'Birthday' },
];

const CHOICE = 'inline-flex min-h-11 flex-1 items-center justify-center rounded-lg px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-fills the form; nothing is saved until Save is pressed. */
  initial: Partial<BookingDraft>;
  /** Allowance not yet booked, before this booking. */
  remaining: number;
  /** A booked entry being changed; saving replaces it. */
  editing?: UserHoliday;
}

/** Books leave, a half day, sick leave or the birthday day off. Mount it with a new `key` per opening so the form starts from `initial`. */
export function BookLeaveSheet({ open, onOpenChange, initial, remaining, editing }: Props) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const { settings, setSettings, saveDataToSupabase, holidayDefaults, fetchedBankHolidays } = useFinanceData();
  const [draft, setDraft] = useState<BookingDraft>({
    kind: 'holiday', start: '', end: '', halfDay: 'am', occasion: '', useBirthday: false, ...initial,
  });
  const patch = (p: Partial<BookingDraft>) => setDraft(d => ({ ...d, ...p }));

  const ctx = useMemo<BookingContext>(() => {
    const all: BookingContext = {
      existing: getNormalizedHolidays(settings, holidayDefaults),
    region: settings.ukRegion || 'england-and-wales',
    fetchedBankHolidays,
    birthdayEnabled: !!settings.birthdayLeaveEnabled,
    birthdayRule: settings.birthdayLeaveRule || 'within_week',
    birthday: settings.birthdayMonth && settings.birthdayDay ? { month: settings.birthdayMonth, day: settings.birthdayDay } : null,
    };
    return editing ? contextWithout(all, editing.id) : all;
  }, [settings, holidayDefaults, fetchedBankHolidays, editing]);
  const preview = useMemo(() => bookingPreview(draft, ctx), [draft, ctx]);
  const nearbyTip = useMemo(() => {
    if (draft.kind !== 'holiday' || !preview.valid || preview.workingDays === 0) return null;
    return suggestBetterNearbyDates({
      startDate: draft.start,
      endDate: draft.end,
      region: ctx.region,
      bankHolidays: ctx.fetchedBankHolidays,
      existingHolidays: ctx.existing,
    });
  }, [draft.kind, draft.start, draft.end, preview.valid, preview.workingDays, ctx]);

  const single = draft.kind === 'half' || draft.kind === 'birthday';
  const setStart = (start: string) => patch({ start, ...(single || draft.end < start ? { end: start } : {}) });
  const setKind = (kind: BookingKind) =>
    patch({ kind, ...(kind === 'half' || kind === 'birthday' ? { end: draft.start } : {}), ...(kind !== 'holiday' ? { useBirthday: false } : {}) });

  const save = async () => {
    if (saving) return;
    const confirmed = beginSave('Finance');
    const seed = Date.now();
    const result = editing ? rebuildBooking(draft, ctx, seed, editing) : buildBooking(draft, ctx, seed);
    if ('title' in result) {
      toast({ title: result.title, description: result.description, variant: 'destructive' });
      return;
    }
    const updated = { ...settings, holidaysByUser: result.holidays };
    setSaving(true);
    const saved = await saveDataToSupabase('settings', updated);
    setSaving(false);
    if (!saved) return;
    confirmed();
    setSettings(current => current === settings ? updated : current);
    toast({ title: editing ? 'Booking updated' : draft.kind === 'sick' ? 'Sick day recorded' : draft.kind === 'birthday' ? 'Birthday day off booked' : 'Leave booked', description: `Recorded "${result.occasion}".${result.note}` });
    onOpenChange(false);
  };

  const charge = preview.charged;
  const label = single ? 'Day' : 'First day';
  const field = 'flex flex-col gap-2 text-xs text-muted-foreground';

  return (
    <Sheet open={open} onOpenChange={next => { if (!saving) onOpenChange(next); }}>
      <SheetContent className="flex w-full flex-col gap-4 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{editing ? 'Edit booking' : 'Book leave'}</SheetTitle>
          <SheetDescription>{editing ? 'Change it and Save. Nothing changes until you do.' : 'Pick the dates and Save. Nothing is booked until you do.'}</SheetDescription>
        </SheetHeader>

        <div role="radiogroup" aria-label="Kind" className="flex gap-1 rounded-xl bg-muted p-1">
          {KINDS.map(k => (
            <button
              key={k.key}
              type="button"
              role="radio"
              aria-checked={draft.kind === k.key}
              onClick={() => setKind(k.key)}
              className={cn(CHOICE, draft.kind === k.key ? 'bg-card font-bold text-foreground shadow-sm' : 'text-muted-foreground')}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div className={cn('grid gap-3', single ? 'grid-cols-1' : 'grid-cols-2')}>
          <label className={field}>
            {label}
            <Input type="date" value={draft.start} onChange={e => setStart(e.target.value)} className="min-h-11" />
          </label>
          {!single && (
            <label className={field}>
              Last day
              <Input type="date" value={draft.end} min={draft.start} onChange={e => patch({ end: e.target.value })} className="min-h-11" />
            </label>
          )}
        </div>

        {draft.kind === 'half' && (
          <div role="radiogroup" aria-label="Which half" className="flex gap-1 rounded-xl bg-muted p-1">
            {(['am', 'pm'] as const).map(h => (
              <button
                key={h}
                type="button"
                role="radio"
                aria-checked={draft.halfDay === h}
                onClick={() => patch({ halfDay: h })}
                className={cn(CHOICE, draft.halfDay === h ? 'bg-card font-bold text-foreground shadow-sm' : 'text-muted-foreground')}
              >
                {h === 'am' ? 'Morning' : 'Afternoon'}
              </button>
            ))}
          </div>
        )}

        <label className={field}>
          Occasion (optional)
          <Input value={draft.occasion} onChange={e => patch({ occasion: e.target.value })} placeholder="Leave" maxLength={80} className="min-h-11" />
        </label>

        <div className="flex flex-col gap-2 rounded-xl bg-muted p-4">
          <div className="flex items-baseline justify-between gap-3">
            <DotMatrixText text="DAYS COUNTED" size="xs" />
            <b className="text-xl tabular-nums">{daysLabel(charge)}</b>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {preview.valid ? describeRange(preview) : 'Pick the dates to see what they count.'}
            {draft.kind === 'sick' && ' Sick days are never taken from your leave.'}
          </p>
        </div>

        {nearbyTip && (
          <div className="flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <b className="text-foreground">Better dates nearby</b>
                <span className="text-muted-foreground">
                  {nearbyTip.reason} ({shortDate(nearbyTip.breakStartDate)} – {shortDate(nearbyTip.breakEndDate)}).
                </span>
              </div>
              <button
                type="button"
                onClick={() => patch({ start: nearbyTip.startDate, end: nearbyTip.endDate })}
                className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-primary px-3 text-xs font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Use dates
              </button>
            </div>
          </div>
        )}

        {draft.kind === 'holiday' && preview.eligibleBirthday && !preview.coveredBirthday && (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border p-4 text-sm">
            <Checkbox
              checked={draft.useBirthday}
              onCheckedChange={v => patch({ useBirthday: v === true })}
              className="mt-1"
              aria-label="Use your birthday day off"
            />
            <span className="flex flex-col gap-1">
              <b>Use your birthday day off for one of these days</b>
              <span className="text-xs text-muted-foreground">
                {shortDate(preview.eligibleBirthday)} is covered by your birthday rule. Saves 1 day of leave.
              </span>
            </span>
          </label>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <span className="text-xs text-muted-foreground">{daysLabel(Math.max(0, remaining - charge))} left after this</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || !preview.valid}
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              Save{charge > 0 ? ` ${daysLabel(charge)}` : ''}
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
