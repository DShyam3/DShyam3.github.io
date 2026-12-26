import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { drawCityBrackets, labelOpacity, tileBlend } from './atlasLabels';

it('keeps the centre of a printed city label clear of both marker strokes', () => {
    const paths: number[][] = [];
    const ctx = {
        lineWidth: 0,
        save() {}, restore() {}, beginPath() {},
        moveTo(_: number, y: number) { paths.push([y]); },
        lineTo(_: number, y: number) { paths[paths.length - 1].push(y); },
        stroke() {
            for (const path of paths) {
                expect(path.every(y => y + this.lineWidth / 2 <= 84) ||
                    path.every(y => y - this.lineWidth / 2 >= 116)).toBe(true);
            }
        },
    };
    drawCityBrackets(ctx as unknown as CanvasRenderingContext2D, 200, 100, 'teal', false);
    expect(paths).toHaveLength(2);
});

it('moves from continents through countries and mountains to cities, retaining personal labels', () => {
    expect(labelOpacity('continent', 0, 0)).toBe(1);
    expect(labelOpacity('country', 0, 1.7)).toBe(0);
    expect(labelOpacity('continent', 2, 0)).toBe(0);
    expect(labelOpacity('country', 2, 1.7)).toBe(1);
    expect(labelOpacity('peak', 3, 4)).toBe(1);
    expect(labelOpacity('country', 6, 1.7)).toBe(0);
    expect(labelOpacity('city', 6, 5)).toBe(1);
    expect(labelOpacity('city', 9, 5)).toBe(0);
    expect(labelOpacity('visited', 9, 0)).toBe(1);
});

it('fades into map imagery continuously and keeps Street readable from the start', () => {
    expect(tileBlend('street', 0)).toBe(1);
    for (const look of ['classic', 'survey'] as const) {
        expect(tileBlend(look, 2)).toBe(0);
        expect(tileBlend(look, 2.75)).toBe(0.5);
        expect(tileBlend(look, 3.5)).toBe(1);
    }
    expect(tileBlend('satellite', 5)).toBe(0);
    expect(tileBlend('satellite', 6.25)).toBe(0.5);
    expect(tileBlend('satellite', 8)).toBe(1);
});

it('keeps the atlas in zoom order so drawing can stop at the first hidden tier', () => {
    const rows = JSON.parse(readFileSync(resolve(__dirname, '../../../../public/data/atlas-labels.json'), 'utf8')) as [string, string, number, number, number][];
    expect(new Set(rows.map(row => row[0]))).toEqual(new Set(['country', 'city', 'peak']));
    expect(rows.every(([, name, lat, lon, min], i) =>
        name && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && Number.isFinite(min) && (!i || rows[i - 1][4] <= min)
    )).toBe(true);
});
