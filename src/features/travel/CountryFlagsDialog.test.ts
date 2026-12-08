import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    buildFlagAtlasEntries,
    filterFlagAtlasEntries,
    formatCapitals,
} from './CountryFlagsDialog';
import type { CountryEntry } from './useContinentMap';

const countries = JSON.parse(
    readFileSync(resolve(__dirname, '../../../public/countries.json'), 'utf8'),
) as CountryEntry[];

describe('CountryFlagsDialog helpers & countries.json capitals', () => {
    it('loads all 250 countries with capital data and formats multi-capital or empty entries', () => {
        expect(countries).toHaveLength(250);
        const gb = countries.find((c) => c.cca2 === 'GB');
        const za = countries.find((c) => c.cca2 === 'ZA');
        const aq = countries.find((c) => c.cca2 === 'AQ');

        expect(formatCapitals(gb?.capital)).toBe('London');
        expect(formatCapitals(za?.capital)).toBe('Pretoria, Bloemfontein, Cape Town');
        expect(formatCapitals(aq?.capital)).toBe('No capital');

        // All 245 countries/territories with capitals have valid decimal-degree coordinates
        const withCoords = countries.filter((c) => c.capitalLatLng && c.capitalLatLng.length === 2);
        expect(withCoords).toHaveLength(245);
        expect(gb?.capitalLatLng?.[0]).toBeCloseTo(51.5, 1);
        expect(aq?.capitalLatLng).toBeUndefined();
    });

    it('builds alphabetically sorted entries with visited flags', () => {
        const entries = buildFlagAtlasEntries(countries, new Set(['GB', 'JP']));
        expect(entries).toHaveLength(250);
        expect(entries.filter((e) => e.visited).map((e) => e.code)).toEqual(['JP', 'GB']);
        expect(entries[0].name.localeCompare(entries[1].name)).toBeLessThanOrEqual(0);
    });

    it('filters by visited status and searches by country name, capital city, or ISO code', () => {
        const entries = buildFlagAtlasEntries(countries, new Set(['FR', 'JP']));

        expect(filterFlagAtlasEntries(entries, 'visited', '').map((e) => e.code)).toEqual(['FR', 'JP']);
        expect(filterFlagAtlasEntries(entries, 'unvisited', '')).toHaveLength(248);

        // Search by capital city
        expect(filterFlagAtlasEntries(entries, 'all', 'paris').map((e) => e.code)).toContain('FR');
        expect(filterFlagAtlasEntries(entries, 'all', 'tokyo').map((e) => e.code)).toEqual(['JP']);

        // Search by ISO code
        expect(filterFlagAtlasEntries(entries, 'visited', 'fr').map((e) => e.code)).toEqual(['FR']);
    });
});
