import { amount } from './cook-steps';

export const NUM = String.raw`(?:\d+[- \u00a0]+(?:(?:and|&) )?\d+[/⁄]\d+|\d+[/⁄]\d+|(?:\d+[ \u00a0]?(?:(?:and|&) )?)?[½¼¾⅓⅔⅛⅜⅝⅞]|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)`;
export const UNIT = String.raw`(?:fl(?:uid)?\.? ?(?:oz|ounces?)|kg|kilos?|kilograms?|g|gr|gms?|grams?|mls?|millilit(?:re|er)s?|cl|dl|l|lit(?:re|er)s?|oz|ounces?|lbs?|pounds?|cups?|tbsps?|tbs|tsps?|table ?spoons?|tea ?spoons?|dessert ?spoons?|pints?|pts?|quarts?|qts?|gallons?)(?![\p{L}])\.?`;
// A number, or a range of two. The hyphens include the non-breaking one.
const AMOUNTS = new RegExp(String.raw`(${NUM})(?:(\s*(?:[-‐‑‒–—−]|to\b|or\b)\s*)(${NUM}))?(?:(\s?)(${UNIT}))?`, 'giu');

const ABOUT = String.raw`(?:(?:about|around|approx\.?|approximately|roughly|generous|scant|heaped|heaping|level|rounded|another|~)\s*)*`;
/** Nothing but a bullet, a list number or "about" before it. */
const STARTS = new RegExp(String.raw`^(?:[.)]\s)?[^\p{L}\d]*${ABOUT}\(?$`, 'iu');
/** A new amount: "plus 2 tbsp", "or 1 tsp", "and 1 yolk", "juice of 2". */
const JOINS = new RegExp(String.raw`(?:(?:^|[^\p{L}])(?:plus|and|or|juice of|zest of|rind of)\s+|[&+]\s*)${ABOUT}$`, 'iu');
/** The same again, or the next thing: "(240 ml", "/7oz", ", 1 yolk", "Flour: 200 g". */
const FOLLOWS = new RegExp(String.raw`[(/,;:=]\s*${ABOUT}$`, 'iu');
/** Straight after the amount before it: "3lb 5oz", "500g-1kg", "1 cup to 2 cups". */
const TOUCHES = new RegExp(String.raw`^\s*(?:[-‐‑‒–—−(/,;=]|to\s)?\s*${ABOUT}$`, 'iu');
/** The size of one of something: "a 400 g tin", "cut into 50 g pieces". */
const ONE_OF = new RegExp(String.raw`(?:^|[^\p{L}])(?:an?|one|two|three|four|five|six|eight|ten|half|each|per|into|in|x|×)\s+${ABOUT}$`, 'iu');
const CONTAINER = /(?:^|[^\p{L}])(?:tins?|cans?|jars?|pack(?:et|age)?s?|bags?|bottles?|cartons?|box(?:es)?|tubs?|pouch(?:es)?|sachets?)(?!\p{L})/iu;
const THEN_CONTAINER = /^\s*(?:tins?|cans?|jars?|pack(?:et|age)?s?|bags?|bottles?|cartons?|box(?:es)?|tubs?|pouch(?:es)?|sachets?)(?!\p{L})/iu;
const EACH = /^\s*(?:each|per|apiece)(?!\p{L})/iu;

/** What follows a number that is not a quantity: a size, a temperature, "5-spice", "9x13". */
const NOT_A_QUANTITY = [
  /^(?:[\d/⁄%]|[.,]\d|(?:st|nd|rd|th|up)(?!\p{L}))/iu,
  /^\s?[-‐‑]?\s?(?:(?:cm|mm|inch(?:es)?|centimet(?:re|er)s?|millimet(?:re|er)s?|degrees?|deg)(?!\p{L})|[°º"”])/iu,
  /^[-‐‑\s]?(?:spice|years?|months?|weeks?|days?|hours?|hrs?|minutes?|mins?|seconds?|secs?)(?!\p{L})/iu,
  /^[-‐‑]\p{L}/u,
];
const TEMPERATURE = /^\s?[CF](?!\p{L})/u;
const TIMES = new RegExp(String.raw`^\s*[x×]\s*(?=[\d½¼¾⅓⅔⅛⅜⅝⅞.])(${NUM}[-‐‑\s]?${UNIT})?`, 'iu');

export const value = (written: string) => amount(written.replace(/⁄/g, '/').replace(/,/g, '').replace(/^\./, '0.'));

const PARTS: [number, string][] = [[0, ''], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾'], [1, '']];
const EIGHTHS: [number, string][] = [[1 / 8, '⅛'], [3 / 8, '⅜'], [5 / 8, '⅝'], [7 / 8, '⅞']];
const SMALL: [number, string][] = [[1 / 32, '1/32'], [1 / 16, '1/16'], [1 / 8, '⅛']];

const rounded = (figure: number, places: number) => String(Number(figure.toFixed(places)) || Number(figure.toPrecision(1)));

/** A figure as a cook would measure it in this unit. Never 0. */
export function measure(figure: number, unit: string): string {
  if (/^(?:kg|kilo|l$|lit)/i.test(unit)) return rounded(figure, figure < 1 ? 3 : 2);
  if (/^(?:g(?!al)|ml|mil|cl|dl)/i.test(unit)) return rounded(figure, figure < 10 ? 1 : 0);
  if (figure >= 10) return String(unit ? Math.round(figure * 2) / 2 : Math.round(figure));
  const whole = Math.floor(figure);
  const rest = figure - whole;
  if (!whole && rest < 1 / 64) return rounded(figure, 2);
  const choices = [...(whole ? PARTS : [...SMALL, ...PARTS.slice(1)]), ...(unit ? EIGHTHS : [])];
  const [size, sign] = choices.reduce((best, next) => (Math.abs(next[0] - rest) < Math.abs(best[0] - rest) ? next : best));
  return `${whole + (size === 1 ? 1 : 0) || ''}${sign}`;
}

/** "80/20" is a blend and "00" a grade. */
export const isFigure = (written: string) => {
  const [top, bottom] = written.split(/[/⁄]/);
  return !/^0\d/.test(written) && !(bottom && (Number(bottom) > 16 || /^\d\d+$/.test(top))) && value(written) > 0;
};

/** An ingredient line with its amounts multiplied. Sizes, temperatures and everything else stay as written. */
export function scaleLine(line: string, factor: number): string {
  if (factor === 1) return line;
  let out = '';
  let end = 0;
  /** What the amount being described is: "200 g flour" is measured, "2 tins" counted. */
  let head: 'measured' | 'counted' | null = null;
  let inContainers = false;
  let before: 'scaled' | 'left' | null = null;
  AMOUNTS.lastIndex = 0;
  for (let match = AMOUNTS.exec(line); match; match = AMOUNTS.exec(line)) {
    const [, low, dash, , space = ''] = match;
    let [, , , high, , unit = ''] = match;
    let stop = match.index + match[0].length;
    // "1-14 oz can" is one can of 14 oz, not a range.
    if (high && unit && value(high) >= 7 * value(low)) {
      [high, unit] = ['', ''];
      stop = match.index + low.length;
      AMOUNTS.lastIndex = stop;
    }
    const between = line.slice(end, match.index);
    const near = between.slice(-60);
    const whole = between.length <= 60;
    const after = line.slice(stop, stop + 60);
    inContainers ||= CONTAINER.test(between);

    const joins = JOINS.test(near);
    const touches = before !== null && whole && TOUCHES.test(between);
    const perItem = unit !== '' && !joins && head !== null && (
      EACH.test(after) || THEN_CONTAINER.test(after) || (head === 'counted' && (touches || inContainers)) || (touches && before === 'left')
    );
    const placed = joins || FOLLOWS.test(near) || (touches && unit !== '')
      || (head === null && ((whole && STARTS.test(between)) || (unit !== '' && !ONE_OF.test(near))));
    const times = unit ? null : TIMES.exec(after);
    const quantity = isFigure(low) && (!high || (isFigure(high) && value(high) >= value(low)))
      && !/[\p{L}×]$/u.test(near) && !/(?:^|\s)x\s+$/i.test(near)
      // The rest of a number no rule above reads, such as "1,5".
      && !(before === 'left' && /^[.,/⁄-]$/.test(between))
      && !(times && !times[1])
      // A list number.
      && !(end === 0 && !between.includes('(') && /^[.)]\s/.test(after))
      && (unit !== '' || !(NOT_A_QUANTITY.some((pattern) => pattern.test(after)) || (TEMPERATURE.test(after) && value(low) >= 30)))
      && !(touches && before === 'left' && !joins && /^\s*[-‐‑‒–—−/]\s*$/.test(between));

    if (quantity && placed && !perItem) {
      if (joins || head === null || !unit) {
        head = unit ? 'measured' : 'counted';
        inContainers = false;
      }
      out += `${between}${measure(value(low) * factor, unit)}${high ? dash + measure(value(high) * factor, unit) : ''}${unit && space + unit}`;
      before = 'scaled';
    } else {
      out += between + line.slice(match.index, stop);
      before = 'left';
    }
    end = stop;
  }
  return out + line.slice(end);
}

export const canScale = (lines: string | null) => (lines ?? '').split('\n').some((line) => scaleLine(line, 2) !== line);

/** Names an amount, but not one that scales, so the reader has to be told it did not change. */
export const staysAsWritten = (line: string) =>
  /[\d½¼¾⅓⅔⅛⅜⅝⅞]|(?:^|[^\p{L}])(?:one|two|three|four|five|six|eight|ten|dozen|half)(?!\p{L})/iu.test(line) && scaleLine(line, 2) === line;

/** Ingredient lines as a list to shop from: one to a line, without bullets, gaps or headings such as "For the sauce:". */
export const shoppingList = (lines: string[]) => lines
  .map((line) => line.replace(/^[^\p{L}\d½¼¾⅓⅔⅛⅜⅝⅞.~(]+/u, '').trim())
  .filter((line) => line && !line.endsWith(':'))
  .join('\n');
