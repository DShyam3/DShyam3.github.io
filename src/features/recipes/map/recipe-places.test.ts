import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { countriesNear, decodeHexTierBin } from '@/features/travel/globe/hexMapData';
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
