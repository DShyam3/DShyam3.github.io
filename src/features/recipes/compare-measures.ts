import { NUM, UNIT, isFigure, measure, value } from './scale-ingredients';

/** ml in a volume, g in a weight. A cup is the 240 ml of a US measuring set; a pint is British. */
const ML: [RegExp, number][] = [
  [/^cup/i, 240], [/^(?:tbs|table)/i, 15], [/^(?:tsp|tea)/i, 5], [/^dessert/i, 10], [/^fl/i, 30],
  [/^p(?:in)?ts?/i, 568], [/^q/i, 946], [/^m/i, 1], [/^cl/i, 10], [/^dl/i, 100], [/^l(?:$|it)/i, 1000],
];
const GRAMS: [RegExp, number][] = [[/^k/i, 1000], [/^(?:oz|oun)/i, 28.35], [/^(?:lb|pound)/i, 453.6], [/^g(?!al)/i, 1]];

/** Grams in a cup, the more exact name first. Charts differ by a tenth or so; these sit in the middle of
 *  King Arthur Baking's, America's Test Kitchen's, Sally's Baking's and Instacart's (looked up 2026-12). */
const CUP_WEIGHS: [RegExp, number][] = [
  [/almond flour|ground almonds/, 96],
  [/corn ?flour|corn ?starch/, 125],
  [/flour/, 120],
  [/(?:icing|powdered|confectioners'?) sugar/, 115],
  [/sugar/, 200],
  [/(?:pea|cashew |almond |hazel)?nut butter/, 250],
  [/buttermilk|milk|water|stock|broth|yogh?urt/, 240],
  [/butter/, 227],
  [/sour cream/, 230],
  [/cream/, 237],
  [/oil/, 218],
  [/honey/, 340],
  [/maple syrup/, 320],
  [/cocoa(?: powder)?/, 85],
  [/oats/, 90],
  [/rice/, 188],
  [/panko(?: bread ?crumbs)?/, 50],
  [/bread ?crumbs/, 112],
  [/parmesan(?: cheese)?/, 100],
  [/cheddar(?: cheese)?/, 110],
  [/baking powder/, 220],
  [/baking soda|bicarb(?:onate)?(?: of soda)?/, 240],
  [/salt/, 288],
];
/** One of those by name, with another weight. */
const NOT_THAT = /(?:rice|coconut|gram|chickpea|oat|rye) flour|coconut sugar|(?:powdered|evaporated|condensed) milk|(?:ice|whipped) cream|(?:cooked|cauliflower) rice|(?:kosher|flaky|coarse|sea|rock) salt|water ice/;
/** May follow the name: "butter melted". Anything else makes it another thing: "milk chocolate", "butter beans". */
const DONE_TO_IT = String.raw`(?:softened|melted|sifted|packed|chilled|cold|warm|cubed|diced|grated|divided|at room temperature)`;

const cupOf = (name: string) => (NOT_THAT.test(name)
  ? undefined
  : CUP_WEIGHS.find(([names]) => new RegExp(String.raw`(?:^|[^a-z])(?:${names.source})(?:\s+${DONE_TO_IT})*[^a-z]*$`).test(name))?.[1]);

const AMOUNT = new RegExp(String.raw`(${NUM})(?:\s*(?:[-‐‑‒–—−]|to\b|or\b)\s*(${NUM}))?\s?(${UNIT})`, 'iu');
/** "1lb 4oz", "1 cup plus 2 tbsp". */
const MORE = new RegExp(String.raw`^\s*(?:plus|and|&|\+)?\s*(${NUM})\s?(${UNIT})`, 'iu');

const sizeOf = (units: [RegExp, number][], unit: string) => units.find(([name]) => name.test(unit))?.[1];

/** A kitchen scale or jug is read to about 5. */
const near = (figure: number) => (figure < 5 ? Math.round(figure * 10) / 10 : figure < 20 ? Math.round(figure) : Math.round(figure / 5) * 5);
const metric = (small: string, large: string) => (figure: number): [string, string] =>
  (figure >= 1000 ? [measure(figure / 1000, large), ` ${large}`] : [String(near(figure)), ` ${small}`]);
const byCup = (ml: number): [string, string] => {
  const [size, name] = ml >= 60 ? [240, 'cup'] : ml >= 14 ? [15, 'tbsp'] : [5, 'tsp'];
  const figure = measure(ml / size, name);
  return [figure, ` ${name}${name === 'cup' && ml / size > 1.05 ? 's' : ''}`];
};

/** The first amount of an ingredient line in the other measures, "240 ml · 120 g", without those the line gives; null when none is known. */
export function otherMeasures(line: string): string | null {
  const found = AMOUNT.exec(line);
  if (!found) return null;
  const [all, low, high, unit] = found;
  if (!isFigure(low) || /[\p{L}\d.,/⁄]$/u.test(line.slice(0, found.index))) return null;
  const units = sizeOf(ML, unit) ? ML : GRAMS;
  const size = sizeOf(units, unit);
  if (!size) return null;
  const amounts = [value(low) * size, ...(high ? [value(high) * size] : [])];
  let rest = line.slice(found.index + all.length);
  for (let more = MORE.exec(rest); more && !high; more = MORE.exec(rest)) {
    const added = sizeOf(units, more[2]);
    if (!added) break;
    amounts[0] += value(more[1]) * added;
    rest = rest.slice(more[0].length);
  }

  if (new RegExp(String.raw`^\s*(?:[-‐‑‒–—−]|to\b)\s*${NUM}`, 'u').test(rest)) return null;

  // What it is of: up to the next thing in the line, past a bracket or a slash that only repeats the amount.
  const name = rest.toLowerCase().replace(/^\s*\([^)]*\)/, '').replace(new RegExp(String.raw`^\s*/\s*${NUM}\s?${UNIT}`, 'iu'), '')
    .split(/[,;(]|\b(?:plus|or|and|for|to|with)\b/)[0];
  const cup = cupOf(/[a-z]/.test(name) ? name : line.slice(0, found.index).toLowerCase());

  const ml = units === ML ? amounts : cup && amounts.map((grams) => (grams / cup) * 240);
  const grams = units === GRAMS ? amounts : cup && amounts.map((volume) => (volume / 240) * cup);
  const has = (names: string) => new RegExp(String.raw`(?:\d|[½¼¾⅓⅔⅛⅜⅝⅞])\s?(?:${names})(?!\p{L})`, 'iu').test(line);
  const say = (figures: number[], write: (figure: number) => [string, string]) => {
    const written = figures.map(write);
    const [last, name] = written[written.length - 1];
    return written.length > 1 && written[0][1] === name && written[0][0] !== last ? `${written[0][0]}-${last}${name}` : written.map((part) => part.join('')).filter((part, i, parts) => parts.indexOf(part) === i).join('-');
  };
  const said = [
    ml && !has(String.raw`cups?|tb\w*|tsps?|table ?spoons?|tea ?spoons?|dessert ?spoons?`) && say(ml, byCup),
    ml && !has(String.raw`ml|mls|millilit\w+|cl|dl|l|lit\w+`) && say(ml, metric('ml', 'l')),
    grams && !has(String.raw`g|gr|gms?|grams?|kg|kilo\w*`) && say(grams, metric('g', 'kg')),
  ].filter(Boolean);
  return said.length ? said.join(' · ') : null;
}
