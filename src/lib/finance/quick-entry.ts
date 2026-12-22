/**
 * One typed line as a payment: "12.50 coffee yesterday", "+20 from Sam", "£8 lunch 14 dec".
 * Rules only. What it made of the line is always shown before anything is saved.
 */
import { epochDay, isoOfEpochDay } from './dates';

export interface QuickPayment {
  name: string;
  /** Pounds, always above nought. */
  amount: number;
  moneyIn: boolean;
  date: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const START = '(?:^|\\s)(?:on\\s+)?';
const END = '(?=\\s|$)';

/** A real day, or null: 31 Feb is not one. */
const isoOf = (year: number, month: number, day: number): string | null => {
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const at = epochDay(iso);
  return at !== undefined && isoOfEpochDay(at) === iso ? iso : null;
};

/** The day named, on or before today, or null, and the line without it. Money already spent has no future date. */
function takeDate(line: string, today: string): { date: string | null; rest: string } {
  const now = epochDay(today)!;
  const year = Number(today.slice(0, 4));
  const past = (month: number, day: number, typed?: string): string | null => {
    if (typed) return isoOf(typed.length === 2 ? 2000 + Number(typed) : Number(typed), month, day);
    const iso = isoOf(year, month, day);
    return iso && iso <= today ? iso : isoOf(year - 1, month, day);
  };
  const forms: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [new RegExp(`${START}today${END}`, 'i'), () => today],
    [new RegExp(`${START}yesterday${END}`, 'i'), () => isoOfEpochDay(now - 1)],
    [new RegExp(`${START}(\\d{1,3}) days? ago${END}`, 'i'), m => isoOfEpochDay(now - Number(m[1]))],
    [new RegExp(`${START}(\\d{1,2})(?:st|nd|rd|th)? ${MONTH}(?: (\\d{4}))?${END}`, 'i'), m => past(MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, Number(m[1]), m[3])],
    // 24/7 is a kind of gym far more often than a day in July.
    [new RegExp(`${START}(?!24/7(?:\\s|$))(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?${END}`), m => past(Number(m[2]), Number(m[1]), m[3])],
    [new RegExp(`${START}(\\d{4})-(\\d{2})-(\\d{2})${END}`), m => isoOf(Number(m[1]), Number(m[2]), Number(m[3]))],
    // A short one only where a day would be said: "sat nav" and "sun cream" are things.
    [new RegExp(`${START}(?:last )?(mon|tues|wednes|thurs|fri|satur|sun)day${END}|(?:(?:^|\\s)(?:on|last)(?: last)?\\s+(mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)${END})|\\s(mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)$`, 'i'), m => {
      // Money already spent was not spent next Friday.
      if (/\bnext$/i.test(m.input!.slice(0, m.index).trim())) return null;
      const back = (new Date(`${today}T00:00:00Z`).getUTCDay() - DAYS.indexOf((m[1] ?? m[2] ?? m[3])!.slice(0, 3).toLowerCase()) + 7) % 7;
      return isoOfEpochDay(now - (back === 0 && /last/i.test(m[0]) ? 7 : back));
    }],
  ];
  for (const [form, read] of forms) {
    const match = line.match(form);
    const date = match && read(match);
    if (date && date <= today) return { date, rest: line.replace(form, ' ') };
  }
  return { date: null, rest: line };
}

const AMOUNT = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?|\\.\\d{1,2})';
/** Surest first: a £ sign, then pence, then any number on its own. */
const AMOUNTS = [
  new RegExp(`(?:^|\\s)([+-]?)\\s?£\\s?([+-]?)${AMOUNT}${END}`, 'g'),
  new RegExp(`(?:^|\\s)([+-]?)()(\\d[\\d,]*\\.\\d{1,2}|\\.\\d{1,2})${END}`, 'g'),
  // Not the day in a date that was no real day, such as 31 feb.
  new RegExp(`(?:^|\\s)([+-]?)()${AMOUNT}${END}(?!\\s${MONTH}${END})`, 'gi'),
];
const poundsIn = (match: RegExpMatchArray): number => Number(match[3]!.replace(/,/g, ''));

/** Null until the line holds both an amount and a name. `isShop` says whether "from" a name is where it was bought, not who paid. `day` is for a line that names none. */
export function parseQuickPayment(line: string, today: string, isShop: (name: string) => boolean = () => false, day = today): QuickPayment | null {
  const { date, rest } = takeDate(line.trim(), today);
  for (const form of AMOUNTS) {
    // Of two bare numbers the smaller is how many: "3 beers 15", "20 lunch for 2".
    const [match] = [...rest.matchAll(form)].sort((a, b) => poundsIn(b) - poundsIn(a));
    if (!match) continue;
    const amount = Math.round(poundsIn(match) * 100) / 100;
    if (!(amount > 0)) return null;
    const words = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`.trim().replace(/\s+/g, ' ');
    const name = words.replace(/^(?:at|for|from|to|on|in)\s+/i, '').replace(/\s+(?:at|for|from|to|on|in)$/i, '');
    if (!/[\p{L}\p{N}]/u.test(name)) return null;
    const sign = match[1] || match[2] || '';
    return {
      name: `${name[0]!.toUpperCase()}${name.slice(1)}`.slice(0, 200),
      amount,
      moneyIn: sign === '+' || (sign === '' && /^from\s/i.test(words) && !isShop(name)),
      date: date ?? day,
    };
  }
  return null;
}
