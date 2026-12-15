import { expect, it } from 'vitest';
import { searchPlaces } from './place-search';

const countries = [
    { code: 'PT', name: 'Portugal', capitals: ['Lisbon'] },
    { code: 'ES', name: 'Spain', capitals: ['Madrid'] },
    { code: 'IN', name: 'India', capitals: ['New Delhi'] },
    { code: 'ZA', name: 'South Africa', capitals: ['Pretoria', 'Bloemfontein', 'Cape Town'] },
];
const cities = [
    { city_name: 'São João', city_key: 'PT:1,1', country_code: 'PT' },
    { city_name: 'Lisbon', city_key: 'PT:2,2', country_code: 'PT' },
];
const search = (term: string) => searchPlaces(term, countries, cities, new Set(['PT']));

it('opens an exact country code first and finds unvisited capitals without inventing a visit', () => {
    expect(search(' in ')[0].country.code).toBe('IN');
    expect(search('MADRID').map(result => result.country.code)).toEqual(['ES']);
    expect(search(' ')).toEqual([]);
});

it('keeps the city journal distinct from its country and matches accents', () => {
    expect(search('sao joao')[0].city).toBe(cities[0]);
    expect(search('Lisbon').map(result => result.city)).toEqual([cities[1], undefined]);
    expect(searchPlaces('sao', countries, [], new Set())).toEqual([]);
});

it('matches every capital and returns the country once', () => {
    for (const term of ['Pretoria', 'bloemfon', 'Cape Town']) {
        expect(search(term).map(result => result.country.code)).toEqual(['ZA']);
    }
});
