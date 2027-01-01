import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Glass is only as clear as its words allow: DESIGN_SYSTEM.md, Glass. */
const SRC = join(process.cwd(), 'src');
const index = readFileSync(join(SRC, 'index.css'), 'utf8');
const surfaces = readFileSync(join(SRC, 'theme/surfaces.css'), 'utf8');

const block = (css: string, opens: string) => {
  const from = css.indexOf(opens);
  expect(from, `${opens} is missing`).toBeGreaterThan(-1);
  return css.slice(from, css.indexOf('}', from));
};
const number = (css: string, pattern: RegExp) => {
  const found = pattern.exec(css)?.[1];
  expect(found, `${pattern} is missing`).toBeDefined();
  return Number(found);
};

type Rgb = [number, number, number];
/** A token as 0-1 channels, from the first block that sets it. */
const ink = (name: string, ...blocks: string[]): Rgb => {
  const found = blocks.map(css => new RegExp(`--${name}: ([\\d.]+) ([\\d.]+)% ([\\d.]+)%`).exec(css)).find(Boolean);
  const [h, s, l] = [Number(found?.[1]), Number(found?.[2]) / 100, Number(found?.[3]) / 100];
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

const WORDS = ['foreground', 'muted-foreground', 'primary', 'destructive', 'positive', 'brass-ink', 'blue-ink'];
const alpha = number(surfaces, /:root \{ --glass-alpha: (0\.\d+); \}/);
const dimmed = number(surfaces, /backdrop-filter: [^;]*brightness\((0\.\d+)\);/);

describe.each([
  // By day dark ink is hardest to read over black, by night pale ink over white.
  ['day', block(index, ':root {'), block(surfaces, ':is(.glass, .glass-ink, .recharts-default-tooltip) {'), 0],
  ['night', block(index, '.dark {'), block(surfaces, '.dark :is(.glass, .glass-ink, .recharts-default-tooltip) {'), dimmed],
] as const)('glass by %s', (_, paper, glass, behind) => {
  it.each(WORDS)('keeps the full-strength %s ink at 4.5:1 over the worst page there could be', name => {
    const pane = ink('popover', paper).map(v => v * alpha + behind * (1 - alpha)) as Rgb;
    expect(contrast(ink(name, glass, paper), pane)).toBeGreaterThanOrEqual(4.5);
  });
});

it('is the one place a blur is set', () => {
  const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(name => /\.(tsx|css)$/.test(name) && !name.endsWith('surfaces.css'));
  expect(files.filter(name => /backdrop-(blur|filter)|backdropFilter/.test(readFileSync(join(SRC, name), 'utf8')))).toEqual([]);
});
