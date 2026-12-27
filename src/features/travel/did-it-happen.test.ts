import { describe, expect, it } from 'vitest';
import { questionsToAsk } from './did-it-happen';
import type { TravelItinerary, TravelTrip } from './journal-types';

const TODAY = '2031-03-10';
const trip = (id: string, over: Partial<TravelTrip> = {}) =>
  ({ id, title: id, start_date: '2031-03-01', end_date: '2031-03-09', status: 'planned', ...over }) as TravelTrip;
const item = (id: string, over: Partial<TravelItinerary> = {}) =>
  ({ id, title: id, trip_id: null, start_date: '2031-03-05', end_date: null, start_time: null, status: 'planned', ...over }) as TravelItinerary;
const ids = (trips: TravelTrip[], items: TravelItinerary[] = []) => questionsToAsk(trips, items, TODAY).map(question => question.row.id);

describe('questionsToAsk', () => {
  it('asks only about planned, dated things that ended before today', () => {
    expect(ids([
      trip('yesterday'),
      trip('today', { end_date: TODAY }),
      trip('no-end', { end_date: null }),
      trip('undated', { start_date: null, end_date: null }),
      trip('done', { status: 'completed' }),
      trip('off', { status: 'cancelled' }),
    ])).toEqual(['yesterday', 'no-end']);
    expect(ids([], [item('landed'), item('overnight', { end_date: TODAY }), item('undated', { start_date: null })])).toEqual(['landed']);
    // Over the date line a flight can land the day before it leaves.
    expect(ids([], [item('leaves-today', { start_date: TODAY, end_date: '2031-03-09' })])).toEqual([]);
  });

  it('puts the most recent first, and a trip before its own flights', () => {
    expect(ids(
      [trip('older', { end_date: '2031-02-02' }), trip('lisbon')],
      [item('out', { trip_id: 'lisbon', start_date: '2031-03-01' }), item('back', { trip_id: 'lisbon', start_date: '2031-03-09' }), item('loose'), item('orphan', { trip_id: 'gone', start_date: '2031-01-01' })],
    )).toEqual(['lisbon', 'back', 'out', 'loose', 'older', 'orphan']);
  });
});
