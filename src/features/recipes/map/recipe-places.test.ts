import { describe, expect, it } from 'vitest';
import { recipePlace, type PlaceLabel } from './recipe-places';

const labels: PlaceLabel[] = [
  ['country', 'AA', 10, 10, 2],
  ['country', 'BB', 50, 50, 2],
  ['city', 'Sámpleton', 51, 51, 3],
  ['city', 'Sampleton', 11, 11, 3],
];
const countryAt = (lat: number) => (lat < 30 ? 'AA' : 'BB');
const place = (place_country: string | null, place_name: string | null = null) =>
  recipePlace({ place_country, place_name }, labels, countryAt);

describe('recipePlace', () => {
  it('finds the city in the recipe country, whatever the case and accents', () => {
    expect(place('BB', 'SAMPLETON')).toMatchObject({ lat: 51, city: 'Sámpleton' });
    expect(place('AA', 'sámpleton')).toMatchObject({ lat: 11, city: 'Sampleton' });
  });

  it('gives the country point when the city is not found there', () => {
    expect(place('AA', 'Nowhere')).toEqual({ id: '10,10', lat: 10, lon: 10 });
    expect(place('AA')).toEqual({ id: '10,10', lat: 10, lon: 10 });
    expect(recipePlace({ place_country: 'AA', place_name: 'Sampleton' }, labels, () => undefined)).toEqual({ id: '10,10', lat: 10, lon: 10 });
  });

  it('has no point without a country or a label for it', () => {
    expect(place(null)).toBeNull();
    expect(place('CC', 'Sampleton')).toBeNull();
  });
});
