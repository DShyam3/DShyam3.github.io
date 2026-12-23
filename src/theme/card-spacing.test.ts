import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** Cards are padded one way, so content starts at the same place on every page: DESIGN_SYSTEM.md, Spacing and containers. */
const SRC = join(process.cwd(), 'src');
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(name => name.endsWith('.tsx') && !name.includes('.test.'));
/** `p-6` and `sm:px-5`, not `pb-2` or `pt-6`: only what sets a card's own edges. */
const edges = (classes: string) => (classes.match(/(?<![\w-])(?:[\w-]+:)?px?-[\d.]+(?![\w/])/g) ?? []).join(' ');

/** Classes this pattern captures, with edges that are not among the ones allowed. */
const odd = (pattern: RegExp, allowed: string[]) => files.flatMap(name =>
  [...readFileSync(join(SRC, name), 'utf8').matchAll(pattern)]
    .map(match => edges(match[1] ?? ''))
    .filter(found => !allowed.includes(found))
    .map(found => `${name}: ${found}`));

const CARD = ['', 'p-4 sm:p-6', 'px-4 sm:px-6'];

it('pads every finance card 16px, and 24px once there is room', () => {
  expect(odd(/cn\(CARD,\s*'([^']*)'/g, CARD)).toEqual([]);
});

it('pads a card anywhere else the same, or 16px and less for a small tile', () => {
  expect(odd(/["'`]((?=[^"'`]*\bbg-card\b)(?=[^"'`]*\brounded-[23]xl\b)[^"'`]*\bshadow-card\b[^"'`]*)["'`]/g, [...CARD, 'p-4', 'p-3'])).toEqual([]);
});

it('leaves no 20px gap, which is neither the 16px step nor the 24px one', () => {
  const found = files.filter(name => /(?<![\w-])(?:gap|gap-x|gap-y|space-y)-5(?![\w.])/.test(readFileSync(join(SRC, name), 'utf8')));
  expect(found).toEqual([]);
});

it('sizes every min-[] and max-[] in px', () => {
  // Tailwind makes these variants in one unit only: a single `max-[22rem]:` took every `max-[699px]:` off the site's top bar.
  const found = files.filter(name => /(?<![\w-])(?:min|max)-\[[\d.]+(?!px)[a-z]+\]:/.test(readFileSync(join(SRC, name), 'utf8')));
  expect(found).toEqual([]);
});

it('leaves a button drawn taller than 44px its height on a touch screen', () => {
  // The rule that makes every button at least 44px would otherwise cut a 56px row or an 80px tile down to it.
  const css = readFileSync(join(SRC, 'theme/responsive.css'), 'utf8');
  const kept = [...css.matchAll(/:where\(:not\(([^)]*)\)\)/g)].map(match => match[1]);
  // Every plain step, on whatever it is: a button's classes are often in a constant, or after a handler.
  const taller = new Set(files.flatMap(name =>
    [...readFileSync(join(SRC, name), 'utf8').matchAll(/(?<![\w:.-])min-h-(?:1[2-9]|[2-9]\d)(?![\w.])/g)].map(match => `.${match[0]}`)));
  expect(kept).toHaveLength(3);
  for (const list of kept) expect([...taller].filter(size => !list!.split(', ').includes(size))).toEqual([]);
});
