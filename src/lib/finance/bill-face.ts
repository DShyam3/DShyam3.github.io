/**
 * How a bill reads on a list: who takes the money, and what it is for. Apple, Music; OpenAI, ChatGPT.
 * Kept as one name (`Apple Music`), because on a calendar three rows called Apple would say nothing.
 */
import { brandOf } from './merchant-category';
import { namesAtBank, planSaid } from './subscription-plans';
import type { RecurringBill } from './types';

export interface BillFace { company: string; what?: string }
type Named = Pick<RecurringBill, 'name' | 'detectionKey' | 'plan'>;

const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Shorter than this says nothing alone: Google One, Apple TV. */
const SHORTEST = 4;

/** A name without the company it opens with, or nothing when that is all it says. */
const without = (name: string, company: string): string => {
  if (plain(name) === plain(company)) return '';
  const rest = name.toLowerCase().startsWith(company.toLowerCase()) ? name.slice(company.length) : '';
  const own = /^[\p{L}\p{N}]/u.test(rest) ? '' : rest.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  return own.length < SHORTEST ? name : own;
};

/** Companies that sell several things under one name at the bank. Any other bill is headed by its own name. */
const SELLS_SEVERAL = new Set(['apple', 'google', 'openai', 'anthropic']);
/** Apple is also a word and Claude a name, so only their own ways of writing them count: Apple Tree Nursery is neither. */
const WRITTEN: [RegExp, string][] = [
  [/^(?:apple(?:$|\s+[-–]\s|\s*[:*/.]|\s(?:com|itunes|music)\b|\s(?:tv|one|arcade)\+?$)|itunes\b|icloud\b)/i, 'Apple'],
  [/^claude(?:$|\.ai\b|\s(?:ai|sub|pro|max)\b)/i, 'Anthropic'],
];

const companyNamed = (name: string): string | undefined => {
  const brand = brandOf(name);
  return brand && SELLS_SEVERAL.has(brand.slug) ? brand.label : WRITTEN.find(([wording]) => wording.test(name.trim()))?.[1];
};

export const billFace = (bill: Named): BillFace => {
  const known = bill.plan?.company ?? [...namesAtBank(bill), bill.name].map(companyNamed).find(Boolean);
  const company = known ?? bill.name;
  // Not from its price, which two things from one company can share.
  const plan = known ? planSaid(bill) : undefined;
  const what = without(bill.name, company) || (plan ? without(plan.name, company) : '');
  return what ? { company, what } : { company };
};

/** Both parts as one name, for where a bill stands alone: OpenAI ChatGPT. Google One and Club Lloyds already say who. */
export const billTitle = (bill: Named): string => {
  const { company, what } = billFace(bill);
  if (!what) return company;
  // AppleCare says Apple too. Not for a short name: EE is how many words begin.
  const [whole, who] = [what, company].map(name => plain(name).replace(/ /g, ''));
  const says = ` ${plain(what)} `.includes(` ${plain(company)} `) || who!.length >= SHORTEST && whole!.startsWith(who!);
  return says ? what : `${company} ${what}`;
};

/** A bill named by its two parts, as typed. The company is kept only where the names would say another. */
export const withFace = <B extends Named>(bill: B, company: string, what: string): B => {
  const [who, thing] = [company.trim(), what.trim()];
  const name = !who || !thing || `${plain(thing)} `.startsWith(`${plain(who)} `) ? thing || who : `${who} ${thing}`;
  const { company: _, ...rest } = bill.plan ?? {};
  const named = { ...bill, name, plan: Object.keys(rest).length ? rest : undefined };
  // All of it typed as the name: Apple Music is still Apple's.
  const whole = !thing && companyNamed(who);
  return !who || whole || billFace(named).company === who ? named : { ...named, plan: { ...rest, company: who } };
};

/** Rows of one company together, where its first one was. */
export const byCompany = <T>(rows: readonly T[], companyOf: (row: T) => string): { company: string; rows: T[] }[] => {
  const groups = new Map<string, { company: string; rows: T[] }>();
  for (const row of rows) {
    const company = companyOf(row);
    const group = groups.get(plain(company) || company);
    if (group) group.rows.push(row);
    else groups.set(plain(company) || company, { company, rows: [row] });
  }
  return [...groups.values()];
};
