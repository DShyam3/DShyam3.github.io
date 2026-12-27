import { describe, expect, it } from 'vitest';
import { buildTravelBackup, enrichmentPatch, importedRowMatches, looksLikeSameFlight, parseTravelCsv, parseTravelIcs, planImportChoice, validateTravelBackup } from './journal-import';
import type { TravelJournal, TravelItinerary } from './journal-types';

const owner = '11111111-1111-4111-8111-111111111111';
const tripId = '22222222-2222-4222-8222-222222222222';
const visitId = '33333333-3333-4333-8333-333333333333';
const memoryId = '44444444-4444-4444-8444-444444444444';
const base = { owner_id: owner, created_at: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z', is_public: false };
const city = { country_code: 'GB', city_key: 'GB:51.5000,-0.1000', city_name: 'London' };
function backup(): TravelJournal {
  return {
    trips: [{ ...base, id: tripId, title: 'Autumn trip', start_date: '2026-10-01', end_date: '2026-10-02', status: 'completed', notes: '' }],
    visits: [{ ...base, ...city, id: visitId, trip_id: tripId, start_date: '2026-10-01', end_date: '2026-10-02', status: 'confirmed', notes: '' }],
    memories: [{ ...base, ...city, id: memoryId, trip_id: tripId, visit_id: visitId, kind: 'photo', title: 'River walk', body: '', category: '', photo_path: `${owner}/55555555-5555-4555-8555-555555555555.jpg`, link_url: '/photos', is_cover: true, sort_order: 0 }],
    itinerary: [],
  };
}
const calendar = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\n${body}\r\nEND:VEVENT\r\nEND:VCALENDAR`;
// Synthetic columns matching the owner-supplied export; no personal rows are stored here.
const flightyHeaders = 'Date,Airline,Flight,From,To,Dep Terminal,Dep Gate,Arr Terminal,Arr Gate,Canceled,Diverted To,Gate Departure (Scheduled),Gate Departure (Actual),Take off (Scheduled),Take off (Actual),Landing (Scheduled),Landing (Actual),Gate Arrival (Scheduled),Gate Arrival (Actual),Aircraft Type Name,Tail Number,PNR,Seat,Seat Type,Cabin Class,Flight Reason,Notes,Flight Flighty ID,Airline Flighty ID,Departure Airport Flighty ID,Arrival Airport Flighty ID,Diverted To Airport Flighty ID,Aircraft Type Flighty ID';
function flighty(overrides: Record<string, string> = {}) {
  const row: Record<string, string> = { Date: '2026-10-01', Airline: 'ZZ', Flight: '123', From: 'AAA', To: 'BBB', Canceled: 'false', 'Gate Departure (Scheduled)': '2026-10-01T22:30', 'Gate Arrival (Scheduled)': '2026-10-02T01:15', 'Gate Departure (Actual)': '2026-10-01T22:32:45', PNR: 'SENSITIVE', Seat: '12A', Notes: 'Do not import me', 'Flight Flighty ID': 'synthetic-flight-1', ...overrides };
  return `${flightyHeaders}\n${flightyHeaders.split(',').map(header => row[header] ?? '').join(',')}`;
}

describe('travel CSV import', () => {
  it('parses the supplied Flighty column shape using scheduled local times, captures Wrapped metadata, and strips sensitive fields', () => {
    const parsed = parseTravelCsv(flighty({
      'Gate Arrival (Actual)': '2026-10-02T01:35:00',
      'Aircraft Type Name': 'Airbus A350-1000',
      'Cabin Class': 'Economy',
    }));
    expect(parsed.issues).toEqual([]);
    expect(parsed.rows[0]).toMatchObject({
      kind: 'flight',
      title: 'ZZ 123 AAA → BBB',
      start_date: '2026-10-01',
      end_date: '2026-10-02',
      start_time: '22:30',
      end_time: '01:15',
      time_zone: null,
      carrier: 'ZZ',
      service_number: 'ZZ 123',
      vehicle_type: 'Airbus A350-1000',
      cabin: 'Economy',
      seat: '12A',
      delay_minutes: 20,
      status: 'planned',
      is_public: false,
      source_key: 'flighty:synthetic-flight-1',
    });
    expect(JSON.stringify(parsed.rows)).not.toMatch(/SENSITIVE|Do not import me|22:32/);
  });
  it('computes a non-destructive metadata enrichment patch for already-saved flights', () => {
    const parsed = parseTravelCsv(flighty({ 'Aircraft Type Name': 'Boeing 787-9', 'Cabin Class': 'Business', 'Gate Arrival (Actual)': '2026-10-02T01:10:00' }));
    const existing = { ...base, id: memoryId, ...parsed.rows[0], carrier: null, vehicle_type: null, cabin: null, seat: null, delay_minutes: null, status: 'completed' } as TravelItinerary;
    const patch = enrichmentPatch(existing, parsed.rows[0]);
    expect(patch).toEqual({ carrier: 'ZZ', vehicle_type: 'Boeing 787-9', cabin: 'Business', seat: '12A', delay_minutes: -5 });
    expect(enrichmentPatch({ ...existing, ...patch }, parsed.rows[0])).toBeNull();
  });
  it('keeps cancellation and refuses unresolved diversions', () => {
    expect(parseTravelCsv(flighty({ Canceled: 'true' })).rows[0].status).toBe('cancelled');
    expect(parseTravelCsv(flighty({ 'Diverted To': 'CCC' })).issues[0].message).toContain('Diverted');
  });
  it('permits flight arrival on an earlier local date without inventing UTC', () => {
    const result = parseTravelCsv(flighty({ 'Gate Arrival (Scheduled)': '2026-09-30T23:15' }));
    expect(result.rows[0].end_date).toBe('2026-09-30');
    expect(result.rows[0].arrival_time_zone).toBeNull();
    expect(parseTravelCsv('date,title,endDate\n2026-10-02,Walk,2026-10-01').rows).toEqual([]);
  });
  it('supports quoted newlines, escaped quotes and explicit mapping', () => {
    const result = parseTravelCsv('Day,What\n2026-01-01,"Museum, then\n""coffee"""', { date: 'Day', title: 'What' });
    expect(result.rows[0].title).toBe('Museum, then\n"coffee"');
    expect(result.rows[0].kind).toBe('activity');
  });
  it('reads trains and buses from a type column, and asks for one rather than calling them flights', () => {
    const kinds = (csv: string) => parseTravelCsv(csv).rows.map(row => row.kind);
    expect(kinds('Date,Type,From,To\n2026-01-01,Train,London,Paris\n2026-01-02,coach,Paris,Lyon\n2026-01-03,Flight,Lyon,London')).toEqual(['train', 'bus', 'flight']);
    expect(kinds('Date,Type,Title\n2026-01-01,Hotel,Example Inn')).toEqual(['stay']);
    expect(kinds('Date,Type,Title,From\n2026-01-01,activity,Museum,Paris\n2026-01-01,activity,Dinner,Paris')).toHaveLength(2);
    const unclear = parseTravelCsv('Date,Carrier,Number,From,To\n2026-01-01,Example Rail,9024,London,Paris');
    expect(unclear.rows).toEqual([]);
    expect(unclear.issues[0].message).toContain('Type column');
    expect(parseTravelCsv('Date,Type,Title\n2026-01-01,Hovercraft,Crossing').issues[0].message).toContain('Hovercraft');
    // An airline, an airport or a flight number still say flight, under the identity earlier imports saved.
    // Station codes look the same, so codes are asked about too.
    expect(kinds('Date,From,To\n2026-01-01,KGX,YRK')).toEqual([]);
    expect(kinds('Date,Title,From,To\n2026-01-01,KGX to YRK,KGX,YRK')).toEqual([]);
    expect(kinds('Date,Airline,Flight,From,To\n2026-01-01,,,AAA,BBB')).toEqual(['flight']);
    expect(kinds('Date,From,Arrival Airport\n2026-01-01,AAA,BBB')).toEqual(['flight']);
    expect(kinds('Date,Departure Airport,To\n2026-01-01,AAA,BBB')).toEqual(['flight']);
    expect(kinds('Date,Type,From,To\n2026-01-01,Flight,AAA,BBB')).toEqual(['flight']);
    expect(parseTravelCsv('Date,Airline,Flight,From,To\n2026-01-01,ZZ,12,Exampleton,Sampleville').rows[0])
      .toMatchObject({ kind: 'flight', source_key: 'csv:["2026-01-01","ZZ","12","Exampleton","Sampleville",""]' });
  });
  it('does not silently repair malformed CSV, dates, times or column counts', () => {
    expect(() => parseTravelCsv('date,title\n2026-01-01,"open')).toThrow();
    expect(() => parseTravelCsv('date,date\n2026-01-01,x')).toThrow();
    expect(parseTravelCsv('date,title\n2026-02-30,Walk').issues).toHaveLength(1);
    expect(parseTravelCsv('date,title\n2026-99-30,Walk').issues).toHaveLength(1);
    expect(parseTravelCsv('date,title,startTime\n2026-01-01,Walk,25:00').issues).toHaveLength(1);
    expect(parseTravelCsv('date,title\n2026-01-01,Walk,Extra').issues).toHaveLength(1);
  });
  it('deduplicates source identities and recognises changes without overwriting', () => {
    const parsed = parseTravelCsv('date,title,id\n2026-01-01,Walk,one\n2026-01-02,Walk,one');
    expect(parsed.rows).toHaveLength(1); expect(parsed.issues).toHaveLength(1);
    const stored = { ...base, id: memoryId, ...parsed.rows[0] } as TravelItinerary;
    expect(importedRowMatches(stored, parsed.rows[0])).toBe(true);
    expect(importedRowMatches({ ...stored, title: 'Owner corrected title' }, parsed.rows[0])).toBe(false);
  });
  it('treats the status chosen at review as the owner\'s, but a newly cancelled journey as a change', () => {
    const parsed = parseTravelCsv('date,title,id\n2026-01-01,Walk,one');
    const stored = { ...base, id: memoryId, ...parsed.rows[0], status: 'completed' } as TravelItinerary;
    expect(importedRowMatches(stored, parsed.rows[0])).toBe(true);
    expect(importedRowMatches(stored, { ...parsed.rows[0], status: 'cancelled' })).toBe(false);
    expect(importedRowMatches({ ...stored, status: 'cancelled' }, { ...parsed.rows[0], status: 'cancelled' })).toBe(true);
  });
  it('caps file and row counts', () => {
    expect(() => parseTravelCsv('x'.repeat(5 * 1024 * 1024 + 1))).toThrow('5 MB');
    expect(() => parseTravelCsv(`date,title\n${'2026-01-01,Walk\n'.repeat(2001)}`)).toThrow('2,000');
  });
});

describe('calendar import', () => {
  it('preserves UTC and ignores booking descriptions, attendees and locations', () => {
    const row = parseTravelIcs(calendar('UID:utc-one\r\nDTSTART:20261101T120000Z\r\nDTEND:20261101T140000Z\r\nSUMMARY:Gallery\r\nDESCRIPTION:Booking secret\r\nATTENDEE:mailto:private@example.com\r\nLOCATION:Private address')).rows[0];
    expect(row).toMatchObject({ source_key: 'ics:utc-one', time_zone: 'UTC', start_time: '12:00', end_time: '14:00', status: 'planned', notes: '' });
    expect(JSON.stringify(row)).not.toMatch(/secret|private|address/);
  });
  it('preserves timezone IDs and converts exclusive all-day ends to inclusive dates', () => {
    expect(parseTravelIcs(calendar('UID:zone\r\nDTSTART;TZID=Europe/London:20261101T120000\r\nSUMMARY:Gallery')).rows[0].time_zone).toBe('Europe/London');
    expect(parseTravelIcs(calendar('UID:days\r\nDTSTART;VALUE=DATE:20261101\r\nDTEND;VALUE=DATE:20261104\r\nSUMMARY:Trip')).rows[0]).toMatchObject({ start_date: '2026-11-01', end_date: '2026-11-03', start_time: null });
  });
  it('rejects floating time, recurrence, cancellation, seconds and malformed calendars', () => {
    for (const extra of ['DTSTART:20261101T120000', 'DTSTART:20261101T120001Z', 'DTSTART:20261101T120000Z\r\nRRULE:FREQ=DAILY', 'DTSTART:20261101T120000Z\r\nSTATUS:CANCELLED']) {
      expect(parseTravelIcs(calendar(`UID:one\r\n${extra}`)).issues).toHaveLength(1);
    }
    expect(() => parseTravelIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT')).toThrow();
  });
  it('unfolds lines and ignores nested alarms', () => {
    const parsed = parseTravelIcs(calendar('UID:one\r\nDTSTART;VALUE=DATE:20261101\r\nSUMMARY:A long\r\n  title\r\nBEGIN:VALARM\r\nSUMMARY:Ignore me\r\nEND:VALARM'));
    expect(parsed.rows[0].title).toBe('A long title');
  });
  it('classifies flight-like calendar events as flights so they stay private', () => {
    for (const summary of ['Flight to Tokyo', '✈ BA 175 LHR-JFK', 'LHR → HND', 'LGW to BCN']) {
      const parsed = parseTravelIcs(calendar(`UID:f\r\nDTSTART;VALUE=DATE:20261101\r\nSUMMARY:${summary}`));
      expect(parsed.rows[0].kind).toBe('flight');
    }
    const activity = parseTravelIcs(calendar('UID:a\r\nDTSTART;VALUE=DATE:20261101\r\nSUMMARY:Dinner at Dishoom'));
    expect(activity.rows[0].kind).toBe('activity');
  });
});

describe('one flight from two sources', () => {
  const [saved] = parseTravelCsv(flighty()).rows;
  const event = (summary: string, start = ';TZID=Europe/London:20261001T223000') => parseTravelIcs(calendar(`UID:f\r\nDTSTART${start}\r\nSUMMARY:${summary}`)).rows[0];
  it('recognises a calendar copy by number, route or departure time, whichever was saved first', () => {
    for (const row of [event('Flight ZZ 0123', ';VALUE=DATE:20261001'), event('✈ AAA → BBB', ';VALUE=DATE:20261001'), event('Flight to Exampleton'), event('✈ AAA-BBB ZZ123', ':20261002T053000Z'),
      event('Flight AAA → BBB 22:30'), event('Flight AAA-BBB 1 Oct'), event('Flight AAA to BBB, T5 10:30')]) {
      expect(looksLikeSameFlight(saved, row)).toBe(true);
      expect(looksLikeSameFlight(row, saved)).toBe(true);
    }
    // Rows saved before flight numbers were stored have it in the title only.
    expect(looksLikeSameFlight({ ...saved, service_number: null }, event('Flight ZZ 123', ';VALUE=DATE:20261001'))).toBe(true);
  });
  it('keeps flights apart on another day, number or route, and any two rows from one source', () => {
    for (const row of [event('Flight ZZ 123', ';VALUE=DATE:20261002'), event('Flight ZZ 124'), event('✈ BBB → AAA'), event('Flight to Exampleton', ';VALUE=DATE:20261001'), event('Dinner')]) {
      expect(looksLikeSameFlight(saved, row)).toBe(false);
    }
    expect(looksLikeSameFlight(saved, { ...saved, source_key: 'flighty:synthetic-flight-2' })).toBe(false);
  });
});

describe('portable travel metadata', () => {
  it('round trips records and links with an honest separate-media manifest', () => {
    const original = backup(), exported = buildTravelBackup(original);
    expect(validateTravelBackup(exported)).toEqual({ version: 1, ...original });
    expect(JSON.parse(exported).media_manifest).toHaveLength(1);
    expect(JSON.parse(exported).media_note).toContain('Metadata only');
  });
  it('keeps a recorded track, reads archives made before tracks were kept, and refuses a damaged one', () => {
    const [flight] = parseTravelCsv(flighty()).rows;
    const saved = (track_points: unknown): TravelJournal => ({ ...backup(), itinerary: [{ ...base, ...flight, id: memoryId, distance_km: 412.5, track_points } as TravelItinerary] });
    const track = [[51.47, -0.4543], [54.2, -30], [40.6413, -73.7781]];
    expect(validateTravelBackup(buildTravelBackup(saved(track))).itinerary[0]).toMatchObject({ track_points: track, distance_km: 412.5 });
    expect(validateTravelBackup(buildTravelBackup(saved(undefined))).itinerary[0].track_points).toBeNull();
    for (const bad of [[[51, 0]], [[51, 0], [91, 0]], [[51, 0], ['52', 1]], Array.from({ length: 501 }, () => [51, 0]), 'track']) {
      expect(() => validateTravelBackup(buildTravelBackup(saved(bad)))).toThrow('recorded track');
    }
  });
  it('rejects broken relationships, foreign owners, bad photos and unsafe links', () => {
    const invalid = [
      (data: TravelJournal) => { data.trips = []; },
      (data: TravelJournal) => { data.visits[0].owner_id = tripId; },
      (data: TravelJournal) => { data.memories[0].photo_path = 'https://example.com/photo.jpg'; },
      (data: TravelJournal) => { data.memories[0].link_url = '//example.com'; },
      (data: TravelJournal) => { data.memories[0].link_url = 'javascript:alert(1)'; },
      (data: TravelJournal) => { data.memories[0].city_key = 'wrong'; },
    ];
    for (const mutate of invalid) { const data = backup(); mutate(data); expect(() => validateTravelBackup(buildTravelBackup(data))).toThrow(); }
  });
  it('accepts sort_order only within the database range', () => {
    const accepted = backup(); accepted.memories[0].sort_order = 1_000_000;
    expect(() => validateTravelBackup(buildTravelBackup(accepted))).not.toThrow();
    const rejected = backup(); rejected.memories[0].sort_order = -1;
    expect(() => validateTravelBackup(buildTravelBackup(rejected))).toThrow();
  });
  it('strips unrecognised fields and rejects unknown versions', () => {
    const data = JSON.parse(buildTravelBackup(backup())); data.trips[0].booking_secret = 'excluded';
    expect(JSON.stringify(validateTravelBackup(JSON.stringify(data)))).not.toContain('excluded');
    data.version = 2; expect(() => validateTravelBackup(JSON.stringify(data))).toThrow('version');
  });
});

describe('import choice with flights left out before', () => {
  const draft = (source_key: string) => ({ source_key } as Parameters<typeof planImportChoice>[0][number]['row']);
  const ordered = ['saved', 'new-a', 'new-b', 'old-out'].map((key, index) => ({ row: draft(key), index }));
  const saved = new Set<string | null>(['saved']);
  const declined = new Set(['old-out', 'saved']);
  const keysOf = (items: { row: { source_key: string | null } }[]) => items.map(({ row }) => row.source_key);

  it('ticks new rows, leaves rows left out before unticked and records nothing new', () => {
    const choice = planImportChoice(ordered, saved, declined, new Map());
    expect(keysOf(choice.available)).toEqual(['new-a', 'new-b', 'old-out']);
    expect([...choice.leftOut]).toEqual([3]);
    expect(keysOf(choice.chosen)).toEqual(['new-a', 'new-b']);
    expect(choice.decline).toEqual([]);
    expect(choice.undecline).toEqual([]);
  });

  it('leaves a flight already saved from another source unticked until the owner ticks it', () => {
    expect(keysOf(planImportChoice(ordered, saved, declined, new Map(), new Set([1])).chosen)).toEqual(['new-b']);
    expect(keysOf(planImportChoice(ordered, saved, declined, new Map([[1, true]]), new Set([1])).chosen)).toEqual(['new-a', 'new-b']);
  });

  it('remembers a new row the owner unticks, and forgets one they tick again', () => {
    const choice = planImportChoice(ordered, saved, declined, new Map([[2, false], [3, true]]));
    expect(keysOf(choice.chosen)).toEqual(['new-a', 'old-out']);
    expect(choice.decline).toEqual(['new-b']);
    expect(choice.undecline).toEqual(['old-out']);
  });

  it('never offers or records a row that is already saved, even if it was once left out', () => {
    const choice = planImportChoice(ordered, saved, declined, new Map([[0, true]]));
    expect(keysOf(choice.chosen)).not.toContain('saved');
    expect(choice.decline).not.toContain('saved');
    expect(choice.undecline).not.toContain('saved');
  });

  it("keeps the owner's ticks when the left-out list reloads after a failed save", () => {
    const choices = new Map([[2, false], [3, true]]);
    const reloaded = planImportChoice(ordered, saved, new Set(['new-b']), choices);
    expect(keysOf(reloaded.chosen)).toEqual(['new-a', 'old-out']);
    expect(reloaded.decline).toEqual([]);
    expect(reloaded.undecline).toEqual([]);
  });
});
