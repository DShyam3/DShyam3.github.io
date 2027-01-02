import { describe, expect, it } from 'vitest';
import { billFace, billTitle, byCompany, withFace } from './bill-face';
import { recurringPaymentKey } from './recurring-detection';
import { planOf } from './subscription-plans';
import type { RecurringBill } from './types';

const bill = (name: string, bank?: string, more: Partial<RecurringBill> = {}): RecurringBill =>
  ({ id: name, name, amount: 7, dueDate: 1, isPaid: false, frequency: 'monthly', detectionKey: bank && recurringPaymentKey(bank, 'card'), ...more });
const face = (...args: Parameters<typeof bill>) => { const { company, what } = billFace(bill(...args)); return [company, what]; };

describe('how a bill reads', () => {
  it('is the company, then what it is', () => {
    expect(face('ChatGPT', 'OPENAI *CHATGPT SUBSCR LEEDS GB')).toEqual(['OpenAI', 'ChatGPT']);
    expect(face('Anthropic', 'ANTHROPIC* CLAUDE SUB DUBLIN 4 IE')).toEqual(['Anthropic', 'Claude']);
    expect(face('Apple Music', 'APPLE.COM/BILL CORK IE')).toEqual(['Apple', 'Music']);
    expect(face('Apple - Disney+', 'APPLE.COM/BILL CORK IE')).toEqual(['Apple', 'Disney+']);
    expect(face('Google', 'GOOGLE *GOOGLE ONE 1234567890 GB')).toEqual(['Google', 'Google One']);
    expect(face('My robot', 'OPENAI *CHATGPT SUBSCR LEEDS GB')).toEqual(['OpenAI', 'My robot']);
  });
  it('is only a name when there is nothing more to say', () => {
    expect(face('Spotify', 'SPOTIFY LONDON')).toEqual(['Spotify', undefined]);
    expect(face('Rent')).toEqual(['Rent', undefined]);
    expect(face('Example Dental', 'EXAMPLE DENTAL 1234567')).toEqual(['Example Dental', undefined]);
    for (const other of ['Apple Tree Nursery', 'Apple-a-Day Nursery', 'Apple TV Repairs', 'Jean Claude Salon', 'Claude Example']) expect(face(other, other)).toEqual([other, undefined]);
  });
  it('does not guess what it is from its price', () => {
    expect(face('Apple', 'APPLE.COM/BILL', { amount: 2.99 })).toEqual(['Apple', undefined]);
  });
  it('leaves a name the owner gave a bill of any other firm', () => {
    expect(face('Broadband', 'VODAFONE 1234567')).toEqual(['Broadband', undefined]);
    expect(face('Club Lloyds', 'LLOYDS MONTHLY FEE')).toEqual(['Club Lloyds', undefined]);
  });
  it('is read back as it was typed', () => {
    const apple = bill('Apple', 'APPLE.COM/BILL CORK IE');
    for (const [company, what] of [['Apple', 'iCloud'], ['Apple', 'Music'], ['My phone shop', 'Storage'], ['Apple', 'Fitness class']] as const) {
      expect(billFace(withFace(apple, company, what))).toEqual({ company, what });
    }
    expect(withFace(apple, 'Apple', 'Music')).toMatchObject({ name: 'Apple Music', plan: undefined });
    expect(withFace(apple, 'Apple', 'Apple TV').name).toBe('Apple TV');
    expect(withFace(bill('Spotify'), 'Spotify', 'Spotify').name).toBe('Spotify');
    for (const [whole, company] of [['Apple Music', 'Apple'], ['ChatGPT', 'OpenAI'], ['Google One', 'Google']] as const) expect(billFace(withFace(bill(''), whole, '')).company).toBe(company);
    expect(billFace(withFace(apple, 'My shop', ''))).toEqual({ company: 'My shop' });
    expect(planOf(withFace(bill('O2'), 'O2', 'Phone'))?.id).toBe(planOf(bill('O2'))!.id);
    expect(billFace(withFace(bill('Rent'), 'Landlord', 'Flat'))).toEqual({ company: 'Landlord', what: 'Flat' });
    expect(withFace(withFace(apple, 'Shop', 'Music'), 'Apple', 'Music').plan).toBeUndefined();
    expect(withFace(bill('Cloud', undefined, { plan: { sizeGb: 50 } }), 'Cloud', '').plan).toEqual({ sizeGb: 50 });
  });
  it('says both parts in one name, and the company once', () => {
    expect(billTitle(bill('ChatGPT', 'OPENAI *CHATGPT SUBSCR LEEDS GB'))).toBe('OpenAI ChatGPT');
    expect(billTitle(bill('Apple - Disney+', 'APPLE.COM/BILL CORK IE'))).toBe('Apple Disney+');
    expect(billTitle(bill('Google', 'GOOGLE *GOOGLE ONE 1234567890 GB'))).toBe('Google One');
    expect(billTitle(bill('Lloyds', 'CLUB LLOYDS FEE', { plan: { company: 'Lloyds' } }))).toBe('Club Lloyds');
    expect(billTitle(bill('Specsavers - Lenses', undefined, { plan: { company: 'Specsavers' } }))).toBe('Specsavers Lenses');
    expect(billTitle(bill('Rent'))).toBe('Rent');
    expect(billTitle(bill('AppleCare', 'APPLE.COM/BILL CORK IE'))).toBe('AppleCare');
    expect(billTitle(bill('Eero', undefined, { plan: { company: 'EE' } }))).toBe('EE Eero');
  });
  it('keeps a company’s rows together where its first one was', () => {
    expect(byCompany(['Apple 1', 'Rent 1', 'apple 2'], row => row.slice(0, -2)).map(group => [group.company, group.rows.length])).toEqual([['Apple', 2], ['Rent', 1]]);
  });
});
