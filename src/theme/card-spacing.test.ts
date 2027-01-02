import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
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

/** The small tiles, which keep 16px or less at every width. A card as wide as the page is not one, so each is counted. */
const TILES = ['features/travel/boarding-pass.tsx: p-4', 'features/watchlist/components/diary/YearReviewView.tsx: p-3', 'features/watchlist/components/facts/HighestRatedSection.tsx: p-3'];

it('pads a card anywhere else the same, or 16px and less for a small tile', () => {
  const found = odd(/["'`]((?=[^"'`]*\bbg-card\b)(?=[^"'`]*\brounded-[23]xl\b)[^"'`]*\bshadow-card\b[^"'`]*)["'`]/g, CARD);
  expect(found.map(card => card.replaceAll('\\', '/')).sort()).toEqual(TILES);
});

/** Class strings that break a rule, as `file: classes`, so a failure says where to look. */
const broken = (breaks: (classes: string[]) => boolean) => files.flatMap(name =>
  [...readFileSync(join(SRC, name), 'utf8').matchAll(/(["'`])((?:(?!\1)[^\n])*)\1/g)]
    .filter(match => breaks(match[2]!.split(/\s+/)))
    .map(match => `${name}: ${match[2]!.slice(0, 90)}`));
/** The class without its variants: `gap-3` for `sm:gap-3` and for `min-[700px]:gap-3`. */
const plain = (name: string) => name.replace(/^(?:[\w-]*(?:\[[^\s\]]*\])?(?:\/\w+)?:)+/, '').replace(/^!|!$/g, '');

it('leaves no 20px step up or down, which is neither the 16px one nor the 24px one', () => {
  expect(broken(classes => classes.some(name => /^-?(?:gap|gap-x|gap-y|space-y|p|py|pt|pb|m|my|mt|mb)-5$/.test(plain(name))))).toEqual([]);
});

it('puts 16px between things stacked on each other, or 8px in a list, and keeps 12px for the parts of one row', () => {
  expect(broken(classes => {
    const names = classes.map(plain);
    if (names.some(name => /^(?:space-y|gap-y|mt|mb)-3$/.test(name))) return true;
    // `flex-col gap-3 sm:flex-row` is still a stack on a phone. A grid with a template of its own is one row,
    // unless it fits as many columns as there is room for: on a phone that is one card under another.
    return classes.includes('gap-3') && (classes.includes('flex-col')
      || (classes.includes('grid') && !classes.some(name => /^grid-cols-\[(?!repeat\(auto-)/.test(name))));
  })).toEqual([]);
});

it('puts 8px above a row that wrapped, not the 12px between the parts of it', () => {
  expect(broken(classes => classes.includes('flex-wrap') && classes.includes('gap-3'))).toEqual([]);
});

it('keeps 24px between stacked things for a wide screen', () => {
  expect(broken(classes => classes.some(name => /^(?:gap|gap-y|space-y|mt|mb)-6$/.test(name))
    // 32px is for whole sections stacked on each other, never the columns of a grid.
    || classes.includes('grid') && classes.some(name => /^gap(?:-y)?-[7-9]$/.test(name)))).toEqual([]);
});

it('pads no card 24px on a phone', () => {
  expect(broken(classes => classes.some(name => /^(?:surface|ambient|item|shadow)-card$/.test(name)) && classes.some(name => /^p-(?:[5-9]|1\d)$/.test(name)))).toEqual([]);
});

it('puts 16px after a hairline, or 8px, and nothing between or beyond', () => {
  expect(broken(classes => classes.includes('border-t') && classes.some(name => /^pt-(?!0$|2$|4$)/.test(name))
    // 4px under the heading of a list is its own row, so only 12px and what is past 16px.
    || classes.includes('border-b') && classes.some(name => /^pb-(?:3|[5-9]|1\d)$/.test(name))
    || classes.includes('border-y') && classes.includes('py-3'))).toEqual([]);
});

it('gives a grid one column on a phone when its columns start wider', () => {
  expect(broken(classes => classes.includes('grid') && classes.some(name => /:grid-cols-/.test(name)) && !classes.some(name => /^grid-cols-/.test(name)))).toEqual([]);
  // And where a `cn()` keeps the two in strings of their own.
  expect(where(({ classes }) => classes.includes('grid') && classes.some(name => /:grid-cols-/.test(name)) && !classes.some(name => /^grid-cols-/.test(name)))).toEqual([]);
});

/** One JSX element: its tag, the words in its class attributes (every branch of a `cn()`), and the elements right inside it. */
type El = { at: string; tag: string; classes: string[]; kids: El[]; inCard: boolean };
const isCard = ({ tag, classes }: El) => /(?:Card|Tile)$/.test(tag) || classes.some(name => /^(?:CARD|surface-card|ambient-card|shadow-card)$/.test(name)) && !classes.includes('rounded-full');
/** Components with a card in them, so one is known by its name wherever it is used. */
const drawsCard = new Set<string>();
const elements = (name: string): El[] => {
  const source = ts.createSourceFile(name, readFileSync(join(SRC, name), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const all: El[] = [];
  const visit = (node: ts.Node, parent?: El, listed = false, inside = '') => {
    if ((ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name && ts.isIdentifier(node.name)) inside = node.name.text;
    const open = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
    let next = parent;
    if (open && open.tagName.getText() !== 'Fragment') {
      const words = open.attributes.properties
        .filter((attribute): attribute is ts.JsxAttribute => ts.isJsxAttribute(attribute) && /classname$/i.test(attribute.name.getText()))
        .flatMap(attribute => attribute.initializer?.getText().match(/[^\s"'`{}(),]+/g) ?? []);
      next = { at: `${name}:${source.getLineAndCharacterOfPosition(open.getStart()).line + 1}`, tag: open.tagName.getText(), classes: words, kids: [], inCard: !!parent && (parent.inCard || isCard(parent)) };
      // One drawn by a `.map()` stands for a list of them.
      parent?.kids.push(...(listed ? [next, next] : [next]));
      if (/^[A-Z]/.test(inside) && isCard(next)) drawsCard.add(inside);
      all.push(next);
    }
    // What an attribute draws, such as an `icon={<X />}`, is not inside the element.
    const maps = ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'map';
    ts.forEachChild(node, child => visit(child, ts.isJsxAttributes(child) ? undefined : next, maps || !open && listed, inside));
  };
  visit(source);
  return all;
};
const tree = files.flatMap(elements);
const where = (breaks: (element: El) => boolean) => tree.filter(breaks).map(element => `${element.at} ${element.classes.join(' ').slice(0, 90)}`);

it('leaves the 8px beside an icon to the button, which has it built in', () => {
  expect(where(({ tag, kids }) => tag === 'Button' && kids.some(kid => !kid.kids.length && kid.classes.some(name => /^m[rl]-\d/.test(name))))).toEqual([]);
});

it('takes no 12px step into a component that stacks what is inside it', () => {
  expect(where(({ tag, classes }) => /^(?:PillCard|Dialog|Sheet|Drawer)Content$|^Card(?:Header|Content|Footer)$/.test(tag)
    && classes.some(name => /^(?:gap|pt|pb)-3$/.test(name)))).toEqual([]);
});

it('pads a dialog or sheet like a card', () => {
  for (const frame of ['dialog', 'sheet']) expect(readFileSync(join(SRC, `components/ui/${frame}.tsx`), 'utf8')).toContain(' p-4 sm:p-6 ');
  // The frame's own `sm:p-6` outlives a lone `p-0`, which `cn()` reads as the phone's padding only.
  expect(where(({ tag, classes }) => /^(?:Dialog|Sheet)Content$/.test(tag)
    && (classes.some(name => /^p[xlr]?-6$/.test(name)) || classes.includes('p-0') && !classes.includes('sm:p-0')))).toEqual([]);
});

it('opens the step between cards to 24px once there is room', () => {
  const card = (kid: El) => isCard(kid) || drawsCard.has(kid.tag);
  expect(where(({ classes, kids, inCard }) => !inCard && kids.filter(card).length > 1
    && classes.some(name => /^(?:gap|space-y)-4$/.test(name)) && !classes.some(name => /^(?:sm|lg):(?:gap|space-y)-6$/.test(name)))).toEqual([]);
});

it('keeps the same steps in CSS', () => {
  const sheets = (readdirSync(SRC, { recursive: true }) as string[]).filter(name => name.endsWith('.css'));
  const found = sheets.flatMap(name => [...readFileSync(join(SRC, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)]
    // A scrollbar's track is drawn, not laid out.
    .filter(([, selector]) => !selector!.includes('scrollbar'))
    .filter(([, , body]) => {
      const value = (property: string) => new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+)`).exec(body!)?.[1]?.trim();
      const steps = ['padding', 'padding-block', 'padding-top', 'padding-bottom', 'margin', 'margin-top', 'margin-bottom', 'gap', 'row-gap'].map(value);
      const between = value('row-gap') ?? value('gap')?.split(/\s/)[0];
      const stacks = value('flex-direction') === 'column' || value('flex-wrap') === 'wrap' || value('display') === 'grid';
      const top = value('border-top') && value('padding-top');
      return steps.some(step => /(?:^|\s)(?:20px|1\.25rem)(?:\s|$)/.test(step ?? ''))
        || stacks && /^(?:12px|0?\.75rem)$/.test(between ?? '')
        || !!top && !/^(?:0|0?\.5rem|8px|1rem|16px)$/.test(top);
    })
    .map(([, selector]) => `${name}: ${selector!.trim()}`));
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

it('gives each part of a bar its own ticks, so none is cut at a join', () => {
  expect(broken(classes => classes.some(name => name === 'ticks' || name === 'bar-track') && classes.includes('flex'))).toEqual([]);
});
