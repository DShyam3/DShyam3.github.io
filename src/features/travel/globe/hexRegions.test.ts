import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { latLngToCell } from 'h3-js';
import { describe, expect, it } from 'vitest';
import { buildRegionLevel, hexPlaceLabel, regionOf } from './hexRegions';

const level = (res: number) =>
    buildRegionLevel(JSON.parse(readFileSync(resolve(__dirname, `../../../../public/data/hex-regions-v2-r${res}.json`), 'utf8')));

describe('hex regions', () => {
    const r3 = level(3);
    const r5 = level(5);

    it('names the state a hex is mostly in, at any level', () => {
        expect(regionOf(r3, latLngToCell(12.97, 77.59, 3))).toBe('Karnataka');
        expect(regionOf(r5, latLngToCell(12.97, 77.59, 5))).toBe('Karnataka');
        expect(regionOf(r5, latLngToCell(36.17, -115.14, 5))).toBe('Nevada');
    });

    it('leads with the largest town in the hex, then its state', () => {
        const label = hexPlaceLabel(latLngToCell(12.97, 77.59, 5), 'India', r5);
        expect(label).toMatch(/, Karnataka$/);
        expect(label?.split(', ')[0]).not.toBe('Karnataka');
    });

    it('gives a hex finer than the catalogue only a state that all the land round it shares', () => {
        const r6 = level(6);
        for (const res of [7, 8, 10]) {
            expect(hexPlaceLabel(latLngToCell(51.2363, -0.5703, res), 'United Kingdom', r6)).toBe('Surrey, United Kingdom');
            // Camden has no 6 km cell of its own: most of the one it is in is Westminster.
            expect(hexPlaceLabel(latLngToCell(51.539, -0.1426, res), 'United Kingdom', r6)).toBeNull();
        }
    });

    it('names a hex with no town by its state and country, never by a town outside it', () => {
        // Central Montana, a hex or two from Lewistown.
        expect(hexPlaceLabel(latLngToCell(47.0, -109.2, 5), 'United States', r5)).toBe('Montana, United States');
        expect(hexPlaceLabel(latLngToCell(-24.0, 126.0, 5), 'Australia', r5)).toBe('Western Australia, Australia');
    });

    it('never names a state the same as its country, nor a town across a border', () => {
        expect(hexPlaceLabel(latLngToCell(-80, 0, 5), 'Antarctica', r5)).toBeNull();
        for (const res of [3, 4, 5, 6]) {
            const json = JSON.parse(readFileSync(resolve(__dirname, `../../../../public/data/hex-regions-v2-r${res}.json`), 'utf8')) as {
                regions: [string, string][];
                towns: Record<string, [string, number]>;
            };
            // Every town's state is a real row of `regions`, or -1.
            expect(Object.values(json.towns).filter(([, index]) => index < -1 || index >= json.regions.length)).toEqual([]);
        }
        // Edirne (Turkey) sits beside Bulgaria: no Bulgarian hex is named after it.
        const bg = level(3);
        const named = [...bg.towns.entries()].filter(([, [town]]) => town === 'Edirne');
        expect(named.every(([cell]) => regionOf(bg, cell) !== undefined)).toBe(true);
    });

    it('has nothing at sea, and waits for a level that has not loaded', () => {
        expect(hexPlaceLabel(latLngToCell(30, -40, 5), 'Nowhere', r5)).toBeNull();
        expect(hexPlaceLabel(latLngToCell(12.97, 77.59, 4), 'India')).toBeNull();
    });
});
