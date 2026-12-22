import { useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import type { UserHoliday } from '@/lib/finance';
import { beginSave } from '@/lib/load-metrics';
import { getNormalizedHolidays } from '../../finance-calcs';
import { useFinanceData } from '../../FinanceDataContext';
import { buildBooking, contextWithout, rebuildBooking, type BookingContext, type BookingDraft } from './leave-model';

const DONE = { holiday: 'Leave booked', half: 'Leave booked', sick: 'Sick day recorded', birthday: 'Birthday day off booked' } as const;

/** Whether any change to leave is being saved, and how to say so. Each save writes the whole list, so a second built before the first is back would drop it. */
export type LeaveLock = readonly [saving: boolean, setSaving: (saving: boolean) => void];

/** What a booking is checked against, and the one way to save it. `editing` is taken out first, so an entry does not clash with itself. */
export function useBookLeave([saving, setSaving]: LeaveLock, editing?: UserHoliday) {
  const { toast } = useToast();
  const { settings, setSettings, saveDataToSupabase, holidayDefaults, fetchedBankHolidays } = useFinanceData();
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

  /** True once it is saved. */
  const save = async (draft: BookingDraft): Promise<boolean> => {
    if (saving) return false;
    const confirmed = beginSave('Finance');
    const seed = Date.now();
    const result = editing ? rebuildBooking(draft, ctx, seed, editing) : buildBooking(draft, ctx, seed);
    if ('title' in result) {
      toast({ title: result.title, description: result.description, variant: 'destructive' });
      return false;
    }
    const updated = { ...settings, holidaysByUser: result.holidays };
    setSaving(true);
    const saved = await saveDataToSupabase('settings', updated);
    setSaving(false);
    if (!saved) return false;
    confirmed();
    setSettings(current => current === settings ? updated : current);
    toast({ title: editing ? 'Booking updated' : DONE[draft.kind], description: `Recorded "${result.occasion}".${result.note}` });
    return true;
  };
  return { ctx, save };
}
