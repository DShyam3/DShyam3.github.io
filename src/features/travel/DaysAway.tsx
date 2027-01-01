import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toISODate } from '@/lib/finance/dates';
import { travelDays } from '@/lib/finance/travel-days';
import { travelJournalQuery } from './useTravelJournal';
import type { TravelTrip } from './journal-types';

const count = (value: number) => value.toLocaleString('en-GB');
const link = 'inline-flex min-h-11 items-center gap-1 rounded text-sm font-bold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring';

function useLocalDate() {
  const [today, setToday] = useState(() => toISODate(new Date()));
  useEffect(() => {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const update = () => setToday(toISODate(new Date()));
    const timer = window.setTimeout(update, tomorrow.getTime() - now.getTime());
    window.addEventListener('focus', update);
    return () => { clearTimeout(timer); window.removeEventListener('focus', update); };
  }, [today]);
  return today;
}

export function DaysAway({ trips }: { trips: TravelTrip[] }) {
  const today = useLocalDate();
  const { away, thisYear, undated } = travelDays(trips, today);
  return <section aria-label="Days away from home" className="border-y border-border py-3">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <strong className="text-3xl tabular-nums">{count(away)}</strong> {away === 1 ? 'day' : 'days'} away
      </h3>
      <span className="text-sm tabular-nums">{count(thisYear)} in {today.slice(0, 4)}</span>
      <Link className={link + ' sm:ml-auto'} to="/?view=biography">Life in days <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">Completed trips including UK stays. Departure and return count, overlapping dates count once. Flights alone don’t count.</p>
    {undated > 0 && <p className="mt-1 text-sm">{count(undated)} completed {undated === 1 ? 'trip needs' : 'trips need'} both dates to count.</p>}
  </section>;
}

export function LifeInDays({ owner }: { owner: string }) {
  const today = useLocalDate();
  const key = 'travel-birthday-' + owner;
  const [saved, setSaved] = useState(() => {
    try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
  });
  const [date, setDate] = useState(saved);
  const [error, setError] = useState(false);
  const journal = useQuery(travelJournalQuery(owner, true));
  const { daysAlive, lifetimeAway, percentAway, away } = travelDays(
    journal.data?.trips.filter(trip => trip.owner_id === owner) ?? [], today, date,
  );
  function remember(value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      setSaved(value);
      setError(false);
    } catch { setError(true); }
  }
  return <section aria-label="Life in days" className="clear-both mt-5 space-y-2 border-t border-border pt-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h3 className="font-bold">Life in days</h3>
      <Link to="/travel?view=trips" className={link}>Trips &amp; memories <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </div>
    <div className="flex flex-wrap gap-x-8 gap-y-2 tabular-nums" aria-live="polite">
      {daysAlive !== null && <div><strong className="block text-2xl">{count(daysAlive)}</strong>days alive</div>}
      {journal.isError ? <p role="alert">Trip dates unavailable. <Button variant="outline" onClick={() => void journal.refetch()}>Retry</Button></p>
        : !journal.data ? <p>Loading trips…</p> : <>
          <div><strong className="block text-2xl">{count(lifetimeAway ?? away)}</strong>recorded days away</div>
          {percentAway !== null && <div><strong className="block text-2xl">{percentAway.toLocaleString('en-GB', { maximumFractionDigits: 2 })}%</strong>of calendar days since birth</div>}
        </>}
    </div>
    <details>
      <summary className="min-h-11 cursor-pointer rounded py-3 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring">{saved ? 'Manage birth date' : 'Calculate from your birth date'}</summary>
      <p className="text-xs text-muted-foreground">Only used here. Remembering saves your birth date in this browser on this device.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0">Birth date
          <Input className="h-11" name="birthday" autoComplete="off" type="date" min="0001-01-01" max={today} value={date} onChange={e => setDate(e.target.value)} />
        </label>
        {date !== saved && daysAlive !== null && <Button onClick={() => remember(date)}>Remember on this device</Button>}
        {(saved || date) && <Button variant="outline" onClick={() => { remember(''); setDate(''); }}>{saved ? 'Forget birth date' : 'Clear'}</Button>}
      </div>
      {date && daysAlive === null && <p role="alert">Enter a valid date no later than today.</p>}
      {error && <p role="alert">Browser storage unavailable. Your saved preference could not be changed.</p>}
    </details>
  </section>;
}
