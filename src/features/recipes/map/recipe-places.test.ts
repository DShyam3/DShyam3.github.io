import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { GlobeView } from '@/features/travel/globe/globeProjection';
import { countriesNear, decodeHexTierBin } from '@/features/travel/globe/hexMapData';
import { getMapProjection } from '@/features/travel/globe/mapProjections';
import { groupPins } from '@/features/travel/globe/plannerOverlay';
import { loadTowns } from '@/features/travel/useCityMap';
import { recipePlace, type PlaceLabel } from './recipe-places';

const labels: PlaceLabel[] = [
  ['country', 'AA', 10, 10, 2],
  ['country', 'BB', 50, 50, 2],
  ['city', 'Sámpleton', 51, 51, 3],
  ['city', 'Sampleton', 11, 11, 3],
];
const countriesAt = (lat: number) => (lat < 30 ? ['AA'] : ['BB']);
const place = (place_country: string | null, place_name: string | null = null) =>
  recipePlace({ place_country, place_name }, labels, countriesAt);

describe('recipePlace', () => {
  it('finds the city in the recipe country, whatever the case and accents', () => {
    expect(place('BB', 'SAMPLETON')).toMatchObject({ lat: 51, city: 'Sámpleton' });
    expect(place('AA', 'sámpleton')).toMatchObject({ lat: 11, city: 'Sampleton' });
  });

  it('gives the country point when the city is not found there', () => {
    expect(place('AA', 'Nowhere')).toEqual({ id: '10,10', lat: 10, lon: 10 });
    expect(place('AA')).toEqual({ id: '10,10', lat: 10, lon: 10 });
    expect(recipePlace({ place_country: 'AA', place_name: 'Sampleton' }, labels, () => [])).toEqual({ id: '10,10', lat: 10, lon: 10 });
  });

  it('takes a city whose hex belongs to a neighbour, but one truly inside first', () => {
    const twins: PlaceLabel[] = [['country', 'AA', 10, 10, 2], ['city', 'Twin', 1, 1, 3], ['city', 'Twin', 2, 2, 3]];
    const near = (lat: number) => (lat === 1 ? ['VA', 'AA'] : ['AA']);
    expect(recipePlace({ place_country: 'AA', place_name: 'Twin' }, twins, near)).toMatchObject({ lat: 2 });
    expect(recipePlace({ place_country: 'AA', place_name: 'Twin' }, twins.slice(0, 2), near)).toMatchObject({ lat: 1 });
  });

  it('has no point without a country or a label for it', () => {
    expect(place(null)).toBeNull();
    expect(place('CC', 'Sampleton')).toBeNull();
  });
});

describe('recipePlace with the long list of towns', () => {
  const town = (name: string, lat: number, pop = 100, ascii = name) => ({ name, ascii, lat, lon: lat, pop });
  const towns: Record<string, ReturnType<typeof town>[]> = {
    AA: [town('Smallton', 12), town('Łittle Brúk', 13, 100, 'Little Bruk'), town('Twice', 14, 10), town('Twice', 15, 900), town('Sampleton', 16, 1e6)],
    BB: [town('Elsewhere', 52)],
  };
  const listed = (place_name: string, place_country = 'AA', list: typeof towns | null = towns) =>
    recipePlace({ place_country, place_name }, labels, countriesAt, list ? (code) => list[code] ?? [] : undefined);

  it('finds a town the atlas lacks, by name or ascii, whatever the case and accents', () => {
    expect(listed('smallton')).toEqual({ id: '12,12', lat: 12, lon: 12, city: 'Smallton' });
    expect(listed('LITTLE BRUK')).toMatchObject({ lat: 13, city: 'Łittle Brúk' });
    expect(listed('łittle bruk')).toMatchObject({ lat: 13 });
    expect(listed('Smálltón')).toMatchObject({ lat: 12 });
  });

  it('keeps the atlas city where it finds one', () => {
    expect(listed('Sampleton')).toMatchObject({ lat: 11 });
  });

  it('takes the part before a comma, and the most populous of two', () => {
    expect(listed('Smallton, Some Region')).toMatchObject({ city: 'Smallton' });
    expect(listed('Sampleton, Some Region')).toMatchObject({ lat: 11 });
    expect(listed('Twice')).toMatchObject({ lat: 15 });
  });

  it('never takes a town from another country, and waits for the list', () => {
    expect(listed('Elsewhere')).toEqual({ id: '10,10', lat: 10, lon: 10 });
    expect(listed('Smallton', 'AA', null)).toEqual({ id: '10,10', lat: 10, lon: 10 });
  });

  it('finds an island the city list does not have', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ index: {} })));
    const townsIn = await loadTowns();
    vi.unstubAllGlobals();
    const italy: PlaceLabel[] = [['country', 'IT', 42, 12, 2]];
    expect(recipePlace({ place_country: 'IT', place_name: 'sicily' }, italy, () => [], townsIn)).toMatchObject({ city: 'Sicily' });
  });
});

it('finds cities on the real map, also where a neighbour has their hex', () => {
  const read = (name: string) => readFileSync(`public/data/${name}`);
  const real = JSON.parse(read('atlas-labels.json').toString()) as PlaceLabel[];
  const tier = decodeHexTierBin(new Uint8Array(read('hex-map-v2-r3.bin')).buffer);
  const at = (place_country: string, place_name: string) =>
    recipePlace({ place_country, place_name }, real, (lat, lon) => countriesNear(lat, lon, tier))?.city;
  for (const [country, city] of [['IT', 'Rome'], ['IT', 'Naples'], ['CH', 'Geneva'], ['DK', 'København'], ['SG', 'Singapore'], ['GB', 'London']]) {
    expect(at(country, city), `${city}, ${country}`).toBe(city);
  }
  expect(at('JP', 'Rome')).toBeUndefined();
});

describe('groupPins', () => {
  // A globe facing 0, 0: a degree is about radius / 57 pixels.
  const view = (radius: number, turn = 0) => ({ width: 400, height: 400, radius, cosRot: Math.cos(turn), sinRot: Math.sin(turn), cosLat: 1, sinLat: 0, progress: 1 }) as GlobeView;
  const pin = (id: string, lon: number, count = 1) => ({ id, lat: 0, lon, pictures: Array<undefined>(count).fill(undefined) });
  const pins = [pin('b', 5, 2), pin('a', 0), pin('c', 15)];
  const grouped = (radius: number, turn?: number, of = pins) =>
    groupPins(of, view(radius, turn), getMapProjection('equal-earth')).map((group) => [group.ids.join(''), group.pictures.length]);

  it('gathers pins that would overlap, counting recipes, and parts them as the map moves in', () => {
    expect(grouped(200)).toEqual([['ab', 3], ['c', 1]]);
    expect(grouped(1000)).toEqual([['a', 1], ['b', 2]]);
    expect(grouped(500)).toEqual([['a', 1], ['b', 2], ['c', 1]]);
  });

  it('keeps the same groups while the map turns a little, whatever order the pins come in', () => {
    for (const turn of [-0.02, 0, 0.02]) expect(grouped(200, turn, [...pins].reverse())).toEqual([['ab', 3], ['c', 1]]);
  });

  it('leaves out pins behind the globe, off screen or without pictures', () => {
    expect(grouped(200, 0, [pin('far', 180), { id: 'plain', lat: 0, lon: 0 } as ReturnType<typeof pin>])).toEqual([]);
    expect(grouped(1000, 0, [pin('off', 40)])).toEqual([]);
  });
});
