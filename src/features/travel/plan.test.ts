import { expect, it } from 'vitest';
import { cityGuides, coordinatePair, mapLink, parsePlaces, planDays, stepAnswers } from './plan';

it('keeps headings out, reviews guides without inventing a venue and skips repeated notes', () => {
  const first = parsePlaces('Europe\n• Paris – Cafe\nParis - Cafe\nParis — saved map: https://www.google.com/maps/d/u/0/viewer?mid=test&ll=48,2', []);
  expect(first).toMatchObject({ skipped: 1, duplicates: 1, rows: [
    { name: 'Cafe', city: 'Paris', visited: false }, { category: 'guide', lat: null, lon: null },
  ] });
  expect(parsePlaces('Paris - Cafe', first.rows).rows).toEqual([]);
});

it('extracts only known map targets and leaves short links for manual pinning', () => {
  expect(mapLink('https://maps.apple.com/?q=Cafe&ll=1.5,-2')).toMatchObject({ name: 'Cafe', point: { lat: 1.5, lon: -2 } });
  expect(mapLink('https://www.google.com/maps/place/The+Cafe/@3,4,15z/data=!3d1!4d2')).toMatchObject({ name: 'The Cafe', point: { lat: 1, lon: 2 } });
  expect(mapLink('https://www.google.com/maps/place/Cafe/@3,4,15z')?.point).toBeNull();
  expect(mapLink('https://maps.app.goo.gl/abc')?.point).toBeNull();
  expect(mapLink('https://maps.apple.com.evil.org/?q=foo')).toBeNull();
  expect(mapLink('https://other@maps.apple.com/')).toBeNull();
  expect(mapLink('javascript:alert(1)')).toBeNull();
  expect(coordinatePair('0,0')).toEqual({ lat: 0, lon: 0 });
  for (const value of ['91,2', '1,', '1,181', 'NaN,0', '1,2,3']) expect(coordinatePair(value)).toBeNull();
});

it('groups plans chronologically and keeps undated entries together at the end', () => {
  const rows = [null, '2026-11-02', '2026-11-01', '2026-11-02'].map(planned_date => ({ planned_date }));
  expect(planDays(rows, []).map(([date, day]) => [date, day.spots.length])).toEqual([['2026-11-01', 1], ['2026-11-02', 2], ['', 1]]);
});

it('says what each folded step holds', () => {
  const draft = { name: 'Cafe', city: 'Paris', category: 'food', link_url: null, lat: null, lon: null, trip_id: null, planned_date: null, visited: false };
  expect(stepAnswers(draft, '')).toEqual(['Cafe · Paris · Food & drink', 'No pin, list only', 'No trip yet']);
  expect(stepAnswers({ ...draft, visited: true }, '1.5, -2', 'Spring', '4 May')).toMatchObject({ 1: 'Pinned 1.5, -2', 2: 'Spring · 4 May · Visited' });
  expect(stepAnswers(draft, 'nonsense')[1]).toBe('Check the coordinates');
});

it('applies paste defaults before duplicate checks and preserves cities and map guides', () => {
  const saved = parsePlaces('Paris – Café', []).rows;
  const result = parsePlaces('Café\nMadrid – Café\nhttps://maps.apple.com/?q=Park\nhttps://maps.apple.com/guide/test', saved, ' PARIS ', 'food');
  expect(result.duplicates).toBe(1);
  expect(result.rows).toMatchObject([
    { city: 'Madrid', name: 'Café', category: 'food' },
    { city: 'PARIS', name: 'Park', category: 'food' },
    { city: 'PARIS', category: 'guide' },
  ]);
  expect(parsePlaces('Café\nParis – Café', [], 'paris').duplicates).toBe(1);
});

it('groups city names case-insensitively with unsorted places last and combines filters', () => {
  const rows = parsePlaces('Paris – Bistro\nparis – Café\nMadrid – Bistro\nhttps://maps.apple.com/?q=Park', [], '', 'food').rows;
  rows[0].visited = true;
  const all = { search: '', city: '', category: '', visit: '' };
  const { options, guides } = cityGuides(rows, all);
  expect(guides.map(g => [g.title, g.rows.map(s => s.name)])).toEqual([
    ['Madrid', ['Bistro']], ['Paris', ['Café', 'Bistro']], ['No city assigned', ['Park']],
  ]);
  const filters = { city: options[1][0], search: ' BISTRO ', category: 'food', visit: 'visited' };
  expect(cityGuides(rows, filters)).toEqual({ options, guides: [{ ...guides[1], rows: [rows[0]] }] });
  expect(cityGuides(rows, { ...filters, visit: 'wishlist' }).guides).toEqual([]);
  expect(cityGuides(rows, { ...filters, category: 'sight' }).guides).toEqual([]);
  expect(cityGuides(rows, { ...all, city: options[2][0] }).guides).toEqual([guides[2]]);
  expect(cityGuides([], all)).toEqual({ options: [], guides: [] });
});
