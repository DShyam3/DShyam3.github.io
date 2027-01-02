import { describe, expect, it } from 'vitest';
import { serviceArrivals } from './service-arrivals';
import type { WatchlistEvent } from './useWatchlistNews';

const today = new Date('2030-03-20T12:00:00');
const mine = new Set(['Netflix', 'BBC iPlayer']);

let nextId = 0;
const change = (from: string | null, to: string | null, day = '2030-03-18', extra: Partial<WatchlistEvent> = {}): WatchlistEvent => ({
  id: ++nextId,
  entity_type: 'movie',
  entity_id: 1,
  kind: 'platform_change',
  occurred_at: `${day}T09:00:00Z`,
  payload: { from, to },
  title: 'Example',
  poster: null,
  platform: to,
  ...extra,
});
const arrived = (...events: WatchlistEvent[]) => serviceArrivals(events, mine, today).map((event) => event.id);

describe('serviceArrivals', () => {
  it('takes a move from no tracked service', () => {
    for (const from of [null, 'Online']) {
      const event = change(from, 'Netflix');
      expect(arrived(event)).toEqual([event.id]);
    }
  });

  it('leaves out a move that may only be another service leaving', () => {
    expect(arrived(change('Disney+', 'BBC iPlayer'))).toEqual([]);
    expect(arrived(change('Paramount+', 'Netflix'))).toEqual([]);
    expect(arrived(change('Netflix', 'BBC iPlayer'))).toEqual([]);
    expect(arrived(change('BBC iPlayer', 'Netflix'))).toEqual([]);
    expect(arrived(change(null, 'Disney+'))).toEqual([]);
    expect(arrived(change('Netflix', 'Online'))).toEqual([]);
    expect(arrived(change(null, 'Netflix', '2030-03-18', { kind: 'status_change' }))).toEqual([]);
  });

  it('skips a title already on one of ours earlier in the window', () => {
    expect(arrived(change('Netflix', 'Online', '2030-03-15'), change('Online', 'Netflix'))).toEqual([]);
    const first = change(null, 'Netflix', '2030-03-10');
    expect(arrived(change(null, 'Netflix'), change('Netflix', null, '2030-03-12'), first)).toEqual([first.id]);
  });

  it('needs the title to still be there', () => {
    expect(arrived(change(null, 'Netflix', '2030-03-18', { platform: 'Online', platforms: [] }))).toEqual([]);
    const second = change(null, 'Netflix', '2030-03-18', { platform: 'Disney+', platforms: ['Disney+', 'Netflix'] });
    expect(arrived(second)).toEqual([second.id]);
  });

  it('covers the last 14 days, newest first', () => {
    const edge = change(null, 'Netflix', '2030-03-06');
    const newer = change(null, 'Netflix', '2030-03-19', { entity_id: 2 });
    const old = change(null, 'Netflix', '2030-03-05', { entity_id: 3 });
    expect(arrived(edge, old, newer)).toEqual([newer.id, edge.id]);
  });

  it('shows nothing while subscriptions are unknown', () => {
    expect(serviceArrivals([change(null, 'Netflix')], null, today)).toEqual([]);
  });
});
