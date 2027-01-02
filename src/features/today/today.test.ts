import { describe, expect, it } from 'vitest';
import type { InventoryRow } from '@/features/inventory/types';
import type { TravelJournal } from '@/features/travel/journal-types';
import type { CalendarEvent } from '@/features/watchlist/calendar';
import type { TonightPick } from '@/features/watchlist/tonight-picker';
import { nextTrip } from './next-trip';
import { toDos } from './to-do';
import { tonightOf } from './tonight-title';

const now = new Date(2027, 2, 10, 12);
const trip = (id: string, title: string, start_date: string, end_date: string, status = 'planned') => ({ id, title, start_date, end_date, status });
const journal = (parts: object) => ({ trips: [], visits: [], memories: [], itinerary: [], ...parts }) as unknown as TravelJournal;

describe('what needs doing', () => {
  it('says nothing for lists that are empty or not read', () => {
    expect(toDos({}, now)).toEqual([]);
    expect(toDos({ journal: journal({}), items: [], links: [], checks: [], jobs: null }, now)).toEqual([]);
  });

  it('names one past plan, and counts several', () => {
    const one = journal({ trips: [trip('a', 'Lisbon', '2027-03-01', '2027-03-04')] });
    expect(toDos({ journal: one }, now)).toMatchObject([{ title: 'Did Lisbon happen?', detail: 'Travel · 1 Mar 2027' }]);
    const two = journal({ trips: [...one.trips, trip('b', 'Porto', '2027-02-01', '2027-02-03')] });
    expect(toDos({ journal: two }, now)).toMatchObject([{ title: '2 past plans to confirm', detail: 'Travel · Lisbon first' }]);
  });

  it('lists a warranty with its item, a link that stays down, and a job that failed but not one switched off', () => {
    const job = { schedule: '0 3 * * *', evidence: null, duration_ms: null, items: null, started_at: '2027-03-10T03:00:00Z' };
    expect(toDos({
      items: [{ id: 'k', name: 'Kettle', warranty_ends_on: '2027-03-11' }] as unknown as InventoryRow[],
      links: [{ id: 'l', name: 'Old blog', url: 'https://example.com', created_at: '' }],
      checks: [{ link_id: 'l', url: 'https://example.com', checked_at: '', check_status: 404, check_error: null, check_failures: 3, failing_since: null }],
      jobs: [{ ...job, job: 'news-sync', active: true, outcome: 'failed' }, { ...job, job: 'api-usage-rollup', active: false, outcome: 'failed' }],
    }, now)).toEqual([
      { key: 'warranty:k', title: 'Kettle', detail: 'Warranty · 1 day left', to: '/inventory?open=k' },
      { key: 'links', title: 'Old blog does not open', detail: 'Links', to: '/links?open=l' },
      { key: 'jobs', title: 'News did not finish', detail: 'Dev Status', to: '/dev' },
    ]);
  });
});

describe('the next trip', () => {
  it('leaves out one that is over', () => {
    expect(nextTrip(journal({ trips: [trip('a', 'Lisbon', '2027-03-01', '2027-03-04', 'completed')] }), now)).toBeNull();
  });

  it('carries its next booking, not one already past or called off', () => {
    const booking = (title: string, start_date: string, start_time: string | null, status = 'planned') => ({ trip_id: 'a', title, start_date, start_time, status });
    expect(nextTrip(journal({
      trips: [trip('a', 'Oslo', '2027-03-09', '2027-03-14')],
      itinerary: [booking('Flight out', '2027-03-09', '08:00:00'), booking('Museum', '2027-03-11', '15:00:00'), booking('Ferry', '2027-03-11', '09:30:00'), booking('Sauna', '2027-03-10', '18:00:00', 'cancelled')],
    }), now)).toMatchObject({ label: 'Current trip', title: 'Oslo', line: expect.stringContaining('Day 2 of 6'), booking: { title: 'Ferry', when: '11 Mar, 09:30' } });
  });

  it('passes over one from earlier today, and keeps one with no time', () => {
    const booking = (title: string, start_time: string | null) => ({ trip_id: 'a', title, start_date: '2027-03-10', start_time, status: 'planned' });
    const on = (...itinerary: object[]) => nextTrip(journal({ trips: [trip('a', 'Oslo', '2027-03-09', '2027-03-14')], itinerary }), now)?.booking?.title;
    expect(on(booking('Breakfast', '08:00:00'), booking('Dinner', '19:30:00'))).toBe('Dinner');
    expect(on(booking('Breakfast', '08:00:00'), booking('Hotel', null))).toBe('Hotel');
  });
});

it('puts what is planned for today before the pick, and never one not out yet', () => {
  const plan = (date: string, unreleased = false) => ({ kind: 'plan', date, label: 'S1 E2', item: { id: 'plan' }, unreleased }) as unknown as CalendarEvent;
  const pick = { item: { id: 'pick' }, reason: 'S2E1 next' } as unknown as TonightPick;
  expect(tonightOf([plan('2027-03-11'), plan('2027-03-10')], pick, '2027-03-10')).toMatchObject({ item: { id: 'plan' }, detail: 'Planned · S1 E2' });
  expect(tonightOf([plan('2027-03-10', true)], pick, '2027-03-10')).toMatchObject({ item: { id: 'pick' }, detail: 'S2E1 next' });
  const seen = { ...plan('2027-03-10'), item: { id: 'plan', watched: true } } as unknown as CalendarEvent;
  expect(tonightOf([seen], pick, '2027-03-10')).toMatchObject({ item: { id: 'pick' } });
  expect(tonightOf([], undefined, '2027-03-10')).toBeNull();
});
