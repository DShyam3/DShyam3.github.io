import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** Nothing a person reads is under 12px. Drawings made of letters are pictures, so they are let off. */
const PICTURES = ['.ascii-art', '.home-hero-ship'];
const SIZE = /(?<![\d.])(\d*\.?\d+)(px|rem)/;
const small = (length: string) => {
  const [, n, unit] = SIZE.exec(length) ?? [];
  return n !== undefined && Number(n) * (unit === 'rem' ? 16 : 1) < 12;
};

/** The smallest a declared size can get: the floor of a clamp(), any fixed size otherwise. */
const tooSmall = (file: string, text: string): string[] => {
  const classes = [...text.matchAll(/text-\[([^\]\s]+)\]/g)].filter(([, size]) => small(size!)).map(([whole]) => whole);
  if (!file.endsWith('.css')) return classes;
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const sizes = [...plain.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => !PICTURES.some(name => selector!.includes(name)))
    .flatMap(([, , body]) => [...body!.matchAll(/font-size:\s*([^;]+)/g)])
    .filter(([, size]) => !size!.startsWith('max(') && small(size!))
    .map(([whole]) => whole);
  return [...classes, ...sizes];
};

it('catches small text and lets pictures off', () => {
  expect(tooSmall('a.tsx', `'text-[11px] text-[0.7rem] text-[12px] text-xs text-[#fff]'`)).toEqual(['text-[11px]', 'text-[0.7rem]']);
  expect(tooSmall('a.css', '.a { font-size: clamp(0.6rem, 3vw, 1rem); } .b { font-size: 0.75rem } .ascii-art { font-size: 6px; }'))
    .toEqual(['font-size: clamp(0.6rem, 3vw, 1rem)']);
});

it('has no text under 12px anywhere', () => {
  const found = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter(file => /\.(tsx?|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap(file => tooSmall(file, readFileSync(join('src', file), 'utf8')).map(size => `${file}: ${size}`));
  expect(found, 'Use text-xs (12px), the smallest size there is').toEqual([]);
});
